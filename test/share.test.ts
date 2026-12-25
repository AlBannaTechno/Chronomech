import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { type Design, emptyDesign } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { fromFile, toFile } from '../src/engine/files/file';
import { fromText, hasDesign, toCode, toHash } from '../src/engine/files/link';
import { type Shot, toMp4, toWebm } from '../src/engine/files/video';
import { around, distanceFor, turnedAt } from '../src/scene/orbit';
import { loopOf } from '../src/state/loop';
import { Simulation, STEP } from '../src/state/simulation';
import { homeOf } from '../vite.home';

const watch = EXAMPLES.find((e) => e.id === 'watch')?.design as Design;

describe('a design in a link', () => {
  it('comes back as it was, for every example, and stays short', async () => {
    for (const { design } of EXAMPLES) {
      const hash = await toHash({ ...design, id: 'mine' });
      expect(hash).toMatch(/^#design=1[\w-]+$/);
      expect(hash.length, design.name).toBeLessThan(4000);
      expect(await fromText(`https://example.org/app/${hash}`)).toEqual({ design });
      expect(await fromText(toCode(hash))).toEqual({ design });
    }
  });

  it('keeps names in any language', async () => {
    const design = { ...watch, name: 'Räderwerk für 時計 🕰' };
    expect(await fromText(await toHash(design))).toEqual({ design });
  });

  it('is found in a message, also when a mail program broke it into lines', async () => {
    const code = toCode(await toHash(watch));
    expect(await fromText(`Look at this:\n${code}\nWhat do you think?`)).toEqual({ design: watch });
    expect(await fromText(`${code} Best, Ada`)).toEqual({ design: watch });
    const broken = code.replace(/(.{76})/g, '$1\r\n');
    expect(await fromText(broken)).toEqual({ design: watch });
    expect(await fromText(toFile(watch))).toEqual({ design: watch });
  });

  it('says so in one sentence when it is damaged, cut short, newer or something else', async () => {
    const code = toCode(await toHash(watch));
    const problem = async (text: string) => ((await fromText(text)) as { problem?: string }).problem;
    expect(await problem(code.slice(0, -40))).toMatch(/piece of it is missing/);
    const at = Math.floor(code.length / 2);
    const other = code[at] === 'A' ? 'B' : 'A';
    expect(await problem(code.slice(0, at) + other + code.slice(at + 1))).toMatch(/damaged/);
    expect(await problem('chronomech:1')).toMatch(/damaged/);
    expect(await problem(code.replace(':1', ':2'))).toMatch(/newer/);
    expect(await problem('Hello there')).toMatch(/no Chronomech design/);
    expect(await problem('')).toMatch(/no Chronomech design/);
    expect(hasDesign('https://example.org/#other')).toBe(false);
  });

  it('does not trust what is inside', async () => {
    const pack = async (text: string) => {
      const packed = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'));
      const bytes = Buffer.from(await new Response(packed).arrayBuffer());
      return `chronomech:1${bytes.toString('base64url')}`;
    };
    // A few letters that unpack into far too much.
    const bomb = await pack(' '.repeat(50_000_000));
    expect(bomb.length).toBeLessThan(100_000);
    expect(await fromText(bomb)).toHaveProperty('problem');
    // Anything that a file may not hold, a link may not hold either.
    const gear = watch.parts.find((p) => p.kind === 'gear');
    const parts = watch.parts.map((p) => (p === gear ? { ...p, teeth: 1e9 } : p));
    const bad = toFile({ ...watch, parts } as Design);
    expect(await fromText(await pack(bad))).toEqual(fromFile(bad));
    expect(fromFile(bad)).toHaveProperty('problem');
    const spoiled = JSON.stringify({ format: 'chronomech design', version: 1, design: { ['__proto__']: 1 } });
    expect(await fromText(await pack(spoiled))).toHaveProperty('problem');
    expect(await fromText(`chronomech:1${'A'.repeat(300_000)}`)).toHaveProperty('problem');
  });
});

/** Reads the boxes of an MP4 as names inside names. */
function boxes(data: Uint8Array, from = 0, to = data.length, path = ''): Map<string, [number, number]> {
  const view = new DataView(data.buffer, data.byteOffset);
  const all = new Map<string, [number, number]>();
  for (let at = from; at < to; ) {
    const size = view.getUint32(at);
    const name = path + String.fromCharCode(...data.slice(at + 4, at + 8));
    expect(size).toBeGreaterThanOrEqual(8);
    expect(at + size).toBeLessThanOrEqual(to);
    all.set(name, [at + 8, at + size]);
    if (/(moov|trak|mdia|minf|stbl)$/.test(name))
      for (const [k, v] of boxes(data, at + 8, at + size, `${name}/`)) all.set(k, v);
    at += size;
  }
  return all;
}

describe('video files', () => {
  const shots = Array.from(
    { length: 7 },
    (_, i): Shot => ({ data: new Uint8Array(10 + i).fill(i + 1), key: i % 3 === 0 }),
  );
  const colour = { primaries: 1, transfer: 13, matrix: 1, full: false };

  it('says in an MP4 where each picture is, and how long it lasts', () => {
    const file = toMp4({ width: 1920, height: 1080, rate: 30, shots, setup: new Uint8Array([1, 2]), colour });
    const view = new DataView(file.buffer);
    const all = boxes(file);
    expect([...all.keys()].filter((k) => !k.includes('/'))).toEqual(['ftyp', 'moov', 'mdat']);
    const at = (name: string) => (all.get(`moov/trak/mdia/minf/stbl/${name}`) as [number, number])[0];
    expect(view.getUint32(at('stco') + 8)).toBe(all.get('mdat')?.[0]);
    expect(shots.map((_, i) => view.getUint32(at('stsz') + 12 + 4 * i))).toEqual(
      shots.map((s) => s.data.length),
    );
    expect([0, 1, 2].map((i) => view.getUint32(at('stss') + 8 + 4 * i))).toEqual([1, 4, 7]);
    const head = (all.get('moov/mvhd') as [number, number])[0];
    expect(view.getUint32(head + 16) / view.getUint32(head + 12)).toBeCloseTo(7 / 30, 9);
  });

  it('says in a WebM where a player can jump to', () => {
    const file = toWebm({ width: 640, height: 480, rate: 30, shots, codec: 'vp9', colour });
    const view = new DataView(file.buffer);
    const find = (id: number, from = 0) => {
      for (let i = from; i < file.length - 4; i++) if (view.getUint32(i) === id) return i;
      return -1;
    };
    const inside = find(0x18538067) + 12;
    const places: number[] = [];
    for (let i = find(0x1c53bb6b); i < find(0x1f43b675); i++)
      if (file[i] === 0xf1 && file[i + 1] === 1 && file[i + 8] === 8)
        places.push(Number(view.getBigUint64(i + 9)));
    expect(places).toHaveLength(3);
    for (const p of places) expect(view.getUint32(inside + p)).toBe(0x1f43b675);
  });
});

describe('one time around', () => {
  const machine = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;

  it('is found where everything comes back to where it was', () => {
    for (const id of ['gearbox', 'axle', 'steam-engine']) {
      const design = machine(id);
      const loop = loopOf(design, 1, 20) as number;
      expect(loop, id).toBeGreaterThan(0.5);
      const sim = new Simulation();
      sim.forward(design, 3 / STEP, 1);
      const before = design.arbors.map((a) => sim.position(a.id));
      // As a video does it: whole steps, at a speed that makes up for what the loop is off by.
      const steps = Math.round(loop / STEP);
      sim.forward(design, steps, loop / STEP / steps);
      for (const [i, a] of design.arbors.entries()) {
        const turns = (sim.position(a.id) - (before[i] as number)) / (2 * Math.PI);
        expect(Math.abs(turns - Math.round(turns)), `${id}: ${a.name}`).toBeLessThan(0.004);
        expect(Math.abs(Math.round(turns)), `${id}: ${a.name}`).toBeGreaterThan(0);
      }
    }
  });

  it('is not promised for a watch, for something too fast to see, or for an empty sheet', () => {
    expect(loopOf(watch, 1, 20)).toBeNull();
    expect(loopOf(machine('steam-engine'), 600, 20)).toBeNull();
    expect(loopOf(emptyDesign('machine'), 1, 20)).toBeNull();
  });
});

describe('the camera of a video', () => {
  const box = [-1, 1].flatMap((x) =>
    [-0.5, 0.5].flatMap((y) => [-2, 2].map((z) => new Vector3(x + 0.3, y, z))),
  );
  const [aim, way] = [new Vector3(), new Vector3(-0.42, 0.95, 0.85).normalize()];

  it('comes back at the end of a loop', () => {
    const film = { turn: 'sway', length: 4.2 } as const;
    expect(turnedAt(film, 0)).toBe(0);
    expect(turnedAt(film, 4.2)).toBeCloseTo(0, 9);
    expect(turnedAt(film, 1.05)).toBeGreaterThan(0.3);
  });

  it('keeps everything in the picture on its whole way', () => {
    for (const turn of ['around', 'sway', 'still'] as const)
      for (const aspect of [16 / 9, 1, 9 / 16]) {
        const film = { turn, length: 20 };
        const tall = Math.tan((14 * Math.PI) / 180);
        const far = distanceFor(box, aim, way, film, { wide: tall * aspect, tall });
        const camera = new PerspectiveCamera(28, aspect, 0.05, 80);
        for (let s = 0; s < 20; s++) {
          camera.position.copy(around(way, turnedAt(film, s))).multiplyScalar(far);
          camera.lookAt(aim);
          camera.updateMatrixWorld();
          for (const p of box) {
            const { x, y } = p.clone().project(camera);
            expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(1);
          }
        }
      }
  });
});

describe('the address of the app', () => {
  it('ends so that files beside it are found, and has to be one of the web', () => {
    expect(homeOf()).toBe('');
    expect(homeOf(' https://example.org ')).toBe('https://example.org/');
    expect(homeOf('https://example.org/app#x')).toBe('https://example.org/app/');
    expect(homeOf('https://example.org/app/index.html')).toBe('https://example.org/app/index.html');
    expect(() => homeOf('javascript:alert(1)')).toThrow();
    expect(() => homeOf('example.org')).toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import type { Design } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { fromFile, toFile } from '../src/engine/files/file';
import { fromText, hasDesign, toCode, toHash } from '../src/engine/files/link';
import { type Shot, toMp4, toWebm } from '../src/engine/files/video';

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

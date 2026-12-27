import { describe, expect, it } from 'vitest';
import { type Design, isGear } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { boreOf } from '../src/engine/face';
import { volumeOf } from '../src/engine/files/body';
import { toSvg } from '../src/engine/files/drawing';
import { toDxf } from '../src/engine/files/dxf';
import { fromFile, isSound, toFile } from '../src/engine/files/file';
import { partsList, toCsv } from '../src/engine/files/parts';
import { toPdf } from '../src/engine/files/pdf';
import { gearMarks, isFlat, planMarks, plateMarks } from '../src/engine/files/plan';
import { PAPER, sheetsOf } from '../src/engine/files/sheet';
import { zipped } from '../src/engine/files/zip';
import { staffsOf } from '../src/engine/frame';
import { tipRadius } from '../src/engine/gear';
import { outlineOf } from '../src/engine/openframe';
import { Train } from '../src/engine/train';
import { designSolid, gearSolid, plateSolid, type Solid, toStl, volumeOfSolid } from '../src/scene/print';
import { noteOf, pack, unpack, write } from '../src/state/steps';

const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;
const PEN = { weight: 0.1, filled: false };

describe('design file', () => {
  it('comes back as it was', () => {
    for (const { design } of EXAMPLES) {
      const opened = fromFile(toFile({ ...design, id: 'mine' }));
      expect(opened).toEqual({ design });
    }
  });

  it('brings its whole history along', () => {
    const { steps } = EXAMPLES.find((e) => e.id === 'gearbox') as (typeof EXAMPLES)[number];
    const all = steps.map((s) => write({ ...s.design, id: 'mine' }, { acts: s.acts }));
    const design = all.at(-1) as Design;
    const opened = fromFile(toFile(design, 2, pack({ past: all.slice(0, -1), future: [] }, design, false)));
    if ('problem' in opened) throw new Error(opened.problem);
    const { past } = unpack(opened.steps ?? null, opened.design);
    expect(past).toEqual(steps.slice(0, -1).map((s) => s.design));
    expect(past.every(isSound)).toBe(true);
    expect(past.map((d) => noteOf(d).acts)).toEqual(steps.slice(0, -1).map((s) => s.acts));
  });

  it('says what is wrong instead of failing', () => {
    const change = (edit: (d: Design & Record<string, unknown>) => void) => {
      const data = JSON.parse(toFile(example('watch')));
      edit(data.design);
      const opened = fromFile(JSON.stringify(data));
      return 'problem' in opened ? opened.problem : 'opened';
    };
    for (const text of ['', '{', 'null', '[]', '{"name":"x"}', '<html>', '12'])
      expect(fromFile(text)).toHaveProperty('problem');
    expect(change((d) => Object.assign(d.parts[0] as object, { kind: 'laser' }))).toMatch(/laser/);
    expect(change((d) => Object.assign(d.parts[0] as object, { kind: 'toString' }))).toMatch(/not know/);
    expect(change((d) => Object.assign(d.parts[0] as object, { teeth: 1e9 }))).toMatch(/impossible teeth/);
    expect(change((d) => Object.assign(d.parts[0] as object, { teeth: 10.5 }))).toMatch(/impossible teeth/);
    expect(change((d) => Object.assign(d.parts[0] as object, { arborId: 'zz' }))).toMatch(/not there/);
    expect(change((d) => Object.assign(d.arbors[0] as object, { x: null }))).toMatch(/proper x/);
    expect(change((d) => Object.assign(d.plates[0] as object, { shape: { type: 'star' } }))).toMatch(/star/);
    expect(change((d) => Object.assign(d, { plates: 3 }))).toMatch(/plates/);
    const newer = { ...JSON.parse(toFile(example('watch'))), version: 99 };
    expect(fromFile(JSON.stringify(newer))).toEqual({ problem: expect.stringMatching(/newer/) });
  });
});

/** A small reader of its own: pairs of code and value, then entities with their points. */
function readDxf(text: string) {
  const lines = text.split('\r\n');
  expect(lines.pop()).toBe('');
  expect(lines.length % 2).toBe(0);
  const pairs = Array.from({ length: lines.length / 2 }, (_, i) => {
    const code = Number(lines[i * 2]);
    expect(Number.isInteger(code)).toBe(true);
    return [code, lines[i * 2 + 1] as string] as const;
  });
  expect(pairs.at(-1)).toEqual([0, 'EOF']);
  const from = pairs.findIndex(([c, v]) => c === 2 && v === 'ENTITIES');
  const entities: {
    type: string;
    layer: string;
    x: number;
    y: number;
    r: number;
    closed: boolean;
    points: [number, number][];
  }[] = [];
  for (const [code, value] of pairs.slice(from + 1)) {
    if (code === 0) {
      if (value === 'VERTEX') entities.at(-1)?.points.push([0, 0]);
      else if (value !== 'SEQEND' && value !== 'ENDSEC' && value !== 'EOF')
        entities.push({ type: value, layer: '', x: 0, y: 0, r: 0, closed: false, points: [] });
      continue;
    }
    const e = entities.at(-1);
    if (!e) continue;
    const point = e.points.at(-1);
    if (code === 8) e.layer = value;
    else if (code === 70) e.closed = value === '1';
    else if (code === 40) e.r = Number(value);
    else if (code === 10 || code === 20) {
      if (point) point[code === 10 ? 0 : 1] = Number(value);
      else e[code === 10 ? 'x' : 'y'] = Number(value);
    }
  }
  const layers = pairs.flatMap(([c, v], i) => (c === 0 && v === 'LAYER' ? [pairs[i + 1]?.[1]] : []));
  return { entities, layers };
}

describe('dxf', () => {
  it('has the true teeth, the bore and the pitch circle of a gear', () => {
    const design = example('gearbox');
    const gear = design.parts.filter(isGear)[0];
    if (!gear) throw new Error('no gear');
    const { entities } = readDxf(
      toDxf(gearMarks(gear, boreOf(design, gear.arborId), { x: 0, y: 0 }, 0, PEN)),
    );
    const [teeth] = entities;
    expect(teeth?.closed).toBe(true);
    const radii = (teeth?.points ?? []).map(([x, y]) => Math.hypot(x, y));
    expect(Math.max(...radii)).toBeCloseTo(tipRadius(gear), 4);
    const tips = radii.filter(
      (r, i) => r > tipRadius(gear) - 1e-4 && (radii.at(i - 1) ?? 0) < tipRadius(gear) - 1e-4,
    );
    expect(tips).toHaveLength(gear.teeth);
    const circles = entities.filter((e) => e.type === 'CIRCLE').map((e) => [e.layer, e.r]);
    expect(circles).toContainEqual(['GEARS', boreOf(design, gear.arborId)]);
    expect(circles).toContainEqual(['PITCH', (gear.module * gear.teeth) / 2]);
  });

  it('puts the bearing holes of a plate where the arbors are', () => {
    const design = example('watch');
    const staffs = staffsOf(design);
    const plate = design.plates[0];
    if (!plate) throw new Error('no plate');
    const { entities } = readDxf(toDxf(plateMarks(plate, staffs, PEN)));
    const holes = entities.filter((e) => e.type === 'CIRCLE');
    for (const s of staffs.filter((q) => q.bearings.some((b) => b.id === plate.id)))
      expect(holes.some((h) => Math.hypot(h.x - s.x, h.y - s.y) < 1e-5)).toBe(true);
  });

  it('reads back for every example, with every layer declared', () => {
    for (const { design } of EXAMPLES) {
      const { entities, layers } = readDxf(toDxf(planMarks(design, new Train(design), PEN)));
      expect(entities.length).toBeGreaterThan(10);
      expect(layers).toEqual(expect.arrayContaining([...new Set(entities.map((e) => e.layer))]));
      expect(entities.every((e) => [e.x, e.y, e.r, ...e.points.flat()].every(Number.isFinite))).toBe(true);
    }
  });
});

it('writes the plan as SVG at its real size', () => {
  const design = example('watch');
  const plate = design.plates[0];
  if (!plate) throw new Error('no plate');
  const svg = toSvg(plateMarks(plate, staffsOf(design), PEN), 'A & B');
  // 30 mm across, with 3% air on each side.
  expect(svg).toContain('width="31.8mm" height="31.8mm"');
  expect(svg).toContain('A &amp; B');
  expect(svg).not.toMatch(/NaN|undefined/);
});

/** Edges that do not belong to exactly two triangles, one in each direction. */
function openEdges({ corners }: Solid): number {
  const ids = new Map<string, number>();
  const id = (p: number[]) => {
    // The precision of the file.
    const key = p.map((v) => Math.fround(v)).join(' ');
    const known = ids.get(key) ?? ids.size;
    ids.set(key, known);
    return known;
  };
  const edges = new Map<string, number>();
  for (let i = 0; i < corners.length; i += 3) {
    const t = corners.slice(i, i + 3).map(id);
    for (let k = 0; k < 3; k++) {
      const [a, b] = [t[k] as number, t[(k + 1) % 3] as number];
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : 1000));
    }
  }
  return [...edges.values()].filter((n) => n !== 1001).length;
}

describe('stl', () => {
  it('closes every gear and plate, with the volume that the parts list weighs', () => {
    for (const { design } of EXAMPLES) {
      for (const gear of design.parts.filter(isGear)) {
        const bore = boreOf(design, gear.arborId);
        const solid = gearSolid(gear, bore);
        expect([gear.name, openEdges(solid)]).toEqual([gear.name, 0]);
        const share = volumeOfSolid(solid) / volumeOf(gear, bore);
        expect(Math.abs(share - 1)).toBeLessThan(gear.type === 'worm' ? 0.2 : 0.02);
      }
      const staffs = staffsOf(design);
      for (const plate of design.plates) {
        const solid = plateSolid(plate, staffs, outlineOf(design, plate));
        expect([plate.name, openEdges(solid)]).toEqual([plate.name, 0]);
        expect(volumeOfSolid(solid)).toBeGreaterThan(0);
      }
    }
  });

  it('closes gears of many sizes', () => {
    const base = example('watch').parts.filter(isGear)[0];
    if (!base) throw new Error('no gear');
    for (const type of ['spur', 'helical', 'internal', 'bevel'] as const)
      for (const profile of ['watch', 'involute'] as const)
        for (const teeth of [6, 15, 33, 97])
          for (const spokes of [0, 5]) {
            const helix = type === 'helical' || (type === 'internal' && spokes > 0) ? 20 : undefined;
            const own = type === 'spur' ? profile : 'involute';
            const gear = {
              ...base,
              type,
              profile: own,
              teeth,
              spokes,
              module: 1,
              width: 8,
              ...(helix ? { helix } : {}),
            };
            const solid = gearSolid(gear, 1.5);
            expect([type, own, teeth, spokes, openEdges(solid)]).toEqual([type, own, teeth, spokes, 0]);
            expect(volumeOfSolid(solid)).toBeGreaterThan(0);
          }
  });

  it.each(EXAMPLES.map((e) => e.id))('writes the whole %s in a readable file', (id) => {
    const design = example(id);
    const solid = designSolid(design, new Train(design));
    expect(openEdges(solid)).toBeLessThan(solid.corners.length * 0.001);
    const bytes = toStl(solid, design.name);
    const view = new DataView(bytes.buffer);
    expect(bytes.length).toBe(84 + view.getUint32(80, true) * 50);
    expect(Number.isFinite(view.getFloat32(84 + 12, true))).toBe(true);
  });
});

it('calls a gear that a worm drives a worm wheel', () => {
  const kinds = partsList(example('angle')).map((r) => r.what);
  expect(kinds.filter((k) => k === 'Worm wheel')).toHaveLength(1);
  expect(partsList(example('gearbox')).some((r) => r.what === 'Worm wheel')).toBe(false);
});

it('counts equal parts together', () => {
  const rows = partsList(example('planetary'));
  const planet = rows.find((r) => r.name.includes('planet'));
  expect(planet?.count).toBe(6);
  expect(rows.every((r) => r.mass === null || r.mass > 0)).toBe(true);
  const csv = toCsv([{ ...(rows[0] as (typeof rows)[0]), name: '=1+1, "a"' }]);
  expect(csv).toContain(`"'=1+1, ""a"""`);
});

describe('drawing sheet', () => {
  it('fits every example on its paper, at a standard scale', () => {
    for (const { design } of EXAMPLES)
      for (const paper of ['A3', 'A4'] as const) {
        const made = sheetsOf(design, new Train(design), staffsOf(design), {
          paper,
          date: '2026-12-25',
          flipped: false,
        });
        expect(made.scales).toContain(made.scale);
        // The lists of a watch with many functions, and of a planetarium, go on a sheet of their own.
        const least = paper === 'A3' ? 1 : 2;
        expect(made.pages.length - least).toBeGreaterThanOrEqual(0);
        expect(made.pages.length - least).toBeLessThanOrEqual(1);
        for (const page of made.pages)
          for (const m of page.marks) {
            const points = m.type === 'path' ? m.loops.flat() : [[m.x, m.y]];
            for (const [x = -1, y = -1] of points) {
              expect(x).toBeGreaterThanOrEqual(4);
              expect(x).toBeLessThanOrEqual(PAPER[paper].width - 4);
              expect(y).toBeGreaterThanOrEqual(4);
              expect(y).toBeLessThanOrEqual(PAPER[paper].height - 4);
            }
          }
      }
  });

  it('becomes a PDF whose table of contents points at its objects', () => {
    const design = { ...example('gearbox'), name: 'Getriebe (größer) \\ علبة' };
    const { pages } = sheetsOf(design, new Train(design), staffsOf(design), {
      paper: 'A3',
      date: '',
      flipped: false,
    });
    const pdf = toPdf(pages, design.name);
    // biome-ignore lint/suspicious/noControlCharactersInRegex: a PDF in plain ASCII needs no special transfer.
    expect(pdf).toMatch(/^[\x00-\x7f]*$/);
    const at = Number(pdf.match(/startxref\n(\d+)/)?.[1]);
    expect(pdf.slice(at, at + 4)).toBe('xref');
    const starts = [...pdf.slice(at).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
    for (const [i, s] of starts.entries()) expect(pdf.slice(s).startsWith(`${i + 1} 0 obj`)).toBe(true);
    expect(pdf).toContain('/MediaBox [0 0 1190.551 841.89]');
    expect(pdf).not.toMatch(/NaN|undefined/);
  });
});

it('packs a file so that it unzips to the same bytes', async () => {
  const zip = zipped('gear.dxf', new TextEncoder().encode('0\r\nEOF\r\n'));
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const file = `${mkdtempSync('/tmp/zip-')}/a.zip`;
  writeFileSync(file, zip);
  const code =
    'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(z.namelist(), z.read("gear.dxf"))';
  expect(String(execFileSync('python3', ['-c', code, file]))).toContain("['gear.dxf'] b'0\\r\\nEOF\\r\\n'");
});

it('knows which gears can be drawn flat', () => {
  const kinds = example('angle')
    .parts.filter(isFlat)
    .map((g) => g.type);
  expect(kinds).toEqual(['spur', 'bevel', 'bevel']);
});

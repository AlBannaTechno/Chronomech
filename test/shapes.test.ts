import { describe, expect, it } from 'vitest';
import { addArbor, updatePart, updatePlate } from '../src/engine/compose';
import { type Design, emptyDesign, isGear, KITS, type Kind, type Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { fromFile, toFile } from '../src/engine/files/file';
import { planMarks } from '../src/engine/files/plan';
import { bodiesOf, isBought } from '../src/engine/files/shape';
import { mainPlate, top } from '../src/engine/frame';
import { wallCuts, wallsOf } from '../src/engine/housing';
import { PARTS } from '../src/engine/parts';
import { Train } from '../src/engine/train';
import { designSolid, gearSolid, volumeOfSolid } from '../src/scene/print';
import { analyse } from '../src/state/analysis';

const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;
const housed = (design: Design, patch = {}) =>
  updatePlate(design, mainPlate(design)?.id as string, { walls: true, ...patch });

describe('housing', () => {
  it('closes the space between two plates and is cut at both ends', () => {
    const design = housed(example('gearbox'));
    const walls = wallsOf(design);
    expect(walls?.lid?.name).toBe('Cover');
    expect(walls?.high).toBe(walls?.lid?.z);
    expect(analyse(design).issues).toEqual([]);
    expect(wallCuts(design, [{ plate: walls?.plate as never, from: -50, to: 50 }])).toHaveLength(2);
    const bare = example('gearbox');
    const volume = (d: Design) => volumeOfSolid(designSolid(d, new Train(d)));
    expect(volume(design)).toBeGreaterThan(volume(bare));
    expect(fromFile(toFile({ ...design, id: 'mine' }))).toEqual({ design });
  });

  it('says what stands in the way of the walls', () => {
    const plate = mainPlate(example('gearbox'));
    const tight = housed(example('gearbox'), {
      shape: { ...plate?.shape, type: 'rect', width: 360, height: 150 },
    });
    expect(analyse(tight).issues.some((i) => i.text.includes('wall'))).toBe(true);
  });
});

describe('shapes for paper and printing', () => {
  const kinds = Object.entries(PARTS).flatMap(([kind, spec]) =>
    spec.add && kind !== 'gear'
      ? (spec.tool?.kinds ?? (Object.keys(KITS) as Kind[])).map((on) => [kind, on] as const)
      : [],
  );
  it.each(kinds)('knows a shape for a %s of a %s', (kind, on) => {
    const { design, id } = addArbor(emptyDesign(on), { x: 0, y: 0 });
    const made = PARTS[kind as Part['kind']].add?.(design, id);
    const next = made?.design as Design;
    const part = next.parts.find((p) => p.id === made?.id) as Part;
    expect(planMarks(next, new Train(next), { weight: 0.1, filled: true }).length).toBeGreaterThan(0);
    if (isBought(part)) return;
    const bodies = bodiesOf(next, part);
    expect(bodies.length).toBeGreaterThan(0);
    for (const b of bodies) expect(b.high).toBeGreaterThan(b.low);
  });

  it('slants the teeth of a ring', () => {
    const [any] = example('gearbox').parts.filter(isGear);
    if (!any) throw new Error('no gear');
    const { helix, ...rest } = any;
    const base = { ...rest, type: 'internal' as const, teeth: 60, spokes: 0 };
    const [plain, slanted] = [gearSolid(base, 0), gearSolid({ ...base, helix: 20 }, 0)];
    expect(slanted.corners.length).toBeGreaterThan(plain.corners.length);
    expect(volumeOfSolid(slanted) / volumeOfSolid(plain)).toBeCloseTo(1, 2);
  });
});

it('finds the load on both blocks of a lying arbor', () => {
  const design = example('angle');
  const lying = design.arbors.filter((a) => a.lying);
  const strains = lying.flatMap((a) => analyse(design).strength().arbors.get(a.id) ?? []);
  expect(strains.length).toBeGreaterThan(0);
  for (const s of strains) {
    expect(s.bearings.map((b) => b.name)).toEqual(['block 1', 'block 2']);
    expect(Number.isFinite(s.stress) && s.stress > 0).toBe(true);
  }
});

it('keeps a gear under its cover however far it is moved up', () => {
  const design = example('gearbox');
  const gear = design.parts.find((p) => p.name === 'Output gear') as Part;
  for (const by of [10, 40, 400]) {
    const next = updatePart(design, gear.id, { at: gear.at + by }, true);
    const moved = next.parts.find((p) => p.id === gear.id) as Part;
    const cover = next.plates.find((p) => p.name === 'Cover');
    expect(moved.at).toBeCloseTo(gear.at + by, 3);
    expect(cover?.z).toBeGreaterThan(moved.at);
    expect(top(next.plates[0] as never)).toBe(top(design.plates[0] as never));
  }
});

import { describe, expect, it } from 'vitest';
import {
  addArbor,
  addBrake,
  addMotor,
  addPlanetary,
  addPlate,
  arrange,
  bridgePoints,
  bringInLine,
  closeHeight,
  duplicate,
  type GearSettings,
  gearSettings,
  layArbor,
  matchTeeth,
  moveToArbor,
  NEW_ARBOR,
  outOfLine,
  placeGear,
  toggleHeld,
  updateArbor,
  updatePart,
} from '../src/engine/compose';
import { arborOf, type Design, emptyDesign, type GearPart, isGear, type Plate } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { reviewOf } from '../src/engine/review';
import { gearTarget, targetsAt } from '../src/engine/target';
import { Train } from '../src/engine/train';

const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;
const named = (design: Design, name: string) =>
  [...design.parts, ...design.arbors, ...design.plates].find((p) => p.name === name)?.id as string;
const gear = (design: Design, id: string) => design.parts.find((p) => p.id === id) as GearPart;
const issues = (design: Design) => reviewOf(design, new Train(design)).map((i) => i.text);
const put = (design: Design, patch: Partial<GearSettings>, x: number, y: number, selected?: string) => {
  const settings = { ...gearSettings(design, patch.type ?? 'spur'), ...patch };
  const { spot } = gearTarget(design, settings, { x, y }, { reach: 5, grid: 5 }, selected);
  const made = placeGear(design, spot);
  return { ...made, gear: gear(made.design, made.id) };
};
const housing = () =>
  addPlate(emptyDesign('machine'), { type: 'rect', width: 400, height: 240 }, { x: 0, y: 0 }).design;

/** A gear pair to a second shaft and one back into line with the first. */
function returning() {
  const a = put(housing(), { teeth: 20 }, -60, 0);
  const b = put(a.design, { teeth: 60 }, -60 + 24, 0);
  const c = put(b.design, { teeth: 20 }, 20, 0, b.id);
  const d = put(c.design, { teeth: 60 }, -60, 0);
  return { design: d.design, first: a.gear, last: d.gear, small: c.gear };
}

describe('shafts in line', () => {
  it('gives a gear that comes back a shaft of its own', () => {
    const { design, first, last } = returning();
    expect(last.arborId).not.toBe(first.arborId);
    expect(arborOf(design, last.arborId).inLine).toBe(first.arborId);
    expect(new Train(design).contacts.filter((c) => !c.fault)).toHaveLength(2);
    expect(new Train(design).ratio(last.arborId)).toBeCloseTo(1 / 9);
  });
  it('keeps them in line, or tells and mends it', () => {
    const { design, small } = returning();
    const off = updatePart(design, small.id, { teeth: 24 });
    const [found] = outOfLine(off);
    if (!found) return expect(outOfLine(off)).toEqual([]);
    expect(issues(off).join()).toContain('line');
    expect(outOfLine(bringInLine(off, found.arbor.id))).toEqual([]);
  });
  it('lists every arbor that a click could mean, the selected one first', () => {
    const { design, first, last } = returning();
    const there = (selected?: string) =>
      targetsAt(design, 'brake', { x: -60, y: 0 }, 5, selected)?.choices.map((c) => c.id);
    expect(there()).toEqual([last.arborId, first.arborId, NEW_ARBOR]);
    expect(there(first.id)?.[0]).toBe(first.arborId);
  });
});

describe('covers', () => {
  it('rise when a gear is pushed up under them', () => {
    const a = put(housing(), { teeth: 40 }, 0, 0);
    const covered = addPlate(a.design, { type: 'round', radius: 60 }, { x: 0, y: 0 });
    const next = updatePart(covered.design, a.id, { at: a.gear.at + 9 });
    const [before, after] = [covered.design, next].map((d) => d.plates.find((p) => p.id === covered.id)?.z);
    expect((after as number) - (before as number)).toBeCloseTo(9);
    expect(issues(next).filter((t) => t.includes('cuts'))).toEqual([]);
  });
});

describe('gears', () => {
  it('can be cut to fit a neighbour, and brought to its height', () => {
    const a = put(housing(), { type: 'helical', teeth: 20 }, 0, 0);
    const b = put(a.design, { type: 'helical', teeth: 40 }, 24, 0);
    const wrong = updatePart(
      { ...b.design, parts: b.design.parts.map((p) => (p.id === b.id ? { ...p, helix: 20 } : p)) } as Design,
      b.id,
      { at: b.gear.at },
    );
    expect(new Train(wrong).contacts[0]?.fault?.kind).toBe('unlike');
    const mended = matchTeeth(wrong, gear(wrong, a.id), gear(wrong, b.id)) as Design;
    expect(new Train(mended).contacts[0]?.fault).toBeNull();
    const low = updatePart(mended, b.id, { at: b.gear.at + 15 });
    expect(new Train(low).contacts.filter((c) => !c.fault)).toEqual([]);
    const level = closeHeight(low, gear(low, a.id), gear(low, b.id));
    expect(new Train(level).contacts[0]?.fault).toBeNull();
  });
  it('take the gears they mesh with along to a new height', () => {
    const design = example('gearbox');
    const id = named(design, 'First gear');
    const next = updatePart(design, id, { at: gear(design, id).at + 6 }, true);
    expect(new Train(next).contacts.filter((c) => !c.fault)).toHaveLength(2);
  });
  it('run inside a slanted ring', () => {
    const a = put(housing(), { type: 'helical', teeth: 20 }, 0, 0);
    const ring = put(a.design, { type: 'internal', teeth: 80 }, 58, 0);
    expect(ring.gear.helix).toBe(a.gear.helix);
    expect(new Train(ring.design).contacts[0]?.fault).toBeNull();
  });
  it('move to another arbor', () => {
    const a = put(housing(), { teeth: 40 }, 0, 0);
    const b = addArbor(a.design, { x: 100, y: 0 });
    const next = moveToArbor(b.design, a.id, b.id);
    expect(gear(next, a.id).arborId).toBe(b.id);
  });
});

describe('arbors', () => {
  it('lie down and stand up again', () => {
    const a = put(housing(), { teeth: 40 }, 0, 0);
    const flat = layArbor(a.design, a.gear.arborId, true);
    expect(arborOf(flat, a.gear.arborId).lying).toBeDefined();
    expect(issues(flat).filter((t) => t.includes('cuts'))).toEqual([]);
    const back = layArbor(flat, a.gear.arborId, false);
    expect(arborOf(back, a.gear.arborId).lying).toBeUndefined();
    expect(issues(back).filter((t) => t.includes('cuts'))).toEqual([]);
  });
  it('take along what they drive when a place is typed', () => {
    const design = example('gearbox');
    const input = named(design, 'Input shaft');
    const next = updateArbor(design, input, { x: -100, y: 5 }, true);
    expect(new Train(next).contacts.filter((c) => !c.fault)).toHaveLength(2);
  });
});

describe('several things at once', () => {
  it('copies them all, whatever they are', () => {
    const design = example('planetary');
    const copy = duplicate(
      design,
      design.arbors.map((a) => a.id),
    );
    expect(copy?.design.parts).toHaveLength(design.parts.length * 2);
    expect(copy?.ids.length).toBeGreaterThan(1);
  });
  it('turns round and back to the same numbers', () => {
    const design = example('gearbox');
    const ids = design.arbors.map((a) => a.id);
    let next = design;
    for (let i = 0; i < 24; i++) next = arrange(next, ids, 'left');
    for (const [i, a] of next.arbors.entries()) {
      expect(a.x).toBeCloseTo(design.arbors[i]?.x as number, 2);
      expect(a.y).toBeCloseTo(design.arbors[i]?.y as number, 2);
    }
  });
  it('mirrors slanted teeth to the other hand', () => {
    const design = example('gearbox');
    const next = arrange(
      design,
      design.arbors.map((a) => a.id),
      'mirrorX',
    );
    const [a, b] = [design, next].map((d) => gear(d, named(d, 'Input pinion')).helix as number);
    expect(b).toBe(-(a as number));
    expect(new Train(next).contacts.filter((c) => c.fault)).toEqual([]);
  });
});

describe('the check', () => {
  const stage = (patch: object) => {
    const a = addArbor(housing(), { x: 0, y: 0 });
    const b = addPlanetary(a.design, a.id);
    return issues(updatePart(b.design, b.id, patch));
  };
  it('knows when planets cannot be put in', () => {
    const plain = stage({});
    expect(stage({ planets: 5 }).length).toBeGreaterThan(plain.length);
  });
  it('sees a motor on a lying shaft run into an upright gear', () => {
    const design = example('angle');
    const motor = named(design, 'Motor');
    const at = design.parts.find((p) => p.id === motor)?.at as number;
    expect(issues(updatePart(design, motor, { at: at / 2 })).join()).toContain('Motor');
  });
  it('lets a bridge hold one arbor less and more', () => {
    const design = example('watch');
    const [bridge, fourth] = [named(design, 'Train bridge'), named(design, 'Fourth arbor')];
    const holds = (d: Design) =>
      bridgePoints(d, d.plates.find((p) => p.id === bridge) as Plate).flatMap((p) => p.staff?.id ?? []);
    const less = toggleHeld(design, bridge, fourth);
    expect(holds(design)).toContain(fourth);
    expect(holds(less)).toHaveLength(holds(design).length - 1);
    expect(issues(toggleHeld(less, bridge, fourth))).toEqual([]);
  });
  it('puts a motor and a load outside of a cover that comes later', () => {
    const a = put(housing(), { teeth: 20 }, 0, 0);
    const b = put(a.design, { teeth: 60 }, 24, 0);
    const c = addMotor(b.design, a.gear.arborId);
    const d = addBrake(c.design, b.gear.arborId);
    const e = addPlate(d.design, { type: 'rect', width: 400, height: 240 }, { x: 0, y: 0 });
    expect(issues(e.design)).toEqual([]);
    expect(e.design.parts.filter(isGear)).toHaveLength(2);
  });
});

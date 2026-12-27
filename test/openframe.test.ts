import { describe, expect, it } from 'vitest';
import { standOf, updateBase, wholeBounds, withBase } from '../src/engine/base';
import { buildAs, heldBy, opened, type Seat, seatAs, seatOf, tips } from '../src/engine/build';
import { addPlate, pillarsOf, remove, rename, updatePart, updatePlate } from '../src/engine/compose';
import { BASE, type Design, emptyDesign, KITS, nameOf } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { fromFile, toFile } from '../src/engine/files/file';
import { partsList } from '../src/engine/files/parts';
import { boundsOf, mainPlate, staffsOf } from '../src/engine/frame';
import { drawnPlate } from '../src/engine/hand';
import { handlesOf } from '../src/engine/handles';
import { distanceTo, merged } from '../src/engine/merge';
import { armOf, bodyDistance, isOpen, outlineOf, postClashes, postsOf } from '../src/engine/openframe';
import { reviewOf } from '../src/engine/review';
import { supportOf } from '../src/engine/support';
import { Train } from '../src/engine/train';
import { designSolid, volumeOfSolid } from '../src/scene/print';
import { example } from './hand';

const errors = (d: Design) => reviewOf(d, new Train(d)).filter((i) => i.level === 'error');
const speeds = (d: Design) => {
  const train = new Train(d);
  return d.arbors.map((a) => train.ratio(a.id));
};
const framed = EXAMPLES.map((e) => [e.id, e.design] as const).filter(([, d]) => mainPlate(d));

describe('bars that grow together', () => {
  it('become one edge around, with an opening where they close a loop', () => {
    const corner = [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 30, y: 50 },
    ];
    const bars = corner.map((a, i) => ({
      type: 'bar' as const,
      ...{ a, b: corner[(i + 1) % 3] as { x: number; y: number }, r: 4 },
    }));
    const { outer, holes } = merged(bars, 2);
    expect(outer.length).toBeGreaterThan(10);
    expect(holes).toHaveLength(1);
    expect(Math.min(...bars.map((b) => distanceTo(b, 30, 0)))).toBeCloseTo(-4);
    expect(Math.min(...bars.map((b) => distanceTo(b, 30, 17)))).toBeGreaterThan(0);
  });
});

describe('an open frame', () => {
  it.each(framed)('holds every arbor of %s, and turns back into the same plates', (_, design) => {
    const open = buildAs(design, 'frame');
    expect(heldBy(open)).toBe('frame');
    // The gears stay where they are, and turn as before.
    expect(open.parts).toBe(design.parts);
    expect(open.arbors).toBe(design.arbors);
    expect(speeds(open)).toEqual(speeds(design));
    expect(supportOf(open).arbors).toEqual(supportOf(design).arbors);
    expect(errors(open).length).toBeLessThanOrEqual(errors(design).length);
    if (heldBy(design) === 'plates') expect(buildAs(open, 'plates')).toEqual(design);
    for (const plate of open.plates.filter(isOpen)) {
      const { outer, holes } = outlineOf(open, plate);
      expect(outer.length, plate.name).toBeGreaterThan(5);
      expect(JSON.stringify([outer, holes])).not.toMatch(/null|NaN/);
      for (const s of staffsOf(open))
        for (const b of s.bearings.filter((o) => o.id === plate.id))
          expect(bodyDistance(open, plate, s), `${s.name} in ${b.id}`).toBeLessThan(0);
    }
  });

  it('is much lighter than the plate, and hides less', () => {
    const [open, solid] = [example('first-reduction'), example('reduction-plates')];
    const weight = (d: Design) =>
      partsList(d)
        .filter((r) => /frame|plate/i.test(r.name))
        .reduce((sum, r) => sum + (r.mass ?? 0) * r.count, 0);
    expect(weight(open)).toBeLessThan(weight(solid) * 0.2);
  });

  it('stands on posts that no wheel runs into', () => {
    for (const id of ['first-reduction', 'first-planetary']) {
      const design = example(id);
      const front = design.plates.find((p) => p.name === 'Front frame');
      if (!front) throw new Error('No front frame');
      expect(postsOf(design, front)).toHaveLength(3);
      expect(pillarsOf(design).filter((p) => p.plateId === front.id)).toHaveLength(3);
      expect(postClashes(design)).toEqual([]);
      expect(errors(design)).toEqual([]);
    }
  });

  it('is drawn like a plate, follows what it holds, and has bars of any width', () => {
    const empty = emptyDesign('machine');
    const made = drawnPlate(empty, 'frame', { x: -100, y: 100 }, { x: 100, y: -100 });
    const plate = made?.design.plates[0];
    if (!made || !plate) throw new Error('No frame');
    expect([isOpen(plate), plate.name]).toEqual([true, 'Main frame']);
    const design = example('first-reduction');
    const [back] = design.plates;
    if (!back) throw new Error('No back frame');
    const area = (d: Design) => volumeOfSolid(designSolid(d, new Train(d)));
    expect(area(updatePlate(design, back.id, { arm: armOf(design, back) * 2 }))).toBeGreaterThan(
      area(design),
    );
    expect(isOpen(opened(design, back.id, false).plates[0] as typeof back)).toBe(false);
  });
});

describe('a base', () => {
  it.each(framed)('stands under %s, and nothing hangs into it', (_, design) => {
    const stood = seatAs(design, 'base');
    const stand = standOf(stood);
    const box = boundsOf(stood);
    if (!stand || !box) throw new Error('No base');
    expect(stand.top).toBeLessThan(box.bottom);
    // Behind a pendulum it is a board that carries the clock.
    expect(stand.legs.length > 0 || stand.board !== undefined).toBe(true);
    for (const l of stand.legs) expect(l.y).toBeGreaterThan(stand.top);
    expect(tips(stood)).toBe(false);
    expect(wholeBounds(stood)?.bottom).toBeCloseTo(stand.bottom);
    expect(stood.parts).toBe(design.parts);
  });

  it('comes and goes with one button, and everything else stays', () => {
    for (const first of ['flat', 'upright', 'base'] as Seat[]) {
      const start = seatAs(example('reduction-plates'), first);
      for (const next of ['flat', 'upright', 'base'] as Seat[]) {
        const there = seatAs(start, next);
        expect(seatOf(there)).toBe(next);
        expect(seatAs(there, first)).toEqual(start);
      }
    }
  });

  it('grows with the machine until it gets a size, and then says when it is too small', () => {
    const design = example('first-reduction');
    const width = (d: Design) => (standOf(d)?.right ?? 0) - (standOf(d)?.left ?? 0);
    const wheel = design.parts.find((p) => p.name === 'Output wheel');
    if (!wheel) throw new Error('No wheel');
    const large = updatePart(design, wheel.id, { teeth: 260 });
    expect(width(large)).toBeGreaterThan(width(design));
    const small = updateBase(design, { width: 100 });
    expect(width(small)).toBeCloseTo(100);
    expect(tips(small)).toBe(true);
    expect(reviewOf(small, new Train(small)).some((i) => i.parts.includes(BASE))).toBe(true);
  });

  it('has a name, handles, a row in the parts list, and can be deleted', () => {
    const design = rename(example('first-reduction'), BASE, 'Foot');
    expect(nameOf(design, BASE)).toBe('Foot');
    expect(partsList(design).some((r) => r.name === 'Foot')).toBe(true);
    const handles = handlesOf(design, BASE);
    expect(handles.map((h) => h.key)).toEqual(['width', 'depth', 'air']);
    for (const h of handles) {
      const more = h.pull?.(40, 1);
      if (!more) throw new Error(`Nothing comes of ${h.key}`);
      expect(standOf(more)).not.toEqual(standOf(design));
    }
    const without = remove(design, [BASE]);
    expect(without.base).toBeUndefined();
    expect(without.parts).toEqual(design.parts);
    // It needs something that stands on it.
    expect(standOf(withBase(emptyDesign('machine')))).toBeNull();
  });
});

it('comes back from a file with its frame and its base, and refuses broken ones', () => {
  const design = updateBase(example('first-planetary'), { air: 50, width: 300 });
  expect(fromFile(toFile({ ...design, id: 'mine' }))).toEqual({ design });
  const broken = (change: (d: Record<string, unknown>) => void) => {
    const data = JSON.parse(toFile(design));
    change(data.design);
    return fromFile(JSON.stringify(data));
  };
  expect(broken((d) => Object.assign(d.base as object, { thickness: 'thick' }))).toHaveProperty('problem');
  expect(broken((d) => Object.assign(d.base as object, { material: 'cheese' }))).toHaveProperty('problem');
  expect(broken((d) => Object.assign((d.plates as object[])[0] as object, { arm: -3 }))).toHaveProperty(
    'problem',
  );
});

it('has a usual size for each kind of design', () => {
  for (const kind of ['watch', 'clock', 'machine', 'large'] as const) {
    const made = addPlate(emptyDesign(kind), { type: 'round', radius: 10 }, { x: 0, y: 0 }, 'plate', true);
    const [plate] = made.design.plates;
    if (!plate) throw new Error('No frame');
    expect(armOf(made.design, plate)).toBeLessThan(KITS[kind].bridge.radius);
  }
});

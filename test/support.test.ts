import { describe, expect, it } from 'vitest';
import {
  addArbor,
  addBridge,
  addPlate,
  gearSettings,
  gearSpot,
  moveBy,
  movedBy,
  placeGear,
  remove,
  updateArbor,
  updatePart,
  updatePlate,
} from '../src/engine/compose';
import { type Design, emptyDesign, KITS, type Kind, type Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { mainPlate, staffsOf, top } from '../src/engine/frame';
import { adviceFor } from '../src/engine/join';
import { PARTS } from '../src/engine/parts';
import { reviewOf } from '../src/engine/review';
import { grounded, holdAll, supportOf, withFloor } from '../src/engine/support';
import { Train } from '../src/engine/train';

const STEP = 1 / 240;
const real = (design: Design) => new Train(design, supportOf(design).arbors);
const errors = (design: Design) =>
  reviewOf(design, real(design))
    .filter((i) => i.level === 'error')
    .map((i) => i.text);
const run = (train: Train, seconds: number) => {
  for (let t = 0; t < seconds; t += STEP) for (const m of train.mechanisms) train.step(m, STEP);
};
const gear = (design: Design, x: number, y: number, teeth: number) =>
  placeGear(design, gearSpot(design, { ...gearSettings(design), teeth }, { x, y }, { reach: 5, grid: 10 }));
const arborOfPart = (design: Design, id: string) => design.parts.find((p) => p.id === id)?.arborId as string;

/** A motor with a gear that turns a second one, drawn without anything that holds them. */
function pair() {
  const start = addArbor(emptyDesign('machine'), { x: 0, y: 0 });
  const driven = PARTS.motor.add?.(start.design, start.id).design as Design;
  const one = gear(driven, 0, 0, 20);
  const two = gear(one.design, 81, 0, 60);
  return { design: two.design, motor: start.id, wheel: arborOfPart(two.design, two.id) };
}

describe('a gear that nothing drives', () => {
  it('does not spin on after it was moved out of its train', () => {
    const drawn = pair();
    const design = holdAll(drawn.design) as Design;
    const before = real(design);
    run(before, 2);
    expect(Math.abs(before.speedOf(drawn.wheel))).toBeGreaterThan(50);
    const apart = grounded(design, updateArbor(design, drawn.wheel, { x: 300, y: -200 }));
    const after = real(apart);
    after.adopt(before);
    run(after, 0.1);
    expect(after.speedOf(drawn.wheel)).toBe(0);
    expect(Math.abs(after.speedOf(drawn.motor))).toBeGreaterThan(200);
  });

  it('runs down behind a clutch that has let it go', () => {
    const start = addArbor(emptyDesign('machine'), { x: 0, y: 0 });
    let design = withFloor(PARTS.motor.add?.(start.design, start.id).design as Design, { x: 0, y: 0 });
    const clutch = PARTS.clutch.add?.(design, start.id) as { design: Design; id: string };
    design = updatePart(clutch.design, clutch.id, { engaged: true } as Partial<Part>);
    const out = (design.parts.find((p) => p.id === clutch.id) as unknown as { outId: string }).outId;
    design = placeGear(
      design,
      gearSpot(design, { ...gearSettings(design), teeth: 40 }, { x: 0, y: 0 }, { reach: 0, grid: 0 }, out),
    ).design;
    const joined = real(design);
    run(joined, 5);
    const speed = Math.abs(joined.speedOf(out));
    expect(speed).toBeGreaterThan(50);
    const open = real(updatePart(design, clutch.id, { engaged: false } as Partial<Part>));
    open.adopt(joined);
    run(open, 1);
    expect(Math.abs(open.speedOf(out))).toBeGreaterThan(speed * 0.5);
    run(open, 30);
    expect(Math.abs(open.speedOf(out))).toBeLessThan(speed * 1e-3);
  });
});

describe('what nothing holds', () => {
  it('is found in no example', () => {
    for (const { design } of EXAMPLES) {
      expect(supportOf(design).arbors.size, design.name).toBe(0);
      expect(supportOf(design).plates, design.name).toEqual([]);
    }
  });

  it('neither turns nor drives, and is put right with one button', () => {
    const { design, motor, wheel } = pair();
    expect(supportOf(design).arbors).toEqual(new Set([motor, wheel]));
    const train = real(design);
    run(train, 1);
    expect([train.speedOf(motor), train.speedOf(wheel)]).toEqual([0, 0]);
    expect(errors(design)).toHaveLength(2);
    const advice = adviceFor(design, train);
    expect(advice).toMatchObject({ stuck: true, title: 'Motor, Gear 1 and Gear 2 hang in the air' });
    const held = advice?.fix?.make()?.design as Design;
    expect(supportOf(held).arbors.size).toBe(0);
    expect(errors(held)).toEqual([]);
    const now = real(held);
    run(now, 1);
    expect(Math.abs(now.speedOf(wheel))).toBeGreaterThan(50);
  });

  it('leaves the rest of the train running', () => {
    const drawn = pair();
    const plate = addPlate(drawn.design, { type: 'rect', width: 100, height: 100 }, { x: 0, y: 0 });
    expect(supportOf(plate.design).arbors).toEqual(new Set([drawn.wheel]));
    const train = real(plate.design);
    run(train, 1);
    expect(train.speedOf(drawn.wheel)).toBe(0);
    expect(Math.abs(train.speedOf(drawn.motor))).toBeGreaterThan(200);
    expect(adviceFor(plate.design, train)?.fix?.label).toBe('Make Main plate reach under it');
  });

  it('counts a plate without pillars as air', () => {
    const { design } = pair();
    const base = addPlate(design, { type: 'rect', width: 500, height: 300 }, { x: 0, y: 0 }).design;
    const cover = addPlate(base, { type: 'rect', width: 100, height: 100 }, { x: 600, y: 0 });
    const high = updatePlate(cover.design, cover.id, { z: 80 });
    expect(supportOf(high).plates.map((p) => p.id)).toEqual([cover.id]);
    expect(errors(high)).toEqual(['Plate 1 hangs in the air. Nothing carries it.']);
    expect(supportOf(holdAll(high) as Design).plates).toEqual([]);
  });
});

describe('the main plate', () => {
  it.each(Object.keys(KITS) as Kind[])('comes with the first gear of a %s', (kind) => {
    const { extent } = KITS[kind];
    const start = withFloor(emptyDesign(kind), { x: extent, y: 0 });
    const made = gear(start, extent, 0, 30);
    expect(made.design.plates).toHaveLength(1);
    const [staff] = staffsOf(made.design);
    expect(staff?.bearings.map((b) => b.name)).toEqual(['Main plate']);
    expect(staff?.from).toBeLessThan(
      top(mainPlate(made.design) as NonNullable<ReturnType<typeof mainPlate>>),
    );
    expect(errors(made.design)).toEqual([]);
  });

  it('grows under a gear that is moved past its edge, with the plate over it', () => {
    const { design: first, id } = gear(withFloor(emptyDesign('machine'), { x: 0, y: 0 }), 0, 0, 40);
    let design = first;
    const base = mainPlate(design) as NonNullable<ReturnType<typeof mainPlate>>;
    design = addPlate(design, base.shape, base).design;
    const before = design;
    const out = moveBy(design, movedBy(design, [id], false), 400, 0);
    expect(supportOf(out).arbors.size).toBe(1);
    design = grounded(before, out);
    expect(supportOf(design)).toEqual({ arbors: new Set(), plates: [] });
    const [low, high] = design.plates;
    expect(high?.shape).toEqual(low?.shape);
    // The edge on the other side stays where it was.
    const left = (p: typeof low) => (p?.shape.type === 'rect' ? p.x - p.shape.width / 2 : 0);
    expect(left(low)).toBeCloseTo(left(base), 6);
    expect(errors(design)).toEqual([]);
  });

  it('stays away when somebody deletes it, and as it is when it is locked', () => {
    const { design } = gear(withFloor(emptyDesign('machine'), { x: 0, y: 0 }), 0, 0, 40);
    const base = mainPlate(design)?.id as string;
    const bare = remove(design, [base]);
    expect(grounded(design, bare).plates).toEqual([]);
    const locked = { ...design, locked: [base] };
    const far = addArbor(locked, { x: 900, y: 0 }).design;
    expect(grounded(locked, far)).toBe(far);
  });

  it('holds what lies on it', () => {
    const { design: first, id } = addArbor(emptyDesign('large'), { x: 0, y: 0 });
    let design = updateArbor(first, id, { lying: { angle: 0, z: 300 } });
    design = PARTS.waterwheel.add?.(design, id).design as Design;
    expect(supportOf(design).arbors.size).toBe(1);
    const held = holdAll(design) as Design;
    expect(supportOf(held).arbors.size).toBe(0);
    expect(errors(held)).toEqual([]);
  });

  it('carries a bridge that follows its arbor', () => {
    const { design: first, id } = gear(withFloor(emptyDesign('machine'), { x: 0, y: 0 }), 0, 0, 40);
    let design = first;
    const arborId = arborOfPart(design, id);
    design = addBridge(design, [arborId])?.design as Design;
    expect(staffsOf(design)[0]?.bearings).toHaveLength(2);
    design = grounded(design, moveBy(design, movedBy(design, [id], false), 300, 100));
    expect(supportOf(design)).toEqual({ arbors: new Set(), plates: [] });
    expect(staffsOf(design)[0]?.bearings).toHaveLength(2);
  });
});

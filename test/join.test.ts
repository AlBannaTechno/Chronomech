import { describe, expect, it } from 'vitest';
import { addArbor, gearSettings, gearSpot, type Made, placeGear } from '../src/engine/compose';
import { type Design, emptyDesign, type GearType, isSource, type Kind } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { adviceFor, stillParts } from '../src/engine/join';
import { PARTS } from '../src/engine/parts';
import { reviewOf } from '../src/engine/review';
import { grounded } from '../src/engine/support';
import { Train } from '../src/engine/train';

const advice = (design: Design) => adviceFor(design, new Train(design));
const errors = (design: Design) => reviewOf(design, new Train(design)).filter((i) => i.level === 'error');
const put = (design: Design, kind: 'motor' | 'brake' | 'spring' | 'weight', x: number, y: number): Design => {
  const made = addArbor(design, { x, y });
  const { add } = PARTS[kind];
  return add ? grounded(design, add(made.design, made.id).design) : design;
};
const gear = (design: Design, x: number, y: number, teeth = 60, type: GearType = 'spur'): Design => {
  const settings = { ...gearSettings(design, type), ...(type === 'worm' ? {} : { teeth }) };
  return grounded(
    design,
    placeGear(design, gearSpot(design, settings, { x, y }, { reach: 5, grid: 10 })).design,
  );
};
const fix = (design: Design): Design => {
  const made = advice(design)?.fix?.make();
  expect(made, advice(design)?.title).toBeTruthy();
  return grounded(design, (made as Made).design);
};
/** Everything that turns, by its name. */
const turning = (design: Design) => {
  const train = new Train(design);
  return design.parts.filter((p) => train.nodeOf(p).ratio !== 0).map((p) => p.name);
};

describe('advice on what does not turn', () => {
  it('has nothing to say about the examples', () => {
    for (const { design } of EXAMPLES) expect(advice(design), design.name).toBeNull();
  });

  it('leads from a motor to a running pair of gears', () => {
    let design = put(emptyDesign('machine'), 'motor', 0, 0);
    expect(advice(design)?.stuck).toBe(false);
    design = fix(design);
    expect(turning(design)).toEqual(['Motor', 'Gear 1']);
    expect(advice(design)?.title).toContain('turns Gear 1');
    design = fix(design);
    expect(turning(design)).toEqual(['Motor', 'Gear 1', 'Gear 2']);
    expect(advice(design)).toBeNull();
    expect(errors(design)).toEqual([]);
  });

  it.each(['watch', 'clock', 'machine', 'large'] as Kind[])(
    'gives gears of a %s something to drive them',
    (kind) => {
      const design = gear(emptyDesign(kind), 0, 0);
      expect(advice(design)?.title).toMatch(/^Nothing drives (Gear|Wheel) 1 yet$/);
      const driven = fix(design);
      expect(driven.parts.filter(isSource)).toHaveLength(1);
      expect(turning(driven)).toHaveLength(2);
    },
  );

  it('joins gears that stand apart from the motor', () => {
    let design = put(emptyDesign('machine'), 'motor', -80, 20);
    design = gear(design, 80, -70);
    design = gear(design, 150, -220);
    expect(advice(design)).toMatchObject({ stuck: true, title: 'Gear 1 and Gear 2 stand still' });
    const joined = fix(design);
    expect(turning(joined).sort()).toEqual(['Gear 1', 'Gear 2', 'Motor']);
    expect(errors(joined)).toEqual([]);
    expect(advice(joined)).toBeNull();
    expect(joined.arbors).toHaveLength(2);
  });

  it('brings the motor to a train that is complete without it', () => {
    let design = gear(emptyDesign('machine'), 0, 0, 20);
    design = gear(design, 81, 0, 60);
    expect(new Train(design).contacts.filter((c) => !c.fault)).toHaveLength(1);
    design = put(design, 'motor', -200, 0);
    const [before] = design.parts.filter(isSource);
    const joined = fix(design);
    expect(turning(joined).sort()).toEqual(['Gear 1', 'Gear 2', 'Motor']);
    expect(joined.parts.find((p) => p.id === before?.id)).toMatchObject({ name: 'Motor', torque: 0.55 });
    expect(errors(joined)).toEqual([]);
  });

  it('moves a train of its own against one that turns', () => {
    let design = put(emptyDesign('machine'), 'motor', 0, 0);
    design = fix(design);
    design = gear(design, 300, 0, 20);
    design = gear(design, 381, 0, 60);
    expect(stillParts(design, new Train(design))).toHaveLength(2);
    const joined = fix(design);
    expect(turning(joined)).toHaveLength(4);
    expect(errors(joined)).toEqual([]);
  });

  it('gives a load that stands alone a turning arbor', () => {
    let design = put(emptyDesign('machine'), 'motor', 0, 0);
    design = fix(fix(design));
    design = put(design, 'brake', 0, 300);
    expect(advice(design)?.title).toBe('Load stands still');
    const joined = fix(design);
    expect(turning(joined)).toContain('Load');
    expect(errors(joined)).toEqual([]);
  });

  it('joins gears that lie across the others', () => {
    let worm = put(emptyDesign('machine'), 'motor', 0, 0);
    worm = gear(fix(worm), 300, 0, 1, 'worm');
    expect(turning(fix(worm))).toHaveLength(3);
    let bevel = put(emptyDesign('machine'), 'motor', 0, 0);
    bevel = fix(gear(bevel, 200, 0, 24, 'bevel'));
    expect(turning(bevel)).toHaveLength(2);
    bevel = fix(gear(bevel, 300, 0, 24, 'bevel'));
    expect(turning(bevel)).toHaveLength(3);
  });

  it('names what locks', () => {
    let design = put(emptyDesign('machine'), 'motor', 0, 0);
    design = fix(fix(design));
    const [a, b] = design.arbors.map((arbor) => arbor.id);
    const [one] = design.parts.filter((p) => p.kind === 'gear' && p.arborId === a);
    // The same pair again, with other sizes, wants another speed.
    const extra = { ...one, id: 'g8', name: 'Gear 8', at: 80, teeth: 40, arborId: a };
    const other = { ...one, id: 'g9', name: 'Gear 9', at: 80, teeth: 40, arborId: b };
    design = { ...design, parts: [...design.parts, extra, other] as Design['parts'] };
    expect(advice(design)).toMatchObject({ stuck: true, title: expect.stringContaining('lock') });
  });
});

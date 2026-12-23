import { describe, expect, it } from 'vitest';
import {
  addArbor,
  addBridge,
  addPlate,
  arrange,
  closeGap,
  duplicate,
  group,
  moveBy,
  movedBy,
  remove,
  setDirection,
  updatePart,
} from '../src/engine/compose';
import { arborOf, emptyDesign, isGear } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { staffsOf } from '../src/engine/frame';
import { fromMachine } from '../src/engine/fromMachine';
import { reviewOf } from '../src/engine/review';
import { Train } from '../src/engine/train';

const watch = EXAMPLES.find((e) => e.id === 'watch')?.design as (typeof EXAMPLES)[number]['design'];
const byName = (name: string) => {
  const found = [...watch.arbors, ...watch.parts, ...watch.plates].find((p) => p.name === name);
  if (!found) throw new Error(`Nothing called "${name}"`);
  return found.id;
};
const faults = (design: typeof watch) => new Train(design).contacts.filter((c) => c.fault);

describe('an empty drawing', () => {
  it('takes a plate, an arbor and a bridge that holds it', () => {
    let { design } = addPlate(emptyDesign('watch'), { type: 'round', radius: 15 }, { x: 0, y: 0 });
    const made = addArbor(design, { x: 3, y: 2 });
    design = made.design;
    expect(staffsOf(design)[0]?.bearings).toHaveLength(1);
    design = addBridge(design, [made.id])?.design ?? design;
    expect(staffsOf(design)[0]?.bearings).toHaveLength(2);
  });
});

describe('moving', () => {
  it('takes along what an arbor drives, so the rest of the train stays in mesh', () => {
    const third = byName('Third arbor');
    const moved = movedBy(watch, [third], true);
    expect(moved.arbors.has(byName('Escape arbor'))).toBe(true);
    expect(moved.arbors.has(byName('Centre arbor'))).toBe(false);
  });

  it('swings an arbor around its driver without losing contact', () => {
    const next = setDirection(watch, byName('Third arbor'), 60);
    expect(faults(next)).toHaveLength(0);
    expect(new Train(next).contacts).toHaveLength(new Train(watch).contacts.length);
    const [centre, third] = [arborOf(next, byName('Centre arbor')), arborOf(next, byName('Third arbor'))];
    expect((Math.atan2(third.y - centre.y, third.x - centre.x) * 180) / Math.PI).toBeCloseTo(60, 1);
  });

  it('keeps bridges on the arbors they hold', () => {
    const next = setDirection(watch, byName('Fourth arbor'), 250);
    for (const s of staffsOf(next)) if (s.hold === 'pivots') expect(s.bearings, s.name).toHaveLength(2);
  });

  it('leaves locked arbors where they are', () => {
    const id = byName('Third arbor');
    expect(movedBy({ ...watch, locked: [id] }, [id], true).arbors.has(id)).toBe(false);
  });

  it('closes a gap', () => {
    const [fourth, wheel, pinion] = ['Fourth arbor', 'Third wheel', 'Fourth pinion'].map(byName);
    const apart = moveBy(watch, movedBy(watch, [fourth as string], true), 0.02, -0.03);
    expect(faults(apart)).not.toHaveLength(0);
    const gear = (id: string | undefined) => {
      const found = apart.parts.filter(isGear).find((g) => g.id === id);
      if (!found) throw new Error('no gear');
      return found;
    };
    expect(faults(closeGap(apart, gear(wheel), gear(pinion)))).toHaveLength(0);
  });
});

describe('changing', () => {
  it('moves arbors to the new distance when a gear gets more teeth', () => {
    const next = updatePart(watch, byName('Third wheel'), { teeth: 60 });
    expect(faults(next)).toHaveLength(0);
    expect(new Train(next).ratio(byName('Escape arbor'))).toBeCloseTo(
      (new Train(watch).ratio(byName('Escape arbor')) * 60) / 75,
      9,
    );
  });

  it('gives gears in mesh the same tooth size', () => {
    const next = updatePart(watch, byName('Third wheel'), { module: 0.12 });
    const pinion = next.parts.find((p) => p.id === byName('Fourth pinion'));
    expect(pinion?.kind === 'gear' && pinion.module).toBe(0.12);
    expect(faults(next)).toHaveLength(0);
  });

  it('turns and mirrors a whole movement without breaking it', () => {
    const all = [...watch.arbors, ...watch.plates].map((p) => p.id);
    for (const how of ['left', 'mirrorX', 'mirrorY'] as const) {
      const next = arrange(watch, all, how);
      expect(reviewOf(next, new Train(next)).filter((i) => i.level === 'error')).toEqual([]);
    }
  });

  it('groups, copies and removes', () => {
    const pair = ['Third arbor', 'Fourth arbor'].map(byName);
    const made = group(watch, pair);
    expect(made?.design.groups[0]?.members).toEqual(expect.arrayContaining(pair));
    const copy = duplicate(watch, pair)?.design ?? watch;
    expect(copy.arbors).toHaveLength(watch.arbors.length + 2);
    const less = remove(watch, [byName('Fourth arbor')]);
    expect(less.parts.some((p) => p.name === 'Fourth wheel')).toBe(false);
  });
});

it('opens designs that were saved before there were plates and heights', () => {
  const design = fromMachine({
    ...{ id: 'old', name: 'Old gearbox', planetaries: [] },
    shafts: [
      { id: 's1', x: 0, y: 0 },
      { id: 's2', x: 80, y: 0 },
    ],
    gears: [
      {
        ...{ id: 'g1', label: 'Pinion', shaftId: 's1', layer: 0 },
        ...{ teeth: 20, module: 2, width: 14, finish: 'steel' },
      },
      {
        ...{ id: 'g2', label: 'Wheel', shaftId: 's2', layer: 0 },
        ...{ teeth: 60, module: 2, width: 14, finish: 'bronze' },
      },
    ],
    motor: { shaftId: 's1', stallTorque: 1, noLoadRpm: 1500 },
    brake: { shaftId: 's2', torque: 1 },
  } as Parameters<typeof fromMachine>[0]);
  const train = new Train(design);
  expect(train.contacts[0]?.fault).toBeNull();
  expect(train.ratio('s2')).toBeCloseTo(-1 / 3, 9);
});

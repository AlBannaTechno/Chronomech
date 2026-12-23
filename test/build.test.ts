import { describe, expect, it } from 'vitest';
import {
  addGearAt,
  addStage,
  blank,
  endOf,
  keepTime,
  powerOf,
  refit,
  repair,
  setEnd,
  setHands,
  setPower,
  spotFor,
  tidy,
  timing,
  turnBalance,
} from '../src/engine/build';
import { checkMachine } from '../src/engine/checks';
import { Clockwork } from '../src/engine/clockwork';
import { Drivetrain } from '../src/engine/drivetrain';
import { addMeshingGear, canRemove, dragGroup, moveShafts, removePart, updateGear } from '../src/engine/edit';
import type { Machine } from '../src/engine/machine';
import { TEMPLATES } from '../src/engine/templates';

const errors = (m: Machine) =>
  checkMachine(new Drivetrain(m))
    .filter((i) => i.level === 'error')
    .map((i) => i.text);
const gain = (m: Machine) => new Clockwork(new Drivetrain(m)).read().gain;

describe('building from nothing', () => {
  it.each(['gearbox', 'watch', 'clock'] as const)('a new %s has no faults', (kind) => {
    expect(errors(blank(kind))).toEqual([]);
  });

  it.each([
    ['watch', 3],
    ['clock', 2],
  ] as const)('a %s keeps time after %i pairs of gears', (kind, pairs) => {
    let m = blank(kind);
    for (let i = 0; i < pairs; i++) {
      expect(timing(new Drivetrain(m))?.missing).toBe(pairs - i);
      m = addStage(m).machine;
      expect(errors(m)).toEqual([]);
    }
    const tuned = keepTime(m) as Machine;
    expect(Math.abs(gain(tuned))).toBeLessThan(1);
    expect(errors(tuned)).toEqual([]);
    // It also has to start and swing, not only to have the right ratio.
    const clock = new Clockwork(new Drivetrain(tuned));
    clock.step(60, { trim: 0, gravity: 9.81 } as Parameters<typeof clock.step>[1]);
    expect(clock.read().running).toBe(true);
  });

  it('gives up on tooth counts when there are too few gears', () => {
    expect(keepTime(blank('watch'))).toBeNull();
  });

  it('a gearbox slows down three times with every pair', () => {
    let m = blank('gearbox');
    for (const wanted of [3, 9, 27]) {
      m = addStage(m).machine;
      expect(new Drivetrain(m).reduction).toBeCloseTo(wanted);
      expect(errors(m)).toEqual([]);
    }
  });
});

describe('a part from the tray', () => {
  const start = blank('gearbox');
  const over = (x: number, y: number) => () => ({ x, y });

  it('meshes when held against a gear', () => {
    const spot = spotFor(start, 40, over(95, 0), 24);
    expect(spot).toMatchObject({ on: 'mesh', gearId: 'g1', x: 90, y: 0 });
    const made = addGearAt(start, 40, spot);
    const train = new Drivetrain(made.machine);
    expect(train.reduction).toBeCloseTo(2);
    expect(made.machine.brake.shaftId).toBe(made.machine.gears.find((g) => g.id === made.id)?.shaftId);
  });

  it('goes on the shaft when held over the middle of a gear', () => {
    const spot = spotFor(start, 40, over(2, 1), 24);
    expect(spot).toMatchObject({ on: 'shaft', shaftId: 's1' });
    expect(errors(addGearAt(start, 40, spot).machine)).toEqual([]);
  });

  it('stands by itself far from everything', () => {
    const spot = spotFor(start, 40, over(300, 0), 24);
    expect(spot.on).toBe('bench');
    const { machine } = addGearAt(start, 40, spot);
    expect(checkMachine(new Drivetrain(machine)).map((i) => i.text)).toContain('Nothing drives Gear 2.');
  });
});

it('fits a pair after gears that were placed by hand', () => {
  let m = blank('clock');
  const end = () => m.shafts.find((s) => s.id === m.brake.shaftId) as { x: number; y: number };
  const drop = (teeth: number, dx: number, dy: number) => {
    const { x, y } = end();
    m = addGearAt(
      m,
      teeth,
      spotFor(m, teeth, () => ({ x: x + dx, y: y + dy }), 24),
    ).machine;
  };
  drop(80, 1, 1);
  drop(20, 35, -35);
  m = addStage(m).machine;
  expect(errors(m)).toEqual([]);
});

describe('changing the kind of machine', () => {
  it.each(
    TEMPLATES.filter((t) => t.machine.planetaries.length === 0).map((t) => [t.machine.name, t.machine]),
  )('%s takes every power source and end', (_, machine) => {
    const m = machine as Machine;
    for (const power of ['motor', 'spring', 'weight'] as const) {
      const next = setPower(m, power);
      expect(powerOf(next)).toBe(power);
      expect(errors(tidy(next))).toEqual([]);
    }
    for (const end of ['load', 'balance', 'pendulum'] as const) {
      const next = setEnd(m, end);
      expect(endOf(next)).toBe(end);
      expect(errors(tidy(next))).toEqual([]);
    }
  });

  it('leaves the finished clocks as they were drawn', () => {
    for (const { machine } of TEMPLATES.filter((t) => t.machine.clock)) {
      const same = refit(machine);
      expect(same.shafts).toEqual(machine.shafts);
      expect(same.gears).toEqual(machine.gears);
      expect(same.clock?.escapement).toEqual(machine.clock?.escapement);
      expect(same.clock?.dial).toEqual(machine.clock?.dial);
      expect(same.clock?.hands).toEqual(machine.clock?.hands);
      expect(same.clock?.driveTorque).toBeCloseTo(machine.clock?.driveTorque ?? 0, 12);
    }
  });
});

it.each(TEMPLATES.filter((t) => t.machine.clock).map((t) => [t.machine.name, t.machine] as const))(
  '%s can be brought back to time after any change of teeth',
  (_, machine) => {
    const wheel = machine.gears.find((g) => g.label === 'Centre wheel');
    for (const teeth of [40, 60, 72, 90, 110]) {
      const m = keepTime(refit(updateGear(machine, wheel?.id ?? '', { teeth })));
      expect(m, `${teeth} teeth`).not.toBeNull();
      expect(errors(m as Machine)).toEqual([]);
      expect(Math.abs(gain(m as Machine))).toBeLessThan(1);
    }
  },
);

it('repairs a gear that was pulled out of mesh and one that is in the way', () => {
  let m = blank('gearbox');
  for (let i = 0; i < 2; i++) m = addStage(m).machine;
  const last = m.brake.shaftId;
  const apart = moveShafts(m, dragGroup(m, last), 5, 5);
  expect(errors(apart).length).toBeGreaterThan(0);
  expect(errors(repair(apart) as Machine)).toEqual([]);
  const bigger = updateGear(m, 'g2', { layer: 0 });
  expect(errors(repair(bigger) as Machine)).toEqual([]);
});

/** Small repeatable random numbers. */
function dice(seed: number) {
  let n = seed;
  return (sides: number) => {
    n = (n * 48271) % 2147483647;
    return n % sides;
  };
}

it('survives any order of building steps', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const roll = dice(seed * 7919);
    let m = blank((['gearbox', 'watch', 'clock'] as const)[roll(3)] ?? 'gearbox');
    for (let step = 0; step < 14; step++) {
      const own = m.gears.filter((g) => !g.motion);
      const gear = own[roll(Math.max(1, own.length))];
      const on = gear?.shaftId ?? m.motor.shaftId;
      const teeth = [20, 40, 80][roll(3)] as number;
      const done = [
        () => (gear ? addMeshingGear(m, gear.id, teeth).machine : m),
        () => addStage(m).machine,
        () => (gear && canRemove(m, gear.id) ? removePart(m, gear.id) : m),
        () =>
          setPower(m, (['motor', 'spring', 'weight'] as const)[roll(3)] ?? 'motor', roll(2) ? on : undefined),
        () =>
          setEnd(m, (['load', 'balance', 'pendulum'] as const)[roll(3)] ?? 'load', roll(2) ? on : undefined),
        () => (m.clock ? setHands(m, on) : m),
        () => moveShafts(m, dragGroup(m, on), roll(80) - 40, roll(80) - 40),
        () =>
          addGearAt(
            m,
            teeth,
            spotFor(m, teeth, () => ({ x: roll(300) - 150, y: roll(300) - 150 }), 24),
          ).machine,
        () => keepTime(m) ?? m,
        () => repair(m) ?? m,
        () => turnBalance(m, roll(360)),
      ][roll(11)] as () => Machine;
      m = refit(done());
      const train = new Drivetrain(m);
      checkMachine(train);
      const ids = [...m.shafts, ...m.gears, ...m.planetaries].map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(m.shafts.every((s) => Number.isFinite(s.x) && Number.isFinite(s.y))).toBe(true);
      expect(m.gears.every((g) => m.shafts.some((s) => s.id === g.shaftId))).toBe(true);
      if (m.clock) {
        expect(m.shafts.some((s) => s.id === m.clock?.hands.minute)).toBe(true);
        expect(Number.isFinite(m.clock.dial.outer) && m.clock.dial.outer > 0).toBe(true);
        const reading = new Clockwork(train).read();
        expect(Number.isNaN(reading.gain)).toBe(false);
      }
    }
  }
}, 60000);

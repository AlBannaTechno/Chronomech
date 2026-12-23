import { describe, expect, it } from 'vitest';
import { checkMachine } from '../src/engine/checks';
import { pocket, wall, wrist } from '../src/engine/clocks';
import { Clockwork, EARTH_GRAVITY } from '../src/engine/clockwork';
import { Drivetrain } from '../src/engine/drivetrain';
import { updateGear } from '../src/engine/edit';
import {
  type EscapementSpec,
  escapeWheelOutline,
  palletDistance,
  palletShapes,
  wheelAdvance,
  wheelAngle,
} from '../src/engine/escapement';
import type { Vec2 } from '../src/engine/gear';
import type { Machine } from '../src/engine/machine';

const NORMAL = { trim: 0, gravity: EARTH_GRAVITY };
const clocks = [pocket, wrist, wall].map((m) => [m.name, m] as const);
const works = (m: Machine) => new Clockwork(new Drivetrain(m));
const escapementOf = (m: Machine) => m.clock?.escapement as EscapementSpec;

describe.each(clocks)('%s', (_, machine) => {
  it('has no faults', () => {
    expect(checkMachine(new Drivetrain(machine)).filter((i) => i.level === 'error')).toEqual([]);
  });

  it('keeps time to within a few seconds a day', () => {
    const clock = works(machine);
    clock.setTime(3 * 3600);
    for (let i = 0; i < 3600 * 4; i++) clock.step(0.25, NORMAL);
    expect(Math.abs(clock.read().gain)).toBeLessThan(5);
    expect(clock.shown).toBeCloseTo(4 * 3600, -1);
  });

  it('turns every hand clockwise, at its own speed', () => {
    const clock = works(machine);
    clock.setTime(0);
    clock.step(3600, NORMAL);
    const turns = (which: 'hour' | 'minute' | 'second') => -clock.hand(which) / (2 * Math.PI);
    expect(turns('minute')).toBeCloseTo(1, 2);
    expect(turns('hour')).toBeCloseTo(1 / 12, 3);
    if (machine.clock?.hands.second) expect(turns('second')).toBeCloseTo(60, 0);
  });

  it('moves on in small steps, never backwards', () => {
    const clock = works(machine);
    let last = clock.released;
    for (let i = 0; i < 4000; i++) {
      clock.step(0.001, NORMAL);
      expect(clock.released).toBeGreaterThanOrEqual(last - 1e-9);
      expect(clock.released - last).toBeLessThan(0.5);
      last = clock.released;
    }
  });

  it('runs down, stops, and starts again when wound', () => {
    const clock = works(machine);
    for (let i = 0; i < 24 * 4 * 60; i++) clock.step(60, NORMAL);
    const stopped = clock.released;
    expect(clock.read()).toMatchObject({ running: false, reserve: 0 });
    clock.step(60, NORMAL);
    expect(clock.released).toBe(stopped);
    clock.wind(1);
    for (let i = 0; i < 2000; i++) clock.step(0.02, NORMAL);
    expect(clock.read().running).toBe(true);
    expect(clock.released).toBeGreaterThan(stopped + 20);
  });

  it('never lets a tooth cut into a pallet', () => {
    const e = escapementOf(machine);
    for (const turning of [1, -1] as const) expect(deepestCut(e, turning)).toBeLessThan(0.012 * e.radius);
  });
});

it('lets a pendulum clock lose time on the Moon, but not a watch', () => {
  const moon = { trim: 0, gravity: 1.62 };
  const [onWall, onWrist] = [works(wall), works(wrist)];
  onWall.step(1, moon);
  onWrist.step(1, moon);
  expect(onWall.read().beatsPerHour / 7200).toBeCloseTo(Math.sqrt(1.62 / 9.81), 2);
  expect(onWrist.read().beatsPerHour).toBeCloseTo(28800, 6);
});

it('shows a wrong tooth count as lost time', () => {
  const clock = works(updateGear(pocket, 'g5', { teeth: 70 }));
  expect(clock.read().gain).toBeCloseTo((75 / 70 - 1) * 86400, 0);
});

/** Walks through two beats and measures how far any corner of a tooth gets inside a pallet. */
function deepestCut(e: EscapementSpec, turning: 1 | -1): number {
  const wheel = escapeWheelOutline(e, turning);
  const { entry, exit } = palletShapes(e, turning);
  const d = palletDistance(e);
  let deepest = 0;
  for (let i = 0; i <= 400; i++) {
    const beat = Math.floor(i / 200) % 2;
    const s = (i % 200) / 200;
    const angle = wheelAngle(e, beat + wheelAdvance(s), turning);
    const swing = ((beat === 0 ? 1 : -1) * e.palletSwing * (1 - 2 * s)) / 2;
    for (const p of wheel) {
      const x = p[0] * Math.cos(angle) - p[1] * Math.sin(angle) - d * Math.cos(e.axis);
      const y = p[0] * Math.sin(angle) + p[1] * Math.cos(angle) - d * Math.sin(e.axis);
      const q: Vec2 = [
        x * Math.cos(-swing) - y * Math.sin(-swing),
        x * Math.sin(-swing) + y * Math.cos(-swing),
      ];
      for (const pallet of [entry, exit])
        if (inside(q, pallet)) deepest = Math.max(deepest, depth(q, pallet));
    }
  }
  return deepest;
}

function inside([x, y]: Vec2, poly: Vec2[]): boolean {
  let hit = false;
  poly.forEach(([ax, ay], i) => {
    const [bx, by] = poly[(i + 1) % poly.length] as Vec2;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  });
  return hit;
}

const depth = ([x, y]: Vec2, poly: Vec2[]) =>
  Math.min(
    ...poly.map(([ax, ay], i) => {
      const [bx, by] = poly[(i + 1) % poly.length] as Vec2;
      const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
      return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
    }),
  );

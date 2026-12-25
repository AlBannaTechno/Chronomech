import { describe, expect, it } from 'vitest';
import { updateArbor } from '../src/engine/compose';
import { find, type HandPart } from '../src/engine/design';
import { staffsOf } from '../src/engine/frame';
import { gainOf } from '../src/engine/regulator';
import { Train } from '../src/engine/train';
import { example, Hand, same } from './hand';

const small = { width: 0.8, material: 'steel' } as const;
const thick = { width: 9, material: 'steel' } as const;

/** A watch up to its hands, with clicks on an empty drawing. */
function watch(way: [number, number, number], pace: { wheel: number; module: number }) {
  const h = new Hand('watch', 25, 0.1);
  h.round(15);
  const pinion = h.gear({ teeth: 10, module: 0.16, ...small }, 0, 0);
  const barrel = h.beside(pinion, 125, { teeth: 80 });
  const spring = h.tool('spring', ...h.at(barrel));
  h.selected = undefined;
  const wheel = h.gear({ teeth: 80, module: 0.11 }, 0, 0);
  const third = h.beside(wheel, way[0], { teeth: 10, ...small });
  const thirdWheel = h.gear({ teeth: 75, module: 0.1 }, ...h.at(third));
  const fourth = h.beside(thirdWheel, way[1], { teeth: 10, ...small });
  const fourthWheel = h.gear({ teeth: pace.wheel, module: pace.module }, ...h.at(fourth));
  const last = h.beside(fourthWheel, way[2], { teeth: 8, ...small });
  h.design = updateArbor(h.design, h.part(last).arborId, { diameter: 0.3 });
  const escapement = h.tool('escapement', ...h.at(last));
  h.bridge(h.at(barrel));
  h.bridge([0, 0], h.at(third), h.at(fourth));
  h.bridge(h.at(last));
  for (const name of ['Lever', 'Balance']) {
    const staff = staffsOf(h.design).find((s) => s.name === name);
    if (staff) h.bridge([staff.x, staff.y]);
  }
  h.selected = undefined;
  h.tool('hands', 0, 0);
  h.selected = undefined;
  return { h, barrel, spring, fourth, escapement };
}

/** Two plates with the wheels of a clock between them, up to the arbor of the escapement. */
function clock(
  radius: number,
  great: number,
  way: [number, number],
  third: { teeth: number; module: number },
  spring = false,
) {
  const h = new Hand('clock', 4, 1);
  h.round(radius);
  const pinion = h.gear({ teeth: 8, module: 1, ...thick }, 0, 0);
  const first = h.beside(pinion, great, { teeth: 96 });
  // Its place decides how high the wheels over it stand.
  if (spring) h.tool('spring', ...h.at(first));
  h.selected = undefined;
  const wheel = h.gear({ teeth: 96, module: 0.8 }, 0, 0);
  const next = h.beside(wheel, way[0], { teeth: 8, ...thick });
  const thirdWheel = h.gear(third, ...h.at(next));
  const last = h.beside(thirdWheel, way[1], { teeth: 8, ...thick });
  return { h, first, last };
}

describe('by hand', () => {
  it('the chronograph watch', () => {
    const { h, barrel, fourth } = watch([32, 328, 250], { wheel: 80, module: 0.09 });
    h.tool('seconds', ...h.at(fourth));
    h.selected = undefined;
    h.tool('crown', ...h.at(barrel));
    h.selected = undefined;
    h.tool('chronograph', ...h.at(fourth));
    same(h, 'chronograph');
  });

  it('the perpetual calendar watch', () => {
    const { h, barrel, spring, escapement } = watch([302, 231, 170], { wheel: 96, module: 0.08 });
    h.type(escapement, { hz: 3 });
    h.type(spring, { torque: 0.007 });
    const calendar = h.tool('perpetual', 0, 0);
    h.set(calendar, 'Set to year', 2028);
    h.set(calendar, 'Set to month', 2);
    h.set(calendar, 'Set to day', 28);
    h.tool('crown', ...h.at(barrel));
    h.selected = undefined;
    h.tool('rotor', 0, 0);
    same(h, 'calendar');
  });

  it('the chiming wall clock', () => {
    const { h, first, last } = clock(90, 200, [60, 155], { teeth: 80, module: 0.7 });
    h.tool('escapement', ...h.at(last));
    h.tool('weight', ...h.at(first));
    h.round(90);
    h.selected = undefined;
    h.tool('hands', 0, 0);
    h.selected = undefined;
    h.set(h.tool('strike', 0, 0), 'Quarters', 'melody');
    same(h, 'chimes');
  });

  it('the alarm clock', () => {
    const { h, last } = clock(102, 215, [50, 165], { teeth: 120, module: 0.6 }, true);
    h.type(h.tool('escapement', ...h.at(last)), { pendulum: 110.2, bob: 18 });
    h.round(102);
    h.selected = undefined;
    h.tool('hands', 0, 0);
    h.selected = undefined;
    const alarm = h.tool('alarm', 0, 0);
    h.set(alarm, 'Goes off at, hour', 10);
    h.set(alarm, 'Goes off at, minute', 30);
    same(h, 'alarm');
  });
});

describe.each(['chronograph', 'calendar', 'chimes', 'alarm'])('%s', (id) => {
  it('keeps time', () => {
    const design = example(id);
    const hands = design.parts.filter((p): p is HandPart => p.kind === 'hand');
    expect(find(design, 'escapement')).toBeDefined();
    expect(hands.length).toBeGreaterThan(1);
    for (const h of hands) expect(Math.abs(gainOf(design, new Train(design), h) as number)).toBeLessThan(15);
  });
});

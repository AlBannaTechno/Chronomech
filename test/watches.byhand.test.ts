import { describe, expect, it } from 'vitest';
import { updateArbor } from '../src/engine/compose';
import { find, type HandPart } from '../src/engine/design';
import { staffsOf } from '../src/engine/frame';
import { specOf } from '../src/engine/parts';
import { AT_START, SET_AT } from '../src/engine/parts/types';
import { gainOf, periodOf, Regulator, storesOf, storeTurns } from '../src/engine/regulator';
import { Train } from '../src/engine/train';
import { example, Hand, same } from './hand';

const steel = { width: 0.8, material: 'steel' } as const;

/** Plate, barrel and wheels up to the arbor that turns once a minute. */
function going(barrelAt: number, way: [number, number], module = 0.1) {
  const h = new Hand('watch', 25, 0.1);
  h.round(15);
  const pinion = h.gear({ teeth: 10, module: 0.16, ...steel }, 0, 0);
  const barrel = h.beside(pinion, barrelAt, { teeth: 80 });
  const spring = h.tool('spring', ...h.at(barrel));
  h.selected = undefined;
  const wheel = h.gear({ teeth: 80, module: 0.11 }, 0, 0);
  const third = h.beside(wheel, way[0], { teeth: 10, ...steel });
  const thirdWheel = h.gear({ teeth: 75, module }, ...h.at(third));
  const fourth = h.beside(thirdWheel, way[1], { teeth: 10, ...steel });
  return { h, barrel, spring, third, fourth };
}

function movement(
  way: [number, number, number],
  pace: { wheel: number; module: number; hz?: number; torque?: number },
) {
  const made = going(125, [way[0], way[1]]);
  const { h, barrel, spring, third, fourth } = made;
  const wheel = h.gear({ teeth: pace.wheel, module: pace.module }, ...h.at(fourth));
  const last = h.beside(wheel, way[2], { teeth: 8, ...steel });
  h.design = updateArbor(h.design, h.part(last).arborId, { diameter: 0.3 });
  const escapement = h.tool('escapement', ...h.at(last));
  if (pace.hz) h.type(escapement, { hz: pace.hz });
  if (pace.torque) h.type(spring, { torque: pace.torque });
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
  h.tool('seconds', ...h.at(fourth));
  h.selected = undefined;
  return made;
}

describe('by hand', () => {
  it('the automatic watch', () => {
    const { h, barrel } = movement([302, 231, 170], { wheel: 96, module: 0.08, hz: 3, torque: 0.007 });
    h.type(h.tool('date', 0, 0), { day: 25 });
    h.tool('crown', ...h.at(barrel));
    h.selected = undefined;
    h.tool('rotor', 0, 0);
    same(h, 'automatic');
  });

  it('the moon phase watch', () => {
    const { h, barrel } = movement([32, 328, 250], { wheel: 80, module: 0.09 });
    h.tool('moon', 0, 0);
    h.selected = undefined;
    h.tool('reserve', 0, 8);
    h.tool('crown', ...h.at(barrel));
    same(h, 'moon');
  });

  it('the tourbillon', () => {
    const { h, barrel, third, fourth } = going(90, [299, 242], 0.12);
    h.tool('tourbillon', ...h.at(fourth));
    h.bridge(h.at(barrel));
    h.bridge([0, 0], h.at(third));
    h.selected = undefined;
    h.tool('hands', 0, 0);
    h.tool('crown', ...h.at(barrel));
    same(h, 'tourbillon');
  });

  it('the table clock', () => {
    const h = new Hand('clock', 4, 1);
    const thick = { width: 9, material: 'steel' } as const;
    h.round(102);
    const pinion = h.gear({ teeth: 8, module: 1, ...thick }, 0, 0);
    const great = h.beside(pinion, 215, { teeth: 96 });
    h.tool('spring', ...h.at(great));
    h.selected = undefined;
    const wheel = h.gear({ teeth: 96, module: 0.8 }, 0, 0);
    const third = h.beside(wheel, 50, { teeth: 8, ...thick });
    const thirdWheel = h.gear({ teeth: 120, module: 0.6 }, ...h.at(third));
    const last = h.beside(thirdWheel, 165, { teeth: 8, ...thick });
    h.type(h.tool('escapement', ...h.at(last)), { pendulum: 110.2, bob: 18 });
    h.round(102);
    h.selected = undefined;
    h.tool('hands', 0, 0);
    h.selected = undefined;
    h.tool('moon', 0, 0);
    h.selected = undefined;
    h.type(h.tool('date', 0, 0), { day: 25 });
    same(h, 'table');
  });
});

const running = (id: string) => {
  const design = example(id);
  const train = new Train(design);
  const escapement = find(design, 'escapement');
  if (!escapement) throw new Error('No escapement');
  const stores = storesOf(train, escapement.arborId);
  return { design, train, escapement, stores, regulator: new Regulator(train, escapement, stores) };
};

describe.each(['automatic', 'moon', 'tourbillon', 'table'])('%s', (id) => {
  const { design, train, regulator } = running(id);
  it('keeps time', () => {
    const hands = design.parts.filter((p): p is HandPart => p.kind === 'hand');
    expect(hands.length).toBeGreaterThan(1);
    for (const h of hands) expect(Math.abs(gainOf(design, train, h) as number)).toBeLessThan(15);
  });
  it('runs for more than a day', () => {
    for (let t = 0; t < 30; t += 1 / 60) regulator.step(1 / 60);
    expect(regulator.read().running).toBe(true);
    expect(regulator.read().remaining).toBeGreaterThan(30 * 3600);
  });
});

it('carries the cage of the tourbillon round in a minute, at 28,800 beats', () => {
  const { design, train, escapement, regulator } = running('tourbillon');
  expect(periodOf(design, train, escapement.arborId)).toBeCloseTo(60, 6);
  let turned = 0;
  for (let t = 0; t < 60; t += 1 / 100) turned += regulator.step(1 / 100);
  expect((turned / (2 * Math.PI)) * Math.abs(train.ratio(escapement.arborId))).toBeCloseTo(1, 2);
  expect(regulator.read().beatsPerHour).toBeCloseTo(28800, 3);
});

it('winds by the crown as far as the spring goes', () => {
  const { stores, regulator } = running('moon');
  const [spring] = stores;
  if (!spring) throw new Error('No spring');
  for (let i = 0; i < 600; i++) regulator.step(60);
  const left = regulator.woundOf(spring.id) as number;
  expect(left).toBeLessThan(storeTurns(spring) - 1);
  expect(regulator.windBy(spring.id, 1)).toBe(1);
  expect(regulator.woundOf(spring.id)).toBeCloseTo(left + 1, 6);
  regulator.windBy(spring.id, 100);
  expect(regulator.woundOf(spring.id)).toBeCloseTo(storeTurns(spring), 6);
});

describe('once a day', () => {
  /** Turns of something in a part, some days after the start. */
  const after = (id: string, kind: 'date' | 'moon', name: string, days: number) => {
    const part = find(example(id), kind);
    if (!part) throw new Error(`No ${kind}`);
    const at = (d: number) => specOf(part).motions?.(part, { ...AT_START, days: d })[name] as number;
    return Math.abs(at(AT_START.days + days) - at(AT_START.days)) / (2 * Math.PI);
  };
  const start = SET_AT / 86400;

  it('the date goes on one of 31, around midnight', () => {
    expect(after('automatic', 'date', 'ring', 1)).toBeCloseTo(1 / 31, 6);
    expect(after('automatic', 'date', 'ring', 0.9 - start)).toBeCloseTo(0, 6);
    expect(after('automatic', 'date', 'ring', 1.1 - start)).toBeCloseTo(1 / 31, 6);
  });
  it('the moon goes round in two months of 29.53 days', () => {
    const month = after('moon', 'moon', 'disc', 5000);
    expect(5000 / month / 2).toBeCloseTo(29.53, 1);
  });
});

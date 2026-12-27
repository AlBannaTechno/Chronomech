import { describe, expect, it } from 'vitest';
import { setDirection, updateArbor } from '../src/engine/compose';
import { find, type HandPart } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { staffsOf } from '../src/engine/frame';
import { gainOf, Regulator, storesOf } from '../src/engine/regulator';
import { Train } from '../src/engine/train';
import { FIVE } from '../src/first/engine/five';
import { example, Hand, same } from './hand';

const steel = { width: 0.8, material: 'steel' } as const;
const thick = { width: 9, material: 'steel' } as const;

/** A bridge over one end of the lever or of the balance. */
const bridgeOver = (h: Hand, ...names: string[]) => {
  for (const name of names) {
    const staff = staffsOf(h.design).find((s) => s.name === name);
    if (staff) h.bridge([staff.x, staff.y]);
  }
};

describe('by hand', () => {
  it('the vintage pocket watch', () => {
    const h = new Hand('watch', 25, 0.1);
    h.round(19);
    const pinion = h.gear({ teeth: 10, module: 0.2, ...steel }, 0, 0);
    const barrel = h.beside(pinion, 122, { teeth: 80 });
    h.tool('spring', ...h.at(barrel));
    h.selected = undefined;
    const wheel = h.gear({ teeth: 80, module: 0.17 }, 0, 0);
    const third = h.beside(wheel, 228.5, { teeth: 10, ...steel });
    const thirdWheel = h.gear({ teeth: 75, module: 0.15 }, ...h.at(third));
    const fourth = h.beside(thirdWheel, 322.6, { teeth: 10, ...steel });
    const fourthWheel = h.gear({ teeth: 80, module: 0.135 }, ...h.at(fourth));
    const last = h.beside(fourthWheel, 14, { teeth: 8, ...steel });
    const escapement = h.tool('escapement', ...h.at(last));
    h.set(escapement, 'Escape wheel radius', 3.1);
    h.set(escapement, 'Direction to the lever', 62);
    h.set(escapement, 'Direction to the balance', 62);
    h.set(escapement, 'Balance radius', 4.8);
    h.set(escapement, 'Balance height', 4.4);
    h.bridge(h.at(barrel));
    h.bridge([0, 0], h.at(third), h.at(fourth));
    h.bridge(h.at(last));
    bridgeOver(h, 'Lever', 'Balance');
    h.selected = undefined;
    h.tool('hands', 0, 0);
    h.selected = undefined;
    h.tool('seconds', ...h.at(fourth));
    same(h, 'first-pocket');
  });

  it('the automatic wristwatch', () => {
    const h = new Hand('watch', 25, 0.1);
    h.round(19);
    const inner = h.arbor(0, 0);
    const hollow = h.arbor(0, 0);
    // "Held by" and "Diameter" in the panel of the arbor.
    h.design = updateArbor(h.design, hollow, { hold: 'sleeve', on: inner });
    h.design = updateArbor(h.design, hollow, { diameter: 0.7 });
    const pinion = h.gearOn(hollow, { teeth: 10, module: 0.2, ...steel });
    const barrel = h.beside(pinion, 100, { teeth: 80 });
    const spring = h.tool('spring', ...h.at(barrel));
    const wheel = h.gearOn(hollow, { teeth: 80, module: 0.17 });
    const third = h.beside(wheel, 205, { teeth: 10, ...steel });
    const thirdWheel = h.gear({ teeth: 75, module: 0.18 }, ...h.at(third));
    h.type(thirdWheel, { at: 4.7 });
    h.gearOn(inner, { teeth: 10, module: 0.18, ...steel });
    const fourthWheel = h.gearOn(inner, { teeth: 96, module: 0.145 });
    // The centre wheel below is almost as large, so the tooth size is set, and the direction typed after it.
    const last = h.gear({ teeth: 8, module: 0.145, match: false, ...steel }, 5.6, -5.04);
    h.design = setDirection(h.design, h.part(last).arborId, 318);
    expect(new Train(h.design).contacts.some((c) => [c.a.id, c.b.id].includes(fourthWheel))).toBe(true);
    const escapement = h.tool('escapement', ...h.at(last));
    h.set(escapement, 'Escape wheel teeth', 20);
    h.set(escapement, 'Escape wheel radius', 2.9);
    h.set(escapement, 'Direction to the lever', 30);
    h.set(escapement, 'Direction to the balance', 80);
    h.set(escapement, 'Beats per hour', 28800);
    h.set(escapement, 'Balance radius', 4);
    h.set(spring, 'Torque when wound', 9);
    h.bridge(h.at(barrel));
    h.bridge([0, 0], h.at(third));
    h.bridge(h.at(last));
    bridgeOver(h, 'Lever', 'Balance');
    h.on('hands', hollow);
    h.on('seconds', inner);
    h.on('rotor', inner);
    same(h, 'first-wrist');
  });

  it('the pendulum wall clock', () => {
    const h = new Hand('clock', 4, 1);
    h.round(110);
    const pinion = h.gear({ teeth: 8, module: 1, ...thick }, 0, 0);
    const great = h.beside(pinion, 196, { teeth: 96 });
    h.selected = undefined;
    const wheel = h.gear({ teeth: 96, module: 0.8 }, 0, 0);
    const third = h.beside(wheel, 60.4, { teeth: 8, ...thick });
    const thirdWheel = h.gear({ teeth: 80, module: 0.7 }, ...h.at(third));
    const last = h.beside(thirdWheel, 131.9, { teeth: 8, ...thick });
    h.set(h.tool('escapement', ...h.at(last)), 'Pendulum length', 248.4);
    h.set(h.tool('weight', ...h.at(great)), 'Mass', 0.7);
    h.round(110);
    h.selected = undefined;
    h.tool('hands', 0, 0);
    same(h, 'first-wall');
  });

  it('the reduction gearbox', () => {
    const h = new Hand('machine', 2, 5);
    h.rect(610, 300, 145, -10);
    const one = h.gear({ teeth: 34, module: 1, width: 14, material: 'steel' }, 0, 0);
    const two = h.beside(one, 330, { teeth: 136, width: 12, material: 'titanium' });
    const three = h.gear({ teeth: 30, module: 1.5, width: 18, material: 'steel' }, ...h.at(two));
    const four = h.beside(three, 35, { teeth: 120, width: 16, material: 'brass' });
    h.gear({ teeth: 40, module: 1.5, width: 20, material: 'steel' }, ...h.at(four));
    // Where its middle goes, as a click at the rim of the pinion is over the second wheel.
    const six = h.gear({ teeth: 150, module: 1.5, width: 18, material: 'bronze' }, 299.7, -26.7);
    h.rect(610, 300, 145, -10);
    h.selected = undefined;
    const motor = h.tool('motor', 0, 0);
    h.set(motor, 'Torque when held still', 1.2);
    h.set(motor, 'Speed without load', 6000);
    h.selected = undefined;
    h.set(h.tool('brake', ...h.at(six)), 'Torque it needs', 18);
    same(h, 'first-reduction');
  });

  it('the planetary gearhead', () => {
    const h = new Hand('machine', 3, 5);
    h.round(80);
    const input = h.arbor(0, 0);
    const stage = (arbor: string) => {
      const id = h.on('planetary', arbor);
      h.set(id, 'Sun teeth', 20);
      h.set(id, 'Planet teeth', 25);
      h.set(id, 'Module', 1.5);
      h.set(id, 'Width', 16);
      return h.arborOf(id, 'outId');
    };
    const output = stage(stage(input));
    h.round(80);
    const motor = h.on('motor', input);
    h.set(motor, 'Torque when held still', 1.2);
    h.set(motor, 'Speed without load', 6000);
    h.set(h.on('brake', output), 'Torque it needs', 5.9);
    same(h, 'first-planetary');
  });
});

const names = FIVE.map((f) => f.id);
it('are the same machines as in the 3D view', () => {
  for (const { id, machine } of FIVE) {
    expect(example(`first-${id}`).name).toBe(machine.name);
    expect(EXAMPLES.find((e) => e.first?.id === id)?.first?.name).toBe(machine.name);
  }
  expect(names).toHaveLength(5);
});

describe.each(['pocket', 'wrist', 'wall'])('the %s clock', (id) => {
  it('keeps time and runs for more than a day', () => {
    const design = example(`first-${id}`);
    const train = new Train(design);
    const escapement = find(design, 'escapement');
    if (!escapement) throw new Error('No escapement');
    for (const h of design.parts.filter((p): p is HandPart => p.kind === 'hand'))
      expect(Math.abs(gainOf(design, train, h) as number)).toBeLessThan(15);
    const regulator = new Regulator(train, escapement, storesOf(train, escapement.arborId));
    for (let t = 0; t < 30; t += 1 / 60) regulator.step(1 / 60);
    expect(regulator.read().running).toBe(true);
    expect(regulator.read().remaining).toBeGreaterThan(24 * 3600);
  });
});

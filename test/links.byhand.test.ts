import { describe, expect, it } from 'vitest';
import type { Design, Part } from '../src/engine/design';
import { specOf } from '../src/engine/parts';
import { Train } from '../src/engine/train';
import { example, Hand, issues, same } from './hand';

const ratioOf = (design: Design, name: string) => {
  const part = design.parts.find((p) => p.name === name) as Part;
  return 1 / new Train(design).ratio(part.arborId);
};

describe('the car gearbox by hand', () => {
  it('from three shafts that are laid flat', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(420, 230, 0, -35);
    const input = h.lie(h.arbor(0, 0), 0, 80);
    const lay = h.lie(h.arbor(0, -75), 0, 80);
    const output = h.lie(h.arbor(0, 0), 0, 80);
    const gear = (arbor: string, teeth: number, at: number, material: 'steel' | 'bronze') =>
      h.type(h.gearOn(arbor, { teeth, module: 2.5, width: 14, material }), { at });
    for (const [at, on, teeth, mate] of [
      [-93, input, 37, 23],
      [-57, output, 33, 27],
      [-39, output, 26, 34],
      [-3, output, 19, 41],
      [15, output, 18, 37],
      [51, output, 40, 20],
    ] as const) {
      gear(lay, teeth, at, 'steel');
      gear(on, mate, at, 'bronze');
    }
    const idler = h.arbor(15, -55);
    h.move(idler, 15, -55.51);
    gear(h.lie(idler, 0, 120.56), 18, 0, 'steel');
    h.on('shifter', output);
    h.type(h.on('shifter', output), { position: 1 });
    h.on('shifter', output);
    h.type(h.on('motor', input), { at: -150, torque: 4 });
    h.type(h.on('brake', output), { torque: 2 });
    same(h, 'car');
  });

  it('has five speeds and reverse, one click each', () => {
    let design = example('car');
    const speeds: number[] = [];
    const click = (name: string) => {
      const shifter = design.parts.find((p) => p.name === name) as Part;
      design = specOf(shifter).press?.(shifter, design) as Design;
      expect(issues(design)).toEqual([]);
      speeds.push(ratioOf(design, 'Wheels'));
    };
    expect(ratioOf(design, 'Wheels')).toBeCloseTo((37 / 23) * (41 / 19), 9);
    // Another shifter takes the first one out by itself.
    for (const name of ['Shifter 3 and 4', 'Shifter 5 and reverse', 'Shifter 1 and 2']) {
      click(name);
      const taken = design.parts.filter((p) => p.kind === 'shifter' && p.position !== 0);
      expect(taken.map((p) => p.name)).toEqual([name]);
    }
    const shift = (name: string, position: -1 | 1) => {
      const parts = design.parts.map((p) =>
        p.kind === 'shifter' ? { ...p, position: p.name === name ? position : (0 as const) } : p,
      );
      return ratioOf({ ...design, parts }, 'Wheels');
    };
    const pair = (lay: number, out: number) => (37 / 23) * (out / lay);
    expect(shift('Shifter 1 and 2', -1)).toBeCloseTo(pair(26, 34), 9);
    expect(shift('Shifter 3 and 4', 1)).toBeCloseTo(pair(33, 27), 9);
    expect(shift('Shifter 3 and 4', -1)).toBeCloseTo(1, 9);
    expect(shift('Shifter 5 and reverse', 1)).toBeCloseTo(pair(40, 20), 9);
    expect(shift('Shifter 5 and reverse', -1)).toBeCloseTo(-pair(18, 37), 9);
  });
});

it('the car axle by hand', () => {
  const h = new Hand('machine', 3, 5);
  h.rect(420, 440, -80, 30);
  const drive = h.lie(h.arbor(-200, 0), 0, 100);
  const bevel = { type: 'bevel', module: 3, width: 18, material: 'steel' } as const;
  h.type(h.gearOn(drive, { ...bevel, teeth: 11 }), { at: 138.5 });
  const crown = h.gear({ ...bevel, teeth: 41 }, 0, 20);
  const box = h.on('differential', h.part(crown).arborId);
  for (const [key, at] of [
    ['leftId', -140],
    ['rightId', 200],
  ] as const) {
    const shaft = h.arborOf(box, key);
    h.type(h.on('flywheel', shaft), { at, radius: 80, width: 30 });
    h.type(h.on('brake', shaft), { at: at + Math.sign(at) * 30, torque: 2 });
  }
  h.type(h.on('motor', drive), { at: -40, torque: 2 });
  same(h, 'axle');
});

describe('the pillar drill by hand', () => {
  it('from the plate up', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(380, 180);
    const belt = h.link('belt', [-100, 0], [100, 0]);
    h.type(belt, { radius: 24, outRadius: 60 });
    h.set(belt, 'Steps, to change speed', 4);
    h.rect(380, 180);
    h.type(h.tool('motor', -100, 0), { torque: 1.5, rpm: 1450 });
    h.type(h.tool('brake', 100, 0), { torque: 1 });
    same(h, 'drill');
  });
  it('from the motor on, with the plates last', () => {
    const h = new Hand('machine', 3, 5);
    h.type(h.tool('motor', -100, 0), { torque: 1.5, rpm: 1450 });
    const belt = h.link('belt', [-100, 0], [100, 0]);
    h.type(belt, { radius: 24, outRadius: 60 });
    h.set(belt, 'Steps, to change speed', 4);
    h.type(h.tool('brake', 100, 0), { torque: 1 });
    h.unplate();
    h.rect(380, 180);
    h.rect(380, 180);
    same(h, 'drill');
  });
});

it('the bicycle by hand', () => {
  const h = new Hand('machine', 3, 5);
  h.rect(450, 170, 65, 30);
  const crank = h.lie(h.arbor(-60, 0), 90, 150);
  const hub = h.lie(h.arbor(170, 0), 90, 150);
  h.type(h.link('chain', [-60, 0], [170, 0]), { teeth: 42, outTeeth: 16 });
  h.type(h.on('crank', crank), { rpm: 60, torque: 20 });
  const axle = h.arborOf(h.on('freewheel', hub), 'outId');
  h.type(h.on('flywheel', axle), { radius: 120, width: 16 });
  h.type(h.on('brake', axle), { torque: 1 });
  same(h, 'bicycle');
});

describe('the packing machine by hand', () => {
  const gear = (h: Hand) => h.gear({ teeth: 40, module: 2, width: 14 }, 0, 0);
  const worm = (h: Hand, wheel: string) => h.beside(wheel, 90, { type: 'worm', teeth: 1, material: 'steel' });
  it('from the worm wheel up', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(430, 280, 40, -10);
    const drive = worm(h, gear(h));
    h.type(h.link('geneva', [0, 0], [120, 0]), { slots: 6 });
    h.type(h.tool('slider', 0, 0), { angle: 270 });
    h.type(h.tool('cam', 0, 0), { angle: 180 });
    h.bridge([0, 0], [120, 0]);
    h.type(h.tool('motor', ...h.at(drive)), { rpm: 1450 });
    h.type(h.tool('flywheel', 120, 0), { radius: 70, width: 8 });
    same(h, 'packing');
  });
  it('with the motor first', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(430, 280, 40, -10);
    const drive = worm(h, gear(h));
    h.type(h.tool('motor', ...h.at(drive)), { rpm: 1450 });
    h.type(h.link('geneva', [0, 0], [120, 0]), { slots: 6 });
    h.type(h.tool('slider', 0, 0), { angle: 270 });
    h.type(h.tool('cam', 0, 0), { angle: 180 });
    h.bridge([0, 0], [120, 0]);
    h.type(h.tool('flywheel', 120, 0), { radius: 70, width: 8 });
    same(h, 'packing', false);
  });
});

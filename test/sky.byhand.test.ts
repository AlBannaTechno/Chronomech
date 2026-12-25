import { describe, it } from 'vitest';
import { updateArbor, updatePlate } from '../src/engine/compose';
import { adviceFor } from '../src/engine/join';
import { Train } from '../src/engine/train';
import { Hand, same } from './hand';

/** The button under whatever stands in the way. */
const fix = (h: Hand) => {
  const made = adviceFor(h.design, new Train(h.design))?.fix?.make();
  if (!made) throw new Error('No button is offered');
  h.design = made.design;
};

describe('the planetarium by hand', () => {
  const start = () => {
    const h = new Hand('machine', 2, 5);
    h.design = { ...h.design, pose: 'flat' };
    const base = h.round(130);
    h.design = updatePlate(h.design, base, { material: 'oak' });
    return h;
  };
  const planets = (h: Hand) => {
    const axis = h.arbor(0, 0);
    for (let i = 0; i < 7; i++) {
      h.selected = axis;
      h.tool('planet', 0, 0);
    }
  };
  const drive = (h: Hand) => {
    h.selected = undefined;
    const wheel = h.gear({ teeth: 40, module: 1.25, width: 6 }, -60, 0);
    h.design = updateArbor(h.design, h.part(wheel).arborId, { diameter: 8 });
    const worm = h.beside(wheel, 180, { type: 'worm', teeth: 4 });
    h.design = updateArbor(h.design, h.part(worm).arborId, { diameter: 8 });
    const handle = h.on('crank', h.part(worm).arborId);
    h.type(handle, { at: 112 });
    h.set(handle, 'Length', 34);
    h.set(handle, 'Turned at', 60);
  };
  const cover = (h: Hand) => {
    const top = h.round(78);
    h.design = updatePlate(h.design, top, { material: 'brass', thickness: 5 });
  };
  it('from the Sun to the handle', () => {
    const h = start();
    planets(h);
    drive(h);
    fix(h);
    cover(h);
    same(h, 'planetarium');
  });
  it('with the handle first', () => {
    const h = start();
    drive(h);
    planets(h);
    fix(h);
    cover(h);
    same(h, 'planetarium', false);
  });
});

describe('the robot joints by hand', () => {
  const joint = (h: Hand, kind: 'harmonic' | 'cycloidal', x: number, turns: number) => {
    h.selected = undefined;
    const gear = h.tool(kind, x, 0);
    const [shaft, out] = [h.part(gear).arborId, h.arborOf(gear, 'outId')];
    const motor = h.on('motor', shaft);
    h.set(motor, 'Speed without load', turns * 30);
    h.set(motor, 'Turns to and fro', true);
    h.set(motor, 'Turns each way', turns);
    return out;
  };
  const arm = (h: Hand, out: string) => {
    const lever = h.on('lever', out);
    h.set(lever, 'Length', 160);
    h.set(lever, 'At the start, from straight up', 60);
  };
  const plate = () => {
    const h = new Hand('machine', 1.5, 10);
    h.design = { ...h.design, pose: 'upright' };
    h.rect(640, 150);
    return h;
  };
  it('the joints first and then the arms', () => {
    const h = plate();
    const left = joint(h, 'harmonic', -240, 10);
    const right = joint(h, 'cycloidal', 240, 5);
    h.bridge([-240, 0]);
    h.bridge([240, 0]);
    arm(h, left);
    arm(h, right);
    same(h, 'robot');
  });
  it('one arm after the other', () => {
    const h = plate();
    for (const [kind, x, turns] of [
      ['cycloidal', 240, 5],
      ['harmonic', -240, 10],
    ] as const) {
      const out = joint(h, kind, x, turns);
      h.bridge([x, 0]);
      arm(h, out);
    }
    same(h, 'robot', false);
  });
});

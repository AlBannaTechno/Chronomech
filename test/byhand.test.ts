import { describe, expect, it } from 'vitest';
import { setDirection, updateArbor, updatePlate } from '../src/engine/compose';
import type { Plate } from '../src/engine/design';
import { mainPlate, staffsOf } from '../src/engine/frame';

import { Hand, same } from './hand';

describe('the planetary gearbox by hand', () => {
  it('from the plate up', () => {
    const h = new Hand('machine', 3, 5);
    h.round(90);
    h.tool('motor', 0, 0);
    h.selected = undefined;
    h.tool('planetary', 0, 0);
    h.selected = undefined;
    h.tool('planetary', 0, 0);
    h.selected = undefined;
    const load = h.tool('brake', 0, 0);
    h.type(load, { torque: 4 });
    h.round(90);
    same(h, 'planetary');
  });
  it('with the plates last', () => {
    const h = new Hand('machine', 3, 5);
    h.tool('planetary', 0, 0);
    h.tool('planetary', 0, 0);
    const load = h.tool('brake', 0, 0);
    h.selected = undefined;
    h.tool('motor', 0, 0);
    h.type(load, { torque: 4 });
    h.unplate();
    h.round(90);
    h.round(90);
    same(h, 'planetary');
  });
});

describe('the helical gearbox by hand', () => {
  it('from the motor on', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(360, 190);
    h.tool('motor', -110, 0);
    const g1 = h.gear({ type: 'helical', teeth: 20, module: 2, width: 18, material: 'steel' }, -110, 0);
    const g2 = h.beside(g1, 0, { type: 'helical', teeth: 70, width: 16 });
    const g3 = h.gear({ type: 'helical', teeth: 20, module: 2.5, width: 24, material: 'steel' }, ...h.at(g2));
    const g4 = h.beside(g3, 0, { type: 'helical', teeth: 64, width: 22 });
    h.type(h.tool('brake', ...h.at(g4)), { torque: 3 });
    h.rect(360, 190);
    same(h, 'gearbox');
  });
  it('with the cover first and the motor last', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(360, 190);
    h.rect(360, 190);
    const g1 = h.gear({ type: 'helical', teeth: 20, module: 2, width: 18, material: 'steel' }, -110, 0);
    const g2 = h.beside(g1, 0, { type: 'helical', teeth: 70, width: 16 });
    const g3 = h.gear({ type: 'helical', teeth: 20, module: 2.5, width: 24, material: 'steel' }, ...h.at(g2));
    const g4 = h.beside(g3, 0, { type: 'helical', teeth: 64, width: 22 });
    h.type(h.tool('brake', ...h.at(g4)), { torque: 3 });
    h.tool('motor', -110, 0);
    same(h, 'gearbox');
  });
});

describe('the worm and bevel drive by hand', () => {
  /** Its ends are typed before the load goes on. */
  const output = (h: Hand, flat: string) => {
    h.design = updateArbor(h.design, h.part(flat).arborId, { from: 25, to: 150 });
    const [x, y] = h.at(flat);
    h.type(h.tool('brake', x + 110, y), { torque: 6 });
  };
  it('from the wheel on', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(380, 240);
    const wheel = h.gear({ teeth: 40, module: 2.5, width: 20 }, -60, 20);
    h.type(wheel, { at: 50 });
    const worm = h.beside(wheel, 270, { type: 'worm', teeth: 2, material: 'steel' });
    const upright = h.gear(
      { type: 'bevel', teeth: 24, module: 3, width: 16, material: 'steel' },
      ...h.at(wheel),
    );
    h.type(upright, { at: 72 });
    const flat = h.beside(upright, 0, { type: 'bevel', teeth: 36, width: 16 });
    h.selected = worm;
    const [x, y] = h.at(worm);
    h.tool('motor', x - 30, y);
    output(h, flat);
    h.rect(140, 140, -60, 20);
    same(h, 'angle');
  });
  it('with the worm last and the top plate early', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(380, 240);
    const wheel = h.gear({ teeth: 40, module: 2.5, width: 20 }, -60, 20);
    h.type(wheel, { at: 50 });
    h.rect(140, 140, -60, 20);
    const upright = h.gear(
      { type: 'bevel', teeth: 24, module: 3, width: 16, material: 'steel' },
      ...h.at(wheel),
    );
    h.type(upright, { at: 72 });
    const flat = h.beside(upright, 0, { type: 'bevel', teeth: 36, width: 16 });
    output(h, flat);
    const worm = h.beside(wheel, 270, { type: 'worm', teeth: 2, material: 'steel' });
    h.tool('motor', ...h.at(worm));
    same(h, 'angle');
  });
});

describe('the wall clock by hand', () => {
  const train = (h: Hand) => {
    const steel = { width: 9, material: 'steel' } as const;
    const pinion = h.gear({ teeth: 8, module: 1, ...steel }, 0, 0);
    const great = h.beside(pinion, 200, { teeth: 96 });
    const wheel = h.gear({ teeth: 96, module: 0.8 }, 0, 0);
    const third = h.beside(wheel, 60, { teeth: 8, ...steel });
    const thirdWheel = h.gear({ teeth: 80, module: 0.7 }, ...h.at(third));
    const last = h.beside(thirdWheel, 155, { teeth: 8, ...steel });
    return { great, last };
  };
  it('from the plate up', () => {
    const h = new Hand('clock', 4, 1);
    h.round(90);
    const { great, last } = train(h);
    h.tool('escapement', ...h.at(last));
    h.tool('weight', ...h.at(great));
    h.round(90);
    h.selected = undefined;
    h.tool('hands', 0, 0);
    same(h, 'clock');
  });
  it('with the hands before the front plate', () => {
    const h = new Hand('clock', 4, 1);
    h.round(90);
    const { great, last } = train(h);
    h.tool('weight', ...h.at(great));
    h.selected = undefined;
    h.tool('hands', 0, 0);
    h.round(90);
    h.tool('escapement', ...h.at(last));
    same(h, 'clock');
  });
});

describe('the clock with a seconds hand by hand', () => {
  const steel = { width: 9, material: 'steel' } as const;
  /** Everything between the plates. */
  const works = () => {
    const h = new Hand('clock', 4, 1);
    h.round(100);
    const wheel = h.gear({ teeth: 60, module: 0.9 }, 0, 0);
    const rod = h.part(wheel).arborId;
    const last = h.beside(wheel, 90, { teeth: 30 });
    h.set(h.tool('escapement', ...h.at(last)), 'Pendulum length', 248.13);
    h.selected = undefined;
    h.gear({ teeth: 11, module: 1, ...steel }, 0, 0);
    // Close to the pinion it would rather meet the wheels behind it, so this click is where its middle goes.
    const third = h.gear({ teeth: 66, module: 1 }, 33, -19);
    h.design = setDirection(h.design, h.part(third).arborId, 330);
    // A second arbor in the same place, and in its panel: thicker, and held by the first one as a sleeve.
    const pipe = h.arbor(0, 0);
    h.design = updateArbor(h.design, pipe, { inLine: rod });
    h.design = updateArbor(h.design, pipe, { diameter: 4 });
    h.design = updateArbor(h.design, pipe, { hold: 'sleeve', on: rod });
    h.gearOn(pipe, { teeth: 100, module: 0.7 });
    h.gear({ teeth: 10, module: 0.7, ...steel }, ...h.at(third));
    const centre = h.gearOn(pipe, { teeth: 12, module: 1, ...steel });
    const great = h.beside(centre, 205, { teeth: 96 });
    h.tool('weight', ...h.at(great));
    return { h, rod, pipe };
  };
  it('from the plate up', () => {
    const { h, rod, pipe } = works();
    h.round(100);
    h.on('hands', pipe);
    h.on('seconds', rod);
    same(h, 'seconds');
  });
  it('with the seconds hand before the others', () => {
    const { h, rod, pipe } = works();
    h.round(100);
    h.on('seconds', rod);
    h.on('hands', pipe);
    same(h, 'seconds');
  });
});

describe('the watch by hand', () => {
  const steel = { width: 0.8, material: 'steel' } as const;
  const train = (h: Hand) => {
    const pinion = h.gear({ teeth: 10, module: 0.16, ...steel }, 0, 0);
    const barrel = h.beside(pinion, 125, { teeth: 80 });
    return { pinion, barrel };
  };
  const going = (h: Hand) => {
    const wheel = h.gear({ teeth: 80, module: 0.11 }, 0, 0);
    const third = h.beside(wheel, 10, { teeth: 10, ...steel });
    const thirdWheel = h.gear({ teeth: 75, module: 0.1 }, ...h.at(third));
    const fourth = h.beside(thirdWheel, 262, { teeth: 10, ...steel });
    const fourthWheel = h.gear({ teeth: 80, module: 0.09 }, ...h.at(fourth));
    const last = h.beside(fourthWheel, 235, { teeth: 8, ...steel });
    return { third, fourth, last };
  };
  const bridges = (h: Hand, own: { barrel: string; third: string; fourth: string; last: string }) => {
    h.bridge(h.at(own.barrel));
    h.bridge([0, 0], h.at(own.third), h.at(own.fourth));
    h.bridge(h.at(own.last));
    for (const name of ['Lever', 'Balance']) {
      const staff = staffsOf(h.design).find((s) => s.name === name);
      if (staff) h.bridge([staff.x, staff.y]);
    }
  };
  it('from the plate up', () => {
    const h = new Hand('watch', 25, 0.1);
    h.round(15);
    const { barrel } = train(h);
    h.tool('spring', ...h.at(barrel));
    h.selected = undefined;
    const rest = going(h);
    h.tool('escapement', ...h.at(rest.last));
    bridges(h, { barrel, ...rest });
    h.selected = undefined;
    h.tool('hands', 0, 0);
    same(h, 'watch');
  });
  it('with the hands and the plate early and the spring last', () => {
    const h = new Hand('watch', 25, 0.1);
    const { barrel } = train(h);
    h.selected = undefined;
    const plate = mainPlate(h.design) as Plate;
    h.design = updatePlate(h.design, plate.id, { shape: { type: 'round', radius: 15 } });
    h.tool('hands', 0, 0);
    h.selected = undefined;
    const rest = going(h);
    h.tool('escapement', ...h.at(rest.last));
    h.tool('spring', ...h.at(barrel));
    bridges(h, { barrel, ...rest });
    expect(mainPlate(h.design)?.shape).toEqual({ type: 'round', radius: 15 });
    same(h, 'watch', false);
  });
});

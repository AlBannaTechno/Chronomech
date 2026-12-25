import { describe, it } from 'vitest';
import { updateArbor, updatePlate } from '../src/engine/compose';
import { Hand, same } from './hand';

const OAK = { material: 'oak' as const };
const IRON = { material: 'iron' as const };
const STEEL = { material: 'steel' as const };
/** About as large as the whole machine is on the screen. */
const hand = (upright = false) => {
  const h = new Hand('large', 0.15, 100);
  if (upright) h.design = { ...h.design, pose: 'upright' };
  return h;
};

describe('the water mill by hand', () => {
  const inside = (h: Hand) => {
    const wallower = h.gear({ type: 'bevel', teeth: 20, module: 20, width: 140, ...IRON }, -200, 0);
    const pit = h.beside(wallower, 180, { type: 'bevel', teeth: 60, width: 140, ...OAK });
    return { wallower, pit };
  };
  it('from the wheel to the stones', () => {
    const h = hand();
    h.rect(2800, 2200);
    const { wallower, pit } = inside(h);
    h.selected = pit;
    h.tool('waterwheel', -540, 0);
    const spur = h.gear({ teeth: 92, module: 16, ...OAK }, ...h.at(wallower));
    const nut = h.beside(spur, 0, { teeth: 24, width: 170, ...IRON });
    h.rect(2800, 2200);
    h.set(h.tool('millstone', ...h.at(nut)), 'Diameter', 1);
    same(h, 'water-mill');
  });
  it('with the water wheel last', () => {
    const h = hand();
    h.rect(2800, 2200);
    const { wallower, pit } = inside(h);
    const spur = h.gear({ teeth: 92, module: 16, ...OAK }, ...h.at(wallower));
    const nut = h.beside(spur, 0, { teeth: 24, width: 170, ...IRON });
    h.rect(2800, 2200);
    h.set(h.tool('millstone', ...h.at(nut)), 'Diameter', 1);
    h.selected = pit;
    h.tool('waterwheel', -540, 0);
    same(h, 'water-mill', false);
  });
});

it('the windmill by hand', () => {
  const h = hand();
  h.round(1400);
  const spur = h.gear({ teeth: 81, module: 16, ...OAK }, 0, 0);
  for (const direction of [90, 270]) {
    const nut = h.beside(spur, direction, { teeth: 23, width: 170, ...IRON });
    h.set(h.tool('millstone', ...h.at(nut)), 'Diameter', 0.65);
  }
  h.round(1400);
  h.selected = undefined;
  const wallower = h.gear({ type: 'bevel', teeth: 29, module: 20, width: 140, ...IRON }, 0, 0);
  h.type(wallower, { at: 980 });
  const brake = h.beside(wallower, 180, { type: 'bevel', teeth: 69, width: 140, ...OAK });
  h.selected = brake;
  h.set(h.tool('sails', -450, 0), 'Across the sails', 11);
  same(h, 'windmill');
});

describe('the steam engine by hand', () => {
  const load = (h: Hand, pinion: string) => {
    const fan = h.tool('brake', ...h.at(pinion));
    h.set(fan, 'Kind', 'fan');
    h.set(fan, 'Torque at that speed', 250);
    h.set(fan, 'Speed', 280);
  };
  const drive = (h: Hand) => {
    const wheel = h.tool('flywheel', -400, 0);
    h.set(wheel, 'Radius', 1000);
    h.set(wheel, 'Width', 180);
    h.type(wheel, IRON);
    h.tool('steam', -400, 0);
  };
  it('from the crankshaft on', () => {
    const h = hand(true);
    h.rect(4400, 2400);
    const wheel = h.gear({ teeth: 96, module: 20 }, -400, 0);
    const pinion = h.beside(wheel, 180, { teeth: 24, width: 170, ...STEEL });
    const small = h.beside(wheel, 25, { teeth: 24, width: 170, ...STEEL });
    h.rect(4400, 2400);
    drive(h);
    load(h, pinion);
    h.set(h.tool('governor', ...h.at(small)), 'Speed it holds', 280);
    same(h, 'steam-engine');
  });
  it('with the fan first', () => {
    const h = hand(true);
    h.rect(4400, 2400);
    h.rect(4400, 2400);
    const wheel = h.gear({ teeth: 96, module: 20 }, -400, 0);
    const pinion = h.beside(wheel, 180, { teeth: 24, width: 170, ...STEEL });
    const small = h.beside(wheel, 25, { teeth: 24, width: 170, ...STEEL });
    load(h, pinion);
    drive(h);
    h.set(h.tool('governor', ...h.at(small)), 'Speed it holds', 280);
    same(h, 'steam-engine', false);
  });
});

it('the gearbox of the wind turbine by hand', () => {
  const h = hand(true);
  const housing = () => {
    const id = h.rect(2600, 1500, 500, 0);
    h.design = updatePlate(h.design, id, IRON);
  };
  housing();
  const helical = { type: 'helical', material: 'case' } as const;
  const first = h.gear({ ...helical, teeth: 82, module: 13, width: 230 }, 0, 0);
  const middle = h.beside(first, 0, { ...helical, teeth: 23, width: 230 });
  const second = h.gear({ ...helical, teeth: 88, module: 9, width: 170 }, ...h.at(middle));
  const fast = h.beside(second, 0, { ...helical, teeth: 22, width: 170 });
  h.selected = first;
  const stage = h.tool('planetary', 0, 0);
  h.set(stage, 'Sun teeth', 21);
  h.set(stage, 'Planet teeth', 39);
  h.set(stage, 'Module', 11);
  h.set(stage, 'Width', 320);
  h.set(stage, 'Material', 'case');
  h.type(stage, { at: 820 });
  housing();
  const generator = h.tool('brake', ...h.at(fast));
  h.set(generator, 'Kind', 'generator');
  h.set(generator, 'Speed', 1800);
  h.set(generator, 'Torque at that speed', 3700);
  h.type(generator, { at: -400 });
  // Two shafts stand here in line. The one of the carrier is picked in the list.
  const planets = h.part(stage);
  h.selected = planets.kind === 'planetary' ? planets.outId : undefined;
  h.tool('turbine', 0, 0);
  // The shafts as thick as the strength list asks, and of better steel.
  const shaft = (id: string, diameter: number) => {
    h.design = updateArbor(h.design, id, { diameter, material: 'alloy' });
  };
  shaft(h.part(first).arborId, 180);
  shaft(h.part(middle).arborId, 190);
  shaft(h.part(fast).arborId, 145);
  if (planets.kind === 'planetary') shaft(planets.outId, 360);
  same(h, 'wind-turbine');
});

it('the tower clock by hand', () => {
  const h = hand(true);
  const [thin, thick] = [{ width: 50 }, { width: 80, ...STEEL }];
  h.rect(1500, 1900);
  const pinion = h.gear({ teeth: 8, module: 10, ...thick }, 0, 0);
  const great = h.beside(pinion, 200, { teeth: 96, ...thin });
  const wheel = h.gear({ teeth: 80, module: 8, ...thin }, 0, 0);
  const third = h.beside(wheel, 45, { teeth: 10, ...thick });
  const thirdWheel = h.gear({ teeth: 72, module: 8, ...thin }, ...h.at(third));
  const last = h.beside(thirdWheel, 150, { teeth: 12, ...thick });
  const escapement = h.tool('escapement', ...h.at(last));
  h.set(escapement, 'Escape wheel teeth', 25);
  h.set(escapement, 'Pendulum length', 2234);
  h.set(h.tool('weight', ...h.at(great)), 'Mass', 100);
  h.rect(1500, 1900);
  h.selected = undefined;
  h.tool('hands', 0, 0);
  same(h, 'tower-clock');
});

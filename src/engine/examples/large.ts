import {
  addMotionWork,
  addPlanetary,
  addPlate,
  rename,
  updateArbor,
  updatePart,
  updatePlate,
} from '../compose';
import type { Design } from '../design';
import { Drawing } from './drawing';

const OAK = { material: 'oak' as const };
const STEEL = { material: 'steel' as const };

function castIron(d: Drawing, id: string) {
  d.design = updatePlate(d.design, id, { material: 'iron' });
}

/** An overshot wheel at the side of a river, two pairs of gears, and a pair of stones on the floor above. */
export function waterMill(): Design {
  const d = new Drawing('large', 'Water mill');
  d.take(addPlate(d.design, { type: 'rect', width: 2800, height: 2200 }, { x: 0, y: 0 }), 'Ground floor');
  const upright = d.arbor(-200, 0, 'Upright shaft');
  const wallower = d.on(upright, 'Wallower', 20, 20, { type: 'bevel', width: 140, material: 'iron' });
  const pit = d.beside(wallower.id, 180, 'Pit wheel', 60, { type: 'bevel', width: 140, ...OAK });
  d.design = rename(d.design, pit.arbor, 'Water wheel shaft');
  d.part('waterwheel', pit.arbor);
  const spur = d.on(upright, 'Great spur wheel', 92, 16, OAK);
  const nut = d.beside(spur.id, 0, 'Stone nut', 24, { width: 170, material: 'iron' });
  d.design = rename(d.design, nut.arbor, 'Stone spindle');
  d.take(addPlate(d.design, { type: 'rect', width: 2800, height: 2200 }, { x: 0, y: 0 }), 'Stone floor');
  d.set(d.part('millstone', nut.arbor), 'Diameter', 1);
  return d.design;
}

/** Sails on a shaft that lies, and wooden gears that bring their work down to the stones. */
export function windmill(): Design {
  const d = new Drawing('large', 'Windmill');
  d.take(addPlate(d.design, { type: 'round', radius: 1400 }, { x: 0, y: 0 }), 'Stone floor');
  const upright = d.arbor(0, 0, 'Upright shaft');
  const spur = d.on(upright, 'Great spur wheel', 81, 16, OAK);
  for (const [name, degrees] of [
    ['North', 90],
    ['South', 270],
  ] as const) {
    const nut = d.beside(spur.id, degrees, `${name} stone nut`, 23, { width: 170, material: 'iron' });
    d.design = rename(d.design, nut.arbor, `${name} spindle`);
    d.set(d.part('millstone', nut.arbor, `${name} stones`), 'Diameter', 0.65);
  }
  d.take(addPlate(d.design, { type: 'round', radius: 1400 }, { x: 0, y: 0 }), 'Cap floor');
  const wallower = d.on(upright, 'Wallower', 29, 20, { type: 'bevel', width: 140, material: 'iron' });
  d.design = updatePart(d.design, wallower.id, { at: 980 }, true);
  const brake = d.beside(wallower.id, 180, 'Brake wheel', 69, { type: 'bevel', width: 140, ...OAK });
  d.design = rename(d.design, brake.arbor, 'Windshaft');
  d.set(d.part('sails', brake.arbor), 'Across the sails', 11);
  return d.design;
}

/** A mill engine: the flywheel carries the crank over its dead points, and a gear pair drives a fan. */
export function steamEngine(): Design {
  const d = new Drawing('large', 'Steam engine');
  d.design = { ...d.design, pose: 'upright' };
  const bed = { type: 'rect', width: 4400, height: 2400 } as const;
  d.take(addPlate(d.design, bed, { x: 0, y: 0 }), 'Back frame');
  const crank = d.arbor(-400, 0, 'Crankshaft');
  const wheel = d.on(crank, 'Engine wheel', 96, 20);
  const pinion = d.beside(wheel.id, 180, 'Fan pinion', 24, { width: 170, ...STEEL });
  d.design = rename(d.design, pinion.arbor, 'Fan shaft');
  const small = d.beside(wheel.id, 25, 'Governor pinion', 24, { width: 170, ...STEEL });
  d.design = rename(d.design, small.arbor, 'Governor shaft');
  d.take(addPlate(d.design, bed, { x: 0, y: 0 }), 'Front frame');
  d.part('flywheel', crank, 'Flywheel', { radius: 1000, width: 180, material: 'iron' });
  d.part('steam', crank);
  const fan = d.part('brake', pinion.arbor, 'Mine fan');
  d.set(fan, 'Kind', 'fan');
  d.set(fan, 'Torque at that speed', 250);
  d.set(fan, 'Speed', 280);
  // The balls hold the engine at 70 turns a minute, and the governor inside the engine is no longer asked.
  d.set(d.part('governor', small.arbor), 'Speed it holds', 280);
  return d.design;
}

/** The gearbox of a 750 kW wind turbine: a planetary stage and two pairs of helical gears. */
export function windTurbine(): Design {
  const d = new Drawing('large', 'Wind turbine gearbox');
  d.design = { ...d.design, pose: 'upright' };
  const housing = { type: 'rect', width: 2600, height: 1500 } as const;
  castIron(d, d.take(addPlate(d.design, housing, { x: 500, y: 0 }), 'Rear housing'));
  const sun = d.arbor(0, 0, 'Sun shaft');
  // The sizes are those of a gearbox for 750 kW. Only teeth with a hard skin last in it.
  const helical = { type: 'helical' as const, material: 'case' as const };
  const alloy = (id: string, diameter: number) => {
    d.design = updateArbor(d.design, id, { diameter, material: 'alloy' });
  };
  const first = d.on(sun, 'Middle wheel', 82, 13, { ...helical, width: 230 });
  const middle = d.beside(first.id, 0, 'Middle pinion', 23, { ...helical, width: 230 });
  d.design = rename(d.design, middle.arbor, 'Middle shaft');
  const second = d.on(middle.arbor, 'Fast wheel', 88, 9, { ...helical, width: 170 });
  const fast = d.beside(second.id, 0, 'Fast pinion', 22, { ...helical, width: 170 });
  d.design = rename(d.design, fast.arbor, 'Generator shaft');
  const stage = d.take(addPlanetary(d.design, sun), 'Planetary stage');
  d.design = updatePart(d.design, stage, {
    ...{ sun: 21, planet: 39, module: 11, width: 320, at: 820, material: 'case' },
  });
  const part = d.design.parts.find((p) => p.id === stage);
  const slow = part?.kind === 'planetary' ? part.outId : sun;
  d.design = rename(d.design, slow, 'Rotor shaft');
  castIron(d, d.take(addPlate(d.design, housing, { x: 500, y: 0 }), 'Front housing'));
  const generator = d.part('brake', fast.arbor, 'Generator');
  d.set(generator, 'Kind', 'generator');
  d.set(generator, 'Speed', 1800);
  d.set(generator, 'Torque at that speed', 3700);
  // It stands behind the housing, out of the way of the blades.
  d.design = updatePart(d.design, generator, { at: -400 });
  d.part('turbine', slow, 'Rotor');
  alloy(sun, 180);
  alloy(middle.arbor, 190);
  alloy(fast.arbor, 145);
  alloy(slow, 360);
  return d.design;
}

/** An hour striker of a church would stand beside this going train. Its pendulum is over two metres long. */
export function towerClock(): Design {
  const d = new Drawing('large', 'Tower clock');
  d.design = { ...d.design, pose: 'upright' };
  const frame = { type: 'rect', width: 1500, height: 1900 } as const;
  d.take(addPlate(d.design, frame, { x: 0, y: 0 }), 'Back frame');
  const [thin, thick] = [{ width: 50 }, { width: 80, ...STEEL }];
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 8, 10, thick);
  const great = d.beside(pinion.id, 200, 'Great wheel', 96, thin);
  d.design = rename(d.design, great.arbor, 'Great arbor');
  const wheel = d.on(centre, 'Centre wheel', 80, 8, thin);
  const third = d.beside(wheel.id, 45, 'Third pinion', 10, thick);
  d.design = rename(d.design, third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 72, 8, thin);
  const last = d.beside(thirdWheel.id, 150, 'Escape pinion', 12, thick);
  d.design = rename(d.design, last.arbor, 'Escape arbor');
  const escapement = d.part('escapement', last.arbor);
  d.design = updatePart(d.design, escapement, { teeth: 25, pendulum: 2234 });
  d.set(d.part('weight', great.arbor), 'Mass', 100);
  d.take(addPlate(d.design, frame, { x: 0, y: 0 }), 'Front frame');
  d.take(addMotionWork(d.design, centre));
  return d.design;
}

/**
 * A goods locomotive with six coupled wheels. The pistons push the middle axle, the coupling rods take the other
 * two along, and the small wheels in front are only turned by the rail.
 */
export function locomotive(): Design {
  const d = new Drawing('large', 'Steam locomotive');
  d.design = { ...d.design, pose: 'upright' };
  const side = { type: 'rect', width: 7400, height: 900 } as const;
  const at = { x: -650, y: 50 };
  const steel = { material: 'steel' as const, thickness: 40 };
  const back = d.take(addPlate(d.design, side, at), 'Back frame');
  d.design = updatePlate(d.design, back, steel);
  const front = d.take(addPlate(d.design, side, at), 'Front frame');
  d.design = updatePlate(d.design, front, { ...steel, z: 1244 });
  const axles = [
    ['Main axle', 0],
    ['Front axle', -1600],
    ['Rear axle', 1600],
  ] as const;
  const [main, ahead, behind] = axles.map(([name, x]) => {
    const id = d.arbor(x, 0, name);
    d.design = updateArbor(d.design, id, { diameter: 180 });
    d.part('railwheel', id);
    return id;
  }) as [string, string, string];
  const small = d.arbor(-3800, -300, 'Leading axle');
  const wheel = d.part('railwheel', small);
  d.set(wheel, 'Middle to the crank pin', 0);
  d.set(wheel, 'Diameter', 800);
  d.set(wheel, 'Weight that rests on it', 3);
  d.set(wheel, 'Spokes', 10);
  d.join('rod', [main, ahead]);
  d.join('rod', [main, behind]);
  d.part('steam', main);
  d.part('boiler', main);
  d.part('wagons', behind);
  return d.design;
}

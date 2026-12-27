import { addPlate, rename, updatePart } from '../compose';
import type { Design } from '../design';
import { Drawing } from './drawing';

/** How far the shafts of the car gearbox are apart: 60 teeth of module 2.5. */
const APART = 75;
const STEEL = { material: 'steel', width: 14 } as const;

/** Five speeds and reverse. All pairs turn all the time, and three shifters choose which one drives. */
export function carGearbox(): Design {
  const d = new Drawing('machine', 'Five-speed car gearbox');
  d.take(addPlate(d.design, { type: 'rect', width: 420, height: 230 }, { x: 0, y: -35 }), 'Housing');
  const input = d.lie(d.arbor(0, 0, 'Input shaft'), 0, 80);
  const output = d.lie(d.arbor(0, 0, 'Output shaft'), 0, 80);
  const lay = d.lie(d.arbor(0, -APART, 'Layshaft'), 0, 80);
  /** A pair: on the layshaft, and across from it. */
  const pair = (name: string, at: number, teeth: number, onto: string, mate: number) => {
    d.at(d.on(lay, `Layshaft ${name}`, teeth, 2.5, STEEL).id, at);
    return d.at(d.on(onto, `Gear ${name}`, mate, 2.5, { ...STEEL, material: 'bronze' }).id, at);
  };
  pair('4', -93, 37, input, 23);
  pair('3', -57, 33, output, 27);
  pair('2', -39, 26, output, 34);
  pair('1', -3, 19, output, 41);
  pair('5', 51, 40, output, 20);
  // Reverse has a third gear in between.
  d.at(d.on(lay, 'Layshaft reverse', 18, 2.5, STEEL).id, 15);
  d.at(d.on(output, 'Reverse', 37, 2.5, { ...STEEL, material: 'bronze' }).id, 15);
  const idler = d.lie(d.arbor(15, -APART + 19.49, 'Reverse idler shaft'), 0, 80 + 40.56);
  d.at(d.on(idler, 'Reverse idler', 18, 2.5, STEEL).id, 0);
  for (const name of ['Shifter 3 and 4', 'Shifter 1 and 2', 'Shifter 5 and reverse'])
    d.part('shifter', output, name);
  const first = d.design.parts.find((p) => p.name === 'Shifter 1 and 2');
  if (first) d.design = updatePart(d.design, first.id, { position: 1 });
  d.part('motor', input, 'Engine', { at: -150, torque: 4 });
  d.part('brake', output, 'Wheels', { torque: 2 });
  return d.design;
}

const linked = (d: Drawing, id: string, key: string) =>
  String((d.design.parts.find((p) => p.id === id) as unknown as Record<string, unknown> | undefined)?.[key]);

/** The rear axle of a car: the drive turns a corner, and the differential shares it between the wheels. */
export function carAxle(): Design {
  const d = new Drawing('machine', 'Car axle');
  d.take(addPlate(d.design, { type: 'rect', width: 420, height: 440 }, { x: -80, y: 30 }), 'Base plate');
  const drive = d.lie(d.arbor(-200, 0, 'Drive shaft'), 0, 100);
  const pinion = d.on(drive, 'Drive pinion', 11, 3, { type: 'bevel', width: 18, material: 'steel' });
  d.at(pinion.id, 200 - 61.5);
  const crown = d.near(0, 20, 'Crown wheel', 41, 3, { type: 'bevel', width: 18, material: 'steel' });
  d.design = rename(d.design, crown.arbor, 'Cage');
  const box = d.part('differential', crown.arbor);
  for (const [key, name, at] of [
    ['leftId', 'Left', -140],
    ['rightId', 'Right', 200],
  ] as const) {
    const shaft = linked(d, box, key);
    d.part('flywheel', shaft, `${name} wheel`, { at, radius: 80, width: 30 });
    d.part('brake', shaft, `${name} load`, { at: at + (at < 0 ? -30 : 30), torque: 2 });
  }
  d.part('motor', drive, 'Drive', { at: -40, torque: 2 });
  return d.design;
}

/** A pillar drill: the belt changes speed on stepped pulleys, and a rack feeds the drill down. */
export function pillarDrill(): Design {
  const d = new Drawing('machine', 'Pillar drill');
  d.take(addPlate(d.design, { type: 'rect', width: 380, height: 180 }, { x: 0, y: 0 }), 'Head plate');
  const motor = d.arbor(-100, 0, 'Motor shaft');
  const spindle = d.arbor(100, 0, 'Spindle');
  d.join('belt', [motor, spindle], 'Stepped belt', { radius: 24, outRadius: 60, steps: 4, step: 0 });
  d.take(addPlate(d.design, { type: 'rect', width: 380, height: 180 }, { x: 0, y: 0 }), 'Cover');
  d.part('motor', motor, 'Motor', { torque: 1.5, rpm: 1450 });
  d.part('brake', spindle, 'Drill', { torque: 1 });
  return d.design;
}

/** A crank, a chain and a hub that runs free when nobody turns it. */
export function bicycle(): Design {
  const d = new Drawing('machine', 'Bicycle drive');
  d.take(addPlate(d.design, { type: 'rect', width: 450, height: 170 }, { x: 65, y: 30 }), 'Stand');
  const crank = d.lie(d.arbor(-60, 0, 'Crank axle'), 90, 150);
  const hub = d.lie(d.arbor(170, 0, 'Hub'), 90, 150);
  d.join('chain', [crank, hub], 'Chain', { teeth: 42, outTeeth: 16 });
  d.part('crank', crank, 'Pedal', { rpm: 60, torque: 20 });
  const free = d.part('freewheel', hub);
  const axle = linked(d, free, 'outId');
  d.design = rename(d.design, axle, 'Wheel axle');
  d.part('flywheel', axle, 'Wheel', { radius: 120, width: 16 });
  d.part('brake', axle, 'Road', { torque: 1 });
  return d.design;
}

/** One shaft that does three things in turn: it steps a table, pushes a box in and stamps it. */
export function packingPress(): Design {
  const d = new Drawing('machine', 'Packing machine');
  d.take(addPlate(d.design, { type: 'rect', width: 430, height: 280 }, { x: 40, y: -10 }), 'Base plate');
  const main = d.arbor(0, 0, 'Main shaft');
  const table = d.arbor(120, 0, 'Table shaft');
  const wheel = d.on(main, 'Worm wheel', 40, 2, { width: 14 });
  const worm = d.beside(wheel.id, 90, 'Worm', 1, { type: 'worm', material: 'steel' });
  d.design = rename(d.design, worm.arbor, 'Motor shaft');
  d.join('geneva', [main, table], 'Table drive', { slots: 6 });
  d.part('slider', main, 'Pusher', { angle: 270 });
  d.part('cam', main, 'Stamp', { angle: 180 });
  d.bridge('Bridge', [d.staff('Main shaft'), d.staff('Table shaft')]);
  d.part('motor', worm.arbor, 'Motor', { rpm: 1450 });
  d.part('flywheel', table, 'Table', { radius: 70, width: 8 });
  return d.design;
}

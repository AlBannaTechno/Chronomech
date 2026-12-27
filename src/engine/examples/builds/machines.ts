import { Maker } from '../maker';

/** Five speeds and reverse. All pairs turn all the time, and three shifters choose which one drives. */
export function carGearbox(): Maker {
  const m = new Maker('machine', 'Five-speed car gearbox', 3);
  m.chapter(
    'Housing and shafts',
    'Two shafts in one line, and the layshaft beside them. All three lie flat.',
  );
  m.rect(420, 230, 'Housing', 0, -35);
  const input = m.lie(m.arbor(0, 0, 'Input shaft'), 0, 80);
  const lay = m.lie(m.set(m.arbor(0, -70, 'Layshaft'), { Y: -75 }), 0, 80);
  m.free();
  const output = m.lie(m.arbor(0, 0, 'Output shaft'), 0, 80);
  const gear = (name: string, on: string, teeth: number, at: number, material: 'steel' | 'bronze') => {
    const id = m.gearOn(on, { teeth, module: 2.5, width: 14, material }, name);
    if (at !== 0) m.set(id, { 'Along its arbor': at });
  };
  m.chapter(
    'A pair for every speed',
    'One wheel sits on the layshaft and one across from it. All of them turn all the time, and those on the output run free on it.',
  );
  for (const [speed, at, on, teeth, mate] of [
    ['4', -93, input, 37, 23],
    ['3', -57, output, 33, 27],
    ['2', -39, output, 26, 34],
    ['1', -3, output, 19, 41],
    ['5', 51, output, 40, 20],
  ] as const) {
    gear(`Layshaft ${speed}`, lay, teeth, at, 'steel');
    gear(`Gear ${speed}`, on, mate, at, 'bronze');
  }
  m.chapter('Reverse', 'A third wheel in between turns the output the other way.');
  gear('Layshaft reverse', lay, 18, 15, 'steel');
  gear('Reverse', output, 37, 15, 'bronze');
  m.free();
  const idler = m.arbor(20, -50, 'Reverse idler shaft');
  m.set(idler, { X: 15, Y: -55.51 });
  gear('Reverse idler', m.lie(idler, 0, 120.56), 18, 0, 'steel');
  m.chapter(
    'The shifters',
    'Each one can lock the wheel on its left or on its right to the output. Only one is in use at a time.',
  );
  m.on('shifter', output, 'Shifter 3 and 4');
  m.set(m.on('shifter', output, 'Shifter 1 and 2'), { Drives: 1 });
  m.on('shifter', output, 'Shifter 5 and reverse');
  m.chapter('Engine and wheels', 'The engine turns the input, and the wheels of the car are the load.');
  m.set(m.on('motor', input, 'Engine'), { 'Along its arbor': -150, 'Torque when held still': 4 });
  m.set(m.on('brake', output, 'Wheels'), { 'Torque it needs': 2 });
  return m;
}

/** The rear axle of a car: the drive turns a corner, and the differential shares it between the wheels. */
export function carAxle(): Maker {
  const m = new Maker('machine', 'Car axle', 3);
  m.chapter(
    'The bevel drive',
    'A small bevel gear on the drive shaft turns a large crown wheel, round a corner and slower.',
  );
  m.rect(420, 440, 'Base plate', -80, 30);
  const drive = m.lie(m.arbor(-200, 0, 'Drive shaft'), 0, 100);
  const bevel = { type: 'bevel', module: 3, width: 18, material: 'steel' } as const;
  m.set(m.gearOn(drive, { ...bevel, teeth: 11 }, 'Drive pinion'), { 'Along its arbor': 138.5 });
  const crown = m.gear({ ...bevel, teeth: 41 }, 0, 20, ['Crown wheel', 'Cage']);
  m.chapter(
    'The differential',
    'It sits in the crown wheel and shares the drive between two shafts, so that the outer wheel can go faster in a bend.',
  );
  const box = m.on('differential', m.arborOf(crown));
  m.chapter('Wheels and drive', 'A wheel and a load on each side, and the motor on the drive shaft.');
  for (const [key, name, at] of [
    ['leftId', 'Left', -140],
    ['rightId', 'Right', 200],
  ] as const) {
    const shaft = m.arborOf(box, key);
    m.set(m.on('flywheel', shaft, `${name} wheel`), { 'Along its arbor': at, Radius: 80, Width: 30 });
    const load = { 'Along its arbor': at + Math.sign(at) * 30, 'Torque it needs': 2 };
    m.set(m.on('brake', shaft, `${name} load`), load);
  }
  m.set(m.on('motor', drive, 'Drive'), { 'Along its arbor': -40, 'Torque when held still': 2 });
  return m;
}

/** A pillar drill: the belt changes speed on stepped pulleys, and a rack feeds the drill down. */
export function pillarDrill(): Maker {
  const m = new Maker('machine', 'Pillar drill', 3);
  m.chapter(
    'The stepped belt',
    'A small pulley drives a large one. With four steps on each, the belt can be moved to change the speed.',
  );
  m.rect(380, 180, 'Head plate');
  const belt = m.link('belt', [-100, 0], [100, 0], 'Stepped belt');
  const spindle = m.name(m.arborOf(belt, 'outId'), 'Spindle');
  const motor = m.name(m.arborOf(belt), 'Motor shaft');
  m.set(belt, { 'Pulley on Motor shaft': 48, 'Pulley on Spindle': 120, 'Steps, to change speed': 4 });
  m.chapter('Cover, motor and drill', 'The cover holds the upper ends. Then the motor and the drill go on.');
  m.rect(380, 180, 'Cover');
  m.set(m.on('motor', motor, 'Motor'), { 'Torque when held still': 1.5, 'Speed without load': 1450 });
  m.set(m.on('brake', spindle, 'Drill'), { 'Torque it needs': 1 });
  return m;
}

/** A crank, a chain and a hub that runs free when nobody turns it. */
export function bicycle(): Maker {
  const m = new Maker('machine', 'Bicycle drive', 3);
  m.chapter(
    'Two axles',
    'One for the pedals and one for the wheel. Both lie flat, across the way of riding.',
  );
  m.rect(450, 170, 'Stand', 65, 30);
  const crank = m.lie(m.arbor(-60, 0, 'Crank axle'), 90, 150);
  const hub = m.lie(m.arbor(170, 0, 'Hub'), 90, 150);
  m.chapter(
    'Chain and pedal',
    'The large sprocket has 42 teeth and the small one 16, so one turn of the pedals gives more than two and a half of the wheel.',
  );
  const chain = m.link('chain', [-60, 0], [170, 0], 'Chain');
  m.set(chain, { 'Teeth on Crank axle': 42, 'Teeth on Hub': 16 });
  m.set(m.on('crank', crank, 'Pedal'), { 'Turned at': 60, 'The hand can do': 20 });
  m.chapter('Freewheel and wheel', 'The freewheel lets the wheel roll on when nobody pedals.');
  const axle = m.name(m.arborOf(m.on('freewheel', hub), 'outId'), 'Wheel axle');
  m.set(m.on('flywheel', axle, 'Wheel'), { Radius: 120, Width: 16 });
  m.set(m.on('brake', axle, 'Road'), { 'Torque it needs': 1 });
  return m;
}

/** One shaft that does three things in turn: it steps a table, pushes a box in and stamps it. */
export function packingPress(): Maker {
  const m = new Maker('machine', 'Packing machine', 3);
  m.chapter(
    'The main shaft',
    'A worm turns a wheel of 40 teeth, so the shaft goes round slowly and with force.',
  );
  m.rect(430, 280, 'Base plate', 40, -10);
  const wheel = m.gear({ teeth: 40, module: 2, width: 14 }, 0, 0, ['Worm wheel', 'Main shaft']);
  const worm = m.beside(wheel, 90, { type: 'worm', teeth: 1, material: 'steel' }, ['Worm', 'Motor shaft']);
  m.chapter(
    'Three jobs in turn',
    'A Geneva drive moves the table one step and holds it still. Meanwhile a slider pushes, and a cam stamps.',
  );
  const geneva = m.link('geneva', [0, 0], [120, 0], 'Table drive');
  m.name(m.arborOf(geneva, 'outId'), 'Table shaft');
  m.set(geneva, { 'Steps in one turn': 6 });
  m.set(m.tool('slider', 0, 0, 'Pusher'), { Direction: 270 });
  m.set(m.tool('cam', 0, 0, 'Stamp'), { 'Side the rod is on': 180 });
  m.chapter(
    'Bridge, motor and table',
    'The bridge holds the upper ends. Then the motor and the table go on.',
  );
  m.bridge('Bridge', [0, 0], [120, 0]);
  m.set(m.tool('motor', ...m.at(worm), 'Motor'), { 'Speed without load': 1450 });
  m.set(m.tool('flywheel', 120, 0, 'Table'), { Radius: 70, Width: 8 });
  return m;
}

import type { Held } from '../../build';
import { Maker } from '../maker';
import { PINION } from './watches';

const THICK = { width: 9, material: 'steel' } as const;

/** The three bridges of the first two watches, and those of the lever and the balance. */
function bridges(m: Maker, barrel: string, train: [number, number][], last: string) {
  m.chapter(
    'The bridges',
    'An arbor has to be held at both ends. The main plate has the lower ends, and the bridges take the upper ones.',
  );
  m.bridge('Barrel bridge', m.at(barrel));
  m.bridge('Train bridge', ...train);
  m.bridge('Escape bridge', m.at(last));
  m.bridge('Lever bridge', m.staff('Lever'));
  m.bridge('Balance cock', m.staff('Balance'));
}

/** Slim bridges, and the dial on the side of the wheels. */
function opens(m: Maker, plate?: string) {
  m.chapter(
    'Let the wheels be seen',
    plate
      ? 'Click an empty spot, so that the panel shows the whole design. "Open frame" there makes a slim arm of every bridge. The main plate is made solid again, as a calm ground behind the wheels.'
      : 'Click an empty spot, so that the panel shows the whole design. "Open frame" there turns the plate into bars, and every bridge into a slim arm.',
  );
  m.heldBy('frame');
  if (plate) m.set(plate, { 'Built as': 'plates', Material: 'nickel' });
  m.chapter(
    'The dial over the wheels',
    'Most watches have the dial behind the plate, away from the wheels. Here it goes over them, so that you see both at once.',
  );
  m.face('over');
}

function cased(m: Maker, style: 'pocket' | 'wrist') {
  m.chapter(
    'The case',
    style === 'pocket'
      ? 'A ring of brass holds the movement and the dial. The bow at the top is for the chain.'
      : 'A ring of brass holds the movement and the dial. Its four lugs take the strap.',
  );
  m.case(style);
  m.chapter('Stand it up', '"On a base" puts a round slab and a single leg under the case.');
  m.seat('base');
}
const named = (name: string, held: Held) => (held === 'frame' ? name : `${name} with plates`);

export function pocketWatch(held: Held = 'frame'): Maker {
  const open = held === 'frame';
  const m = new Maker('watch', named('Vintage pocket watch', held), 25);
  m.chapter('The main plate', 'Everything stands on it. It is 38 mm across, for a watch in a pocket.');
  const plate = m.round(19);
  m.chapter(
    'The power',
    'A mainspring sits coiled inside a barrel. Its wheel has 80 teeth and turns a pinion of 10, so one turn of the barrel gives eight turns in the centre.',
  );
  const pinion = m.gear({ teeth: 10, module: 0.2, ...PINION }, 0, 0, ['Centre pinion', 'Centre arbor']);
  const barrel = m.beside(pinion, 122, { teeth: 80 }, ['Barrel', 'Barrel arbor']);
  m.tool('spring', ...m.at(barrel));
  m.chapter(
    'The going train',
    'Each wheel turns the pinion of the next one, and every step is faster. The centre goes round once an hour, the fourth arbor once a minute.',
  );
  m.free();
  const wheel = m.gear({ teeth: 80, module: 0.17 }, 0, 0, 'Centre wheel');
  const third = m.beside(wheel, 228.5, { teeth: 10, ...PINION }, ['Third pinion', 'Third arbor']);
  const thirdWheel = m.gear({ teeth: 75, module: 0.15 }, ...m.at(third), 'Third wheel');
  const fourth = m.beside(thirdWheel, 322.6, { teeth: 10, ...PINION }, ['Fourth pinion', 'Fourth arbor']);
  const fourthWheel = m.gear({ teeth: 80, module: 0.14 }, ...m.at(fourth), 'Fourth wheel');
  m.chapter(
    'The heartbeat',
    'The escapement lets the train go one tooth at a time. The balance swings above the other wheels, where it can be seen.',
  );
  const last = m.beside(fourthWheel, 14, { teeth: 8, ...PINION }, ['Escape pinion', 'Escape arbor']);
  m.set(m.tool('escapement', ...m.at(last)), {
    'Escape wheel radius': 3.1,
    'Direction to the lever': 62,
    'Direction to the balance': 62,
    'Balance radius': 4.8,
    'Balance height': 4.4,
  });
  bridges(m, barrel, [[0, 0], m.at(third), m.at(fourth)], last);
  if (open) opens(m, plate);
  m.chapter(
    'Hands and dial',
    'The minute hand rides on the centre arbor, and the small seconds hand on the fourth one, at six.',
  );
  m.free();
  m.tool('hands', 0, 0);
  if (open) m.set(m.dial(), { 'Built as': 'frame', Hours: 'roman' });
  m.free();
  m.tool('seconds', ...m.at(fourth));
  if (open) cased(m, 'pocket');
  return m;
}

export function automaticWristwatch(held: Held = 'frame'): Maker {
  const open = held === 'frame';
  const m = new Maker('watch', named('Automatic wristwatch', held), 25);
  m.chapter('The main plate', 'Everything stands on it. It is 38 mm across.');
  m.round(19);
  m.chapter(
    'Two arbors in the middle',
    'The seconds hand will sit in the centre, together with the minute hand. So one arbor is hollow, and the other one turns inside it.',
  );
  const inner = m.arbor(0, 0, 'Fourth arbor');
  const hollow = m.arbor(0, 0, 'Centre arbor');
  m.set(hollow, { 'Held by': 'sleeve', Diameter: 0.7 });
  m.chapter(
    'The power',
    'A mainspring sits coiled inside a barrel. One turn of the barrel gives eight turns of the hollow arbor.',
  );
  const pinion = m.gearOn(hollow, { teeth: 10, module: 0.2, ...PINION }, 'Centre pinion');
  const barrel = m.beside(pinion, 100, { teeth: 80 }, ['Barrel', 'Barrel arbor']);
  const spring = m.tool('spring', ...m.at(barrel));
  m.set(spring, { 'Torque when wound': 9 });
  m.chapter(
    'Out to the third arbor and back',
    'The third wheel brings the motion back to the middle, where the inner arbor now goes round once a minute.',
  );
  const wheel = m.gearOn(hollow, { teeth: 80, module: 0.17 }, 'Centre wheel');
  const third = m.beside(wheel, 205, { teeth: 10, ...PINION }, ['Third pinion', 'Third arbor']);
  const thirdWheel = m.gear({ teeth: 75, module: 0.18 }, ...m.at(third), 'Third wheel');
  m.set(thirdWheel, { 'Height of its middle': 4.7 });
  m.gearOn(inner, { teeth: 10, module: 0.18, ...PINION }, 'Fourth pinion');
  m.gearOn(inner, { teeth: 96, module: 0.14 }, 'Fourth wheel');
  m.chapter(
    'The heartbeat',
    'This escape wheel has 20 teeth, and the balance ticks eight times a second. That makes the seconds hand almost glide.',
  );
  const last = m.gear({ teeth: 8, module: 0.14, match: false, ...PINION }, 5.41, -4.87, [
    'Escape pinion',
    'Escape arbor',
  ]);
  m.direct(last, 318);
  m.set(m.tool('escapement', ...m.at(last)), {
    'Escape wheel teeth': 20,
    'Escape wheel radius': 2.9,
    'Direction to the lever': 30,
    'Direction to the balance': 80,
    'Beats per hour': 28800,
    'Balance radius': 4,
  });
  bridges(m, barrel, [[0, 0], m.at(third)], last);
  if (open) opens(m);
  m.chapter(
    'Three hands and a rotor',
    'The hands go on the front. On the back a half disc swings with the arm of whoever wears the watch, and winds the spring.',
  );
  m.on('hands', hollow);
  if (open) m.set(m.dial(), { 'Built as': 'frame' });
  m.on('seconds', inner);
  m.on('rotor', inner);
  if (open) cased(m, 'wrist');
  return m;
}

export function pendulumClock(held: Held = 'frame'): Maker {
  const open = held === 'frame';
  const m = new Maker('clock', named('Pendulum wall clock', held), 4);
  m.chapter('The back plate', 'A clock stands between two plates. This is the one behind the wheels.');
  const back = m.round(110, 'Back plate');
  m.chapter(
    'The great wheel',
    'A weight will hang on it. It has 96 teeth and drives a pinion of 8, so it turns only twice a day.',
  );
  const pinion = m.gear({ teeth: 8, module: 1, ...THICK }, 0, 0, ['Centre pinion', 'Centre arbor']);
  const great = m.beside(pinion, 196, { teeth: 96 }, ['Great wheel', 'Great arbor']);
  m.chapter(
    'The going train',
    'Two more pairs of wheels bring the slow power up to the speed of the escape wheel.',
  );
  m.free();
  const wheel = m.gear({ teeth: 96, module: 0.8 }, 0, 0, 'Centre wheel');
  const third = m.beside(wheel, 60.4, { teeth: 8, ...THICK }, ['Third pinion', 'Third arbor']);
  const thirdWheel = m.gear({ teeth: 80, module: 0.7 }, ...m.at(third), 'Third wheel');
  const last = m.beside(thirdWheel, 131.9, { teeth: 8, ...THICK }, ['Escape pinion', 'Escape arbor']);
  m.chapter(
    'Pendulum and weight',
    'A pendulum of 25 cm ticks twice a second, and a falling weight of 0.7 kg keeps it going.',
  );
  m.set(m.tool('escapement', ...m.at(last)), { 'Pendulum length': 248.4 });
  m.set(m.tool('weight', ...m.at(great)), { Mass: 0.7 });
  m.chapter('The front plate', 'It holds the other end of every arbor.');
  const front = m.round(110, 'Front plate');
  if (open) {
    m.chapter(
      'Let the wheels be seen',
      'Click an empty spot, so that the panel shows the whole design. "Open frame" there turns both plates into bars, which hold the same arbors.',
    );
    m.heldBy('frame');
    m.set(back, { Material: 'steel' });
    m.set(front, { Material: 'steel', 'Width of the bars': 6 });
  }
  m.chapter(
    'Hands and dial',
    'The minute hand goes round once an hour, and two pairs of wheels slow down the hour hand.',
  );
  m.free();
  m.tool('hands', 0, 0);
  if (open) {
    m.set(m.dial(), { 'Built as': 'frame' });
    m.chapter('Stand it up', '"On a base" puts a board behind the clock, and a round slab under it.');
    m.seat('base');
  }
  return m;
}

/** Bars instead of a plate, and how slim they are. */
function bars(m: Maker, side: 'back' | 'front', width: number, height: number, x = 0, y = 0) {
  const id = m.frame(width, height, side === 'back' ? 'Back frame' : 'Front frame', x, y);
  m.set(id, side === 'back' ? { Thickness: 8 } : { Thickness: 5, 'Width of the bars': 7 });
}

function stand(m: Maker, legs: string) {
  m.chapter(
    'Stand it up',
    `Click an empty spot, so that the panel shows the whole design. "On a base" there puts a slab and ${legs} under it.`,
  );
  m.seat('base');
}

export function reductionGearbox(held: Held = 'frame'): Maker {
  const open = held === 'frame';
  const m = new Maker('machine', open ? 'Reduction gearbox' : 'Reduction gearbox with plates', 2);
  if (open) {
    m.chapter(
      'The back frame',
      'An open frame holds the shafts with bars instead of a solid plate. It has nothing to hold yet, so it is empty. The bars come by themselves, one by one, with the shafts.',
    );
    bars(m, 'back', 610, 300, 145, -10);
  } else {
    m.chapter('The back plate', 'All four shafts will stand between two plates.');
    m.rect(610, 300, 'Back plate', 145, -10);
  }
  m.chapter(
    'Three pairs of gears',
    'In each pair a small gear turns a large one, which is slower and stronger: 4 to 1, 4 to 1 again, and 3.75 to 1. Together that is 60 to 1.',
  );
  const one = m.gear({ teeth: 34, module: 1, width: 14, material: 'steel' }, 0, 0, [
    'Motor pinion',
    'Motor shaft',
  ]);
  const two = m.beside(one, 330, { teeth: 136, width: 12, material: 'titanium' }, [
    'First wheel',
    'Second shaft',
  ]);
  const three = m.gear(
    { teeth: 30, module: 1.5, width: 18, material: 'steel' },
    ...m.at(two),
    'Second pinion',
  );
  const four = m.beside(three, 35, { teeth: 120, width: 16, material: 'brass' }, [
    'Second wheel',
    'Third shaft',
  ]);
  m.gear({ teeth: 40, module: 1.5, width: 20, material: 'steel' }, ...m.at(four), 'Third pinion');
  const six = m.gear({ teeth: 150, module: 1.5, width: 18, material: 'bronze' }, 299.7, -26.7, [
    'Output wheel',
    'Output shaft',
  ]);
  m.direct(six, 340);
  m.chapter(open ? 'The front frame' : 'The front plate', 'It holds the other end of every shaft.');
  if (open) bars(m, 'front', 610, 300, 145, -10);
  else m.rect(610, 300, 'Front plate', 145, -10);
  m.chapter(
    'Motor and load',
    'The motor is fast and weak. The load needs 18 N·m, which is more than the motor could ever turn by itself.',
  );
  m.free();
  m.set(m.tool('motor', 0, 0), { 'Torque when held still': 1.2, 'Speed without load': 6000 });
  m.free();
  m.set(m.tool('brake', ...m.at(six)), { 'Torque it needs': 18 });
  if (open) stand(m, 'two legs');
  return m;
}

export function planetaryGearhead(held: Held = 'frame'): Maker {
  const open = held === 'frame';
  const m = new Maker('machine', open ? 'Planetary gearhead' : 'Planetary gearhead with plates', 3);
  if (open) {
    m.chapter('The back frame', 'Everything sits on one line, so a few short bars are enough to hold it.');
    bars(m, 'back', 160, 160);
  } else {
    m.chapter('The housing', 'Everything sits on one line, so the box can be round and small.');
    m.round(80, 'Housing');
  }
  const input = m.arbor(0, 0, 'Motor shaft');
  const stage = (arbor: string, name: string) => {
    const id = m.on('planetary', arbor, name);
    m.set(id, { 'Sun teeth': 20, 'Planet teeth': 25, Module: 1.5, Width: 16 });
    return m.arborOf(id, 'outId');
  };
  m.chapter(
    'The first ring of planets',
    'The sun in the middle drives three planets inside a ring that stands still. The planets carry the next shaft round, 4.5 times slower.',
  );
  const between = stage(input, 'Planetary 1');
  m.chapter('The second ring', 'The same once more, on the slow shaft. Together they make 20.25 to 1.');
  const output = stage(between, 'Planetary 2');
  m.name(output, 'Output shaft');
  if (open) {
    m.chapter('The front frame', 'It holds the slow shaft.');
    bars(m, 'front', 160, 160);
  } else {
    m.chapter('The cover', 'It closes the box and holds the slow shaft.');
    m.round(80, 'Cover');
  }
  m.chapter('Motor and load', 'The motor goes on one end, and a load on the other.');
  m.set(m.on('motor', input), { 'Torque when held still': 1.2, 'Speed without load': 6000 });
  m.set(m.on('brake', output), { 'Torque it needs': 5.9 });
  if (open) stand(m, 'a leg');
  return m;
}

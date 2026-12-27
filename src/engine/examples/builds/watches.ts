import { Maker } from '../maker';

/** Pinions are cut from steel, and long enough for the wheel above or below them. */
export const PINION = { width: 0.8, material: 'steel' } as const;

/** Directions of the train on the main plate, degrees. */
interface Layout {
  barrel: number;
  /** From the centre to the third arbor, and on to the fourth. */
  way: [number, number];
}

/** Plate, barrel and wheels up to the arbor that turns once a minute. */
function going(name: string, { barrel: at, way }: Layout, module = 0.1) {
  const m = new Maker('watch', name, 25);
  m.chapter('The main plate', 'Everything stands on it. It is 30 mm across, as in a watch for the wrist.');
  m.round(15);
  m.chapter(
    'The power',
    'A mainspring sits coiled inside a barrel. Its wheel has 80 teeth and turns a pinion of 10, so one turn of the barrel gives eight turns in the centre.',
  );
  const centre = m.gear({ teeth: 10, module: 0.16, ...PINION }, 0, 0, ['Centre pinion', 'Centre arbor']);
  const barrel = m.beside(centre, at, { teeth: 80 }, ['Barrel wheel', 'Barrel arbor']);
  const spring = m.tool('spring', ...m.at(barrel));
  m.chapter(
    'The going train',
    'Each wheel turns the pinion of the next one, and every step is faster. The centre goes round once an hour, the fourth arbor once a minute.',
  );
  m.free();
  const wheel = m.gear({ teeth: 80, module: 0.11 }, 0, 0, 'Centre wheel');
  const third = m.beside(wheel, way[0], { teeth: 10, ...PINION }, ['Third pinion', 'Third arbor']);
  const thirdWheel = m.gear({ teeth: 75, module }, ...m.at(third), 'Third wheel');
  const fourth = m.beside(thirdWheel, way[1], { teeth: 10, ...PINION }, ['Fourth pinion', 'Fourth arbor']);
  return { m, barrel, spring, third, fourth };
}

/** The escape wheel, the balance and the bridges. */
function beating(
  made: ReturnType<typeof going>,
  way: number,
  wheel: { teeth: number; module: number },
  thin = true,
) {
  const { m, barrel, third, fourth } = made;
  const fourthWheel = m.gear(wheel, ...m.at(fourth), 'Fourth wheel');
  m.chapter(
    'The heartbeat',
    'The escapement lets the train go one tooth at a time, and the swinging balance says when. This is what makes it tick.',
  );
  const last = m.beside(fourthWheel, way, { teeth: 8, ...PINION }, ['Escape pinion', 'Escape arbor']);
  if (thin) m.set(m.arborOf(last), { Diameter: 0.3 });
  const escapement = m.tool('escapement', ...m.at(last));
  return { ...made, last, escapement, barrel, third };
}

function bridges({ m, barrel, third, fourth, last }: ReturnType<typeof beating>) {
  m.chapter(
    'The bridges',
    'An arbor has to be held at both ends. The main plate has the lower ends, and the bridges take the upper ones.',
  );
  m.bridge('Barrel bridge', m.at(barrel));
  m.bridge('Train bridge', [0, 0], m.at(third), m.at(fourth));
  m.bridge('Escape bridge', m.at(last));
  m.bridge('Lever bridge', m.staff('Lever'));
  m.bridge('Balance cock', m.staff('Balance'));
}

function hands(m: Maker) {
  m.chapter(
    'Hands and dial',
    'The minute hand rides on the centre arbor. Two pairs of small wheels turn the hour hand twelve times slower.',
  );
  m.free();
  m.tool('hands', 0, 0);
  m.free();
}

export function handWatch(): Maker {
  const made = beating(
    going('Hand-wound watch', { barrel: 125, way: [10, 262] }),
    235,
    {
      ...{ teeth: 80, module: 0.09 },
    },
    false,
  );
  bridges(made);
  hands(made.m);
  return made.m;
}

/** A whole movement with its hands, and a small seconds hand unless it is in the way. */
export function movement(
  name: string,
  way: [number, number, number],
  pace: { teeth: number; module: number; beats?: number; torque?: number },
  seconds = true,
) {
  const { teeth, module, beats, torque } = pace;
  const made = beating(going(name, { barrel: 125, way: [way[0], way[1]] }), way[2], { teeth, module });
  const { m, escapement, spring, fourth } = made;
  if (beats) m.set(escapement, { 'Beats per hour': beats });
  if (torque) m.set(spring, { 'Torque when wound': torque });
  bridges(made);
  hands(m);
  if (seconds) {
    m.tool('seconds', ...m.at(fourth));
    m.free();
  }
  return made;
}

export function automatic(): Maker {
  const { m, barrel } = movement('Automatic watch with a date', [302, 231, 170], {
    ...{ teeth: 96, module: 0.08, beats: 21600, torque: 7 },
  });
  m.chapter(
    'Date and rotor',
    'The date jumps at midnight. Behind the movement a half disc swings with the arm of whoever wears it, and winds the spring.',
  );
  m.set(m.tool('date', 0, 0), { Day: 25 });
  m.tool('crown', ...m.at(barrel));
  m.free();
  m.tool('rotor', 0, 0);
  return m;
}

export function moonWatch(): Maker {
  const { m, barrel } = movement('Moon phase watch', [32, 328, 250], { teeth: 80, module: 0.09 });
  m.chapter(
    'Moon and power reserve',
    'The disc of the moon goes round in two months of 29 and a half days. A small hand shows how long the spring will last.',
  );
  m.tool('moon', 0, 0);
  m.free();
  m.tool('reserve', 0, 8, [undefined, 'Reserve arbor']);
  m.tool('crown', ...m.at(barrel));
  return m;
}

/** Barrel at twelve, and at six the escapement in its cage. */
export function tourbillon(): Maker {
  const { m, barrel, third, fourth } = going('Tourbillon', { barrel: 90, way: [299, 242] }, 0.12);
  m.chapter(
    'The tourbillon',
    'The whole escapement rides in a cage that turns once a minute, so that no position of the watch can disturb it for long.',
  );
  m.name(m.arborOf(fourth), 'Cage arbor');
  m.tool('tourbillon', ...m.at(fourth));
  m.chapter('The bridges', 'They hold the upper ends of the barrel and of the train.');
  m.bridge('Barrel bridge', m.at(barrel));
  m.bridge('Train bridge', [0, 0], m.at(third));
  hands(m);
  m.tool('crown', ...m.at(barrel));
  return m;
}

import { Maker } from '../maker';

const THICK = { width: 9, material: 'steel' } as const;

/** Where the wheels of a clock stand, and how large they are. */
interface Plan {
  radius: number;
  /** The first wheel, which the weight or the spring turns. */
  great: { name: string; arbor: string; degrees: number };
  way: [number, number];
  third: { teeth: number; module: number };
  spring?: boolean;
}

/** The back plate and the wheels, up to the arbor of the escapement. */
function going(name: string, { radius, great, way, third, spring }: Plan) {
  const m = new Maker('clock', name, 4);
  m.chapter('The back plate', 'A clock stands between two plates. This is the one behind the wheels.');
  m.round(radius, 'Back plate');
  m.chapter(
    'The power',
    spring
      ? 'A mainspring in its barrel turns the first wheel. It has 96 teeth and drives a pinion of 8.'
      : 'A weight will hang on the great wheel. It has 96 teeth and drives a pinion of 8, so it turns only twice a day.',
  );
  const pinion = m.gear({ teeth: 8, module: 1, ...THICK }, 0, 0, ['Centre pinion', 'Centre arbor']);
  const first = m.beside(pinion, great.degrees, { teeth: 96 }, [great.name, great.arbor]);
  if (spring) m.tool('spring', ...m.at(first));
  m.chapter(
    'The going train',
    'Two more pairs of wheels bring the slow power up to the speed of the escape wheel.',
  );
  m.free();
  const wheel = m.gear({ teeth: 96, module: 0.8 }, 0, 0, 'Centre wheel');
  const next = m.beside(wheel, way[0], { teeth: 8, ...THICK }, ['Third pinion', 'Third arbor']);
  const thirdWheel = m.gear(third, ...m.at(next), 'Third wheel');
  const last = m.beside(thirdWheel, way[1], { teeth: 8, ...THICK }, ['Escape pinion', 'Escape arbor']);
  return { m, first, last };
}

function front(m: Maker, radius: number) {
  m.chapter('The front plate', 'It holds the other end of every arbor.');
  m.round(radius, 'Front plate');
  m.chapter(
    'Hands and dial',
    'The minute hand goes round once an hour, and two pairs of wheels slow down the hour hand.',
  );
  m.free();
  m.tool('hands', 0, 0);
  m.free();
}

function wall(name: string): Maker {
  const { m, first, last } = going(name, {
    ...{ radius: 90, way: [60, 155], third: { teeth: 80, module: 0.7 } },
    great: { name: 'Great wheel', arbor: 'Great arbor', degrees: 200 },
  });
  m.chapter(
    'Pendulum and weight',
    'A pendulum of one metre swings once a second, and a falling weight keeps it going.',
  );
  m.tool('escapement', ...m.at(last));
  m.tool('weight', ...m.at(first));
  front(m, 90);
  return m;
}
export const wallClock = () => wall('Wall clock with a pendulum');

/** A spring clock for a shelf, with a short pendulum that beats three times a second. */
function shelfClock(name: string): Maker {
  const { m, last } = going(name, {
    ...{ radius: 102, way: [50, 165], third: { teeth: 120, module: 0.6 }, spring: true },
    great: { name: 'Barrel wheel', arbor: 'Barrel arbor', degrees: 215 },
  });
  m.chapter(
    'A short pendulum',
    'It is only 11 cm long, so that the clock fits on a shelf. It beats three times a second.',
  );
  m.set(m.tool('escapement', ...m.at(last)), { 'Pendulum length': 110.2, 'Bob radius': 18 });
  front(m, 102);
  return m;
}

export function tableClock(): Maker {
  const m = shelfClock('Table clock with a moon');
  m.chapter('Moon and date', 'Both are moved by the hour hand, a small step every day.');
  m.tool('moon', 0, 0);
  m.free();
  m.set(m.tool('date', 0, 0), { Day: 25 });
  return m;
}

export function chimingClock(): Maker {
  const m = wall('Chiming wall clock');
  m.chapter('The chimes', 'Five bells play a melody at every quarter, and then the hour is struck.');
  m.set(m.tool('strike', 0, 0), { Quarters: 'melody' });
  return m;
}

export function alarmClock(): Maker {
  const m = shelfClock('Alarm clock');
  m.chapter('The alarm', 'A red hand is set to the time. Two bells ring when the hour hand reaches it.');
  m.set(m.tool('alarm', 0, 0), { 'Goes off at, hour': 10, 'Goes off at, minute': 30 });
  return m;
}

export function secondsClock(): Maker {
  const m = new Maker('clock', 'Wall clock with a seconds hand', 4);
  m.chapter('The back plate', 'A clock stands between two plates. This is the one behind the wheels.');
  m.round(100, 'Back plate');
  m.chapter(
    'The seconds in the middle',
    'A thin rod in the centre will carry the seconds hand. Its wheel of 60 teeth goes round once a minute and lets the escapement go.',
  );
  const wheel = m.gear({ teeth: 60, module: 0.9 }, 0, 0, ['Seconds wheel', 'Seconds arbor']);
  const rod = m.arborOf(wheel);
  const last = m.beside(wheel, 90, { teeth: 30 }, ['Escape pinion', 'Escape arbor']);
  m.set(m.tool('escapement', ...m.at(last)), { 'Pendulum length': 248.13 });
  m.chapter(
    'From minutes to seconds',
    'A pipe goes around the rod and turns once an hour. Two pairs of wheels make the rod exactly 60 times faster.',
  );
  m.free();
  m.gear({ teeth: 11, module: 1, ...THICK }, 0, 0, 'Seconds pinion');
  const third = m.gear({ teeth: 66, module: 1 }, 33, -19, ['Third wheel', 'Third arbor']);
  m.direct(third, 330);
  const pipe = m.arbor(0, 0, 'Minute pipe');
  m.set(pipe, { Diameter: 4, 'Held by': 'sleeve' });
  m.gearOn(pipe, { teeth: 100, module: 0.7 }, 'Centre wheel');
  m.gear({ teeth: 10, module: 0.7, ...THICK }, ...m.at(third), 'Third pinion');
  m.chapter('The power', 'A falling weight turns the great wheel, and that one turns the pipe.');
  const centre = m.gearOn(pipe, { teeth: 12, module: 1, ...THICK }, 'Centre pinion');
  const great = m.beside(centre, 205, { teeth: 96 }, ['Great wheel', 'Great arbor']);
  m.tool('weight', ...m.at(great));
  m.chapter('The front plate', 'It holds the other end of every arbor.');
  m.round(100, 'Front plate');
  m.chapter(
    'Three hands and a dial',
    'The minute hand goes on the pipe, the hour hand on a wider pipe around it, and the seconds hand on the rod inside.',
  );
  m.on('hands', pipe);
  m.on('seconds', rod);
  return m;
}

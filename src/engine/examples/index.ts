import type { Design } from '../design';
import type { Step } from '../steps';
import * as clocks from './builds/clocks';
import * as complications from './builds/complications';
import * as firsts from './builds/first';
import * as gearboxes from './builds/gearboxes';
import * as large from './builds/large';
import * as machines from './builds/machines';
import * as sky from './builds/sky';
import * as watches from './builds/watches';
import { secondsClock, tableClock, wallClock } from './clocks';
import { alarmClock, calendarWatch, chimingClock, chronographWatch } from './complications';
import {
  automaticWristwatch,
  pendulumClock,
  planetaryGearhead,
  pocketWatch,
  reductionGearbox,
} from './first';
import { angleDrive, gearbox, planetary } from './gearboxes';
import { locomotive, steamEngine, towerClock, waterMill, windmill, windTurbine } from './large';
import { bicycle, carAxle, carGearbox, packingPress, pillarDrill } from './machines';
import type { Maker } from './maker';
import { planetarium, robotJoint } from './sky';
import { automatic, handWatch, moonWatch, tourbillon } from './watches';

export interface Example {
  id: string;
  /** One line on what is worth looking at. */
  text: string;
  /** Which of the first five it is, `src/first`. Those open in full 3D, and from there in the workshop. */
  first?: { id: string; name: string };
  /** What the picture in the gallery shows. */
  readonly design: Design;
  /** The same, built from an empty sheet with clicks and panels. The last step is what opens. */
  readonly steps: Step[];
}

/** Makes something when it is first asked for, so that a long gallery costs nothing at the start. */
function once<T>(make: () => T) {
  let made: { it: T } | undefined;
  return () => {
    made ??= { it: make() };
    return made.it;
  };
}

const example = (
  id: string,
  text: string,
  draw: () => Design,
  build: () => Maker,
  first?: Example['first'],
): Example => {
  const [design, steps] = [once(draw), once(() => build().steps)];
  return {
    ...{ id, text },
    ...(first ? { first } : {}),
    get design() {
      return design();
    },
    get steps() {
      return steps();
    },
  };
};

/** Finished designs to open and change, in the order of the gallery. */
export const EXAMPLES: Example[] = [
  example('watch', 'Mainspring, four wheels and a balance', handWatch, watches.handWatch),
  example('automatic', 'A rotor winds it, and the date jumps at midnight', automatic, watches.automatic),
  example('moon', 'Moon, small seconds and power reserve', moonWatch, watches.moonWatch),
  example('tourbillon', 'The balance turns around once a minute', tourbillon, watches.tourbillon),
  example(
    'chronograph',
    'A stopwatch with two buttons, over the wheels',
    chronographWatch,
    complications.chronographWatch,
  ),
  example(
    'calendar',
    'It knows how long every month is. Turn it over to read it',
    calendarWatch,
    complications.calendarWatch,
  ),
  example('clock', 'A falling weight and a one-second pendulum', wallClock, clocks.wallClock),
  example(
    'seconds',
    'Hours, minutes and seconds, three hands on one axis',
    secondsClock,
    clocks.secondsClock,
  ),
  example('table', 'A mainspring, a short pendulum, the moon and the date', tableClock, clocks.tableClock),
  example('chimes', 'Five bells play the quarters, then it strikes', chimingClock, clocks.chimingClock),
  example('alarm', 'Two bells ring when the red hand is reached', alarmClock, clocks.alarmClock),
  example('gearbox', 'Two helical stages, 11 to 1', gearbox, gearboxes.gearbox),
  example('angle', 'Two ways to turn a corner', angleDrive, gearboxes.angleDrive),
  example('planetary', 'Two stages on one line', planetary, gearboxes.planetary),
  example('car', 'Click a shifter to change gear while it runs', carGearbox, machines.carGearbox),
  example('axle', 'A bevel drive and a differential', carAxle, machines.carAxle),
  example('drill', 'Stepped pulleys give four speeds', pillarDrill, machines.pillarDrill),
  example('bicycle', 'A chain, and a hub that runs free', bicycle, machines.bicycle),
  example('packing', 'One shaft steps a table, pushes and stamps', packingPress, machines.packingPress),
  example('robot', 'A cup that flexes, and discs that roll on pins', robotJoint, sky.robotJoint),
  example('planetarium', 'Six planets and the Moon, at their true speeds', planetarium, sky.planetarium),
  example(
    'first-pocket',
    'Small seconds at six, and an open dial in a brass case',
    () => pocketWatch(),
    () => firsts.pocketWatch(),
    {
      id: 'pocket',
      name: 'Vintage pocket watch',
    },
  ),
  example(
    'first-wrist',
    'Seconds from the middle, and a rotor that winds it',
    () => automaticWristwatch(),
    () => firsts.automaticWristwatch(),
    { id: 'wrist', name: 'Automatic wristwatch' },
  ),
  example(
    'first-wall',
    'A falling weight and a pendulum that ticks twice a second',
    () => pendulumClock(),
    () => firsts.pendulumClock(),
    { id: 'wall', name: 'Pendulum wall clock' },
  ),
  example(
    'first-reduction',
    'Three pairs of gears, 60 to 1, in an open frame',
    reductionGearbox,
    firsts.reductionGearbox,
    { id: 'reduction', name: 'Reduction gearbox' },
  ),
  example(
    'first-planetary',
    'Two rings of planets in line, 20 to 1, in an open frame',
    planetaryGearhead,
    firsts.planetaryGearhead,
    { id: 'planetary', name: 'Planetary gearhead' },
  ),
  example(
    'pocket-plates',
    'The same watch with a closed dial behind its plate',
    () => pocketWatch('plates'),
    () => firsts.pocketWatch('plates'),
  ),
  example(
    'wrist-plates',
    'The same watch with its rotor over the bridges',
    () => automaticWristwatch('plates'),
    () => firsts.automaticWristwatch('plates'),
  ),
  example(
    'wall-plates',
    'The same clock between two solid plates, with a closed dial',
    () => pendulumClock('plates'),
    () => firsts.pendulumClock('plates'),
  ),
  example(
    'reduction-plates',
    'Three pairs of gears between two plates, 60 to 1',
    () => reductionGearbox('plates'),
    () => firsts.reductionGearbox('plates'),
  ),
  example(
    'planetary-plates',
    'Two rings of planets in a round housing, 20 to 1',
    () => planetaryGearhead('plates'),
    () => firsts.planetaryGearhead('plates'),
  ),
  example('water-mill', 'A river grinds the corn', waterMill, large.waterMill),
  example('windmill', 'Sails, wooden gears and two pairs of stones', windmill, large.windmill),
  example('steam-engine', 'Two spinning balls hold its speed', steamEngine, large.steamEngine),
  example('locomotive', 'Pistons push the wheels round, and rods join them', locomotive, large.locomotive),
  example('wind-turbine', 'From 22 turns a minute to 1,800', windTurbine, large.windTurbine),
  example('tower-clock', 'A falling weight keeps the time of a town', towerClock, large.towerClock),
];

/** One of the first five, by its name in `src/first`. */
export const firstExample = (id: string): Example | undefined => EXAMPLES.find((e) => e.first?.id === id);

import type { Design } from '../design';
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
import { steamEngine, towerClock, waterMill, windmill, windTurbine } from './large';
import { bicycle, carAxle, carGearbox, packingPress, pillarDrill } from './machines';
import { planetarium, robotJoint } from './sky';
import { automatic, handWatch, moonWatch, tourbillon } from './watches';

export interface Example {
  id: string;
  /** One line on what is worth looking at. */
  text: string;
  /** Which of the first five it is, `src/first`. Those open in full 3D, and from there in the workshop. */
  first?: { id: string; name: string };
  readonly design: Design;
}

/** Draws an example when it is first looked at, so that a long gallery costs nothing at the start. */
const example = (id: string, text: string, draw: () => Design, first?: Example['first']): Example => {
  let drawn: Design | undefined;
  return {
    id,
    text,
    ...(first ? { first } : {}),
    get design() {
      drawn ??= draw();
      return drawn;
    },
  };
};

/** Finished designs to open and change, in the order of the gallery. */
export const EXAMPLES: Example[] = [
  example('watch', 'Mainspring, four wheels and a balance', handWatch),
  example('automatic', 'A rotor winds it, and the date jumps at midnight', automatic),
  example('moon', 'Moon, small seconds and power reserve', moonWatch),
  example('tourbillon', 'The balance turns around once a minute', tourbillon),
  example('chronograph', 'A stopwatch with two buttons, over the wheels', chronographWatch),
  example('calendar', 'It knows how long every month is. Turn it over to read it', calendarWatch),
  example('clock', 'A falling weight and a one-second pendulum', wallClock),
  example('seconds', 'Hours, minutes and seconds, three hands on one axis', secondsClock),
  example('table', 'A mainspring, a short pendulum, the moon and the date', tableClock),
  example('chimes', 'Five bells play the quarters, then it strikes', chimingClock),
  example('alarm', 'Two bells ring when the red hand is reached', alarmClock),
  example('gearbox', 'Two helical stages, 11 to 1', gearbox),
  example('angle', 'Two ways to turn a corner', angleDrive),
  example('planetary', 'Two stages on one line', planetary),
  example('car', 'Click a shifter to change gear while it runs', carGearbox),
  example('axle', 'A bevel drive and a differential', carAxle),
  example('drill', 'Stepped pulleys give four speeds', pillarDrill),
  example('bicycle', 'A chain, and a hub that runs free', bicycle),
  example('packing', 'One shaft steps a table, pushes and stamps', packingPress),
  example('robot', 'A cup that flexes, and discs that roll on pins', robotJoint),
  example('planetarium', 'Six planets and the Moon, at their true speeds', planetarium),
  example('first-pocket', 'Small seconds at six, behind a gold case', pocketWatch, {
    id: 'pocket',
    name: 'Vintage pocket watch',
  }),
  example('first-wrist', 'Seconds from the middle, and a rotor that winds it', automaticWristwatch, {
    id: 'wrist',
    name: 'Automatic wristwatch',
  }),
  example('first-wall', 'A falling weight and a pendulum that ticks twice a second', pendulumClock, {
    id: 'wall',
    name: 'Pendulum wall clock',
  }),
  example('first-reduction', 'Three pairs of gears, 60 to 1', reductionGearbox, {
    id: 'reduction',
    name: 'Reduction gearbox',
  }),
  example('first-planetary', 'Two rings of planets in line, 20 to 1', planetaryGearhead, {
    id: 'planetary',
    name: 'Planetary gearhead',
  }),
  example('water-mill', 'A river grinds the corn', waterMill),
  example('windmill', 'Sails, wooden gears and two pairs of stones', windmill),
  example('steam-engine', 'Two spinning balls hold its speed', steamEngine),
  example('wind-turbine', 'From 22 turns a minute to 1,800', windTurbine),
  example('tower-clock', 'A falling weight keeps the time of a town', towerClock),
];

/** One of the first five as a design, by its name in `src/first`. */
export const firstDesign = (id: string): Design | undefined =>
  EXAMPLES.find((e) => e.first?.id === id)?.design;

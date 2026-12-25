import type { Design } from '../design';
import { tableClock, wallClock } from './clocks';
import { angleDrive, gearbox, planetary } from './gearboxes';
import { automatic, handWatch, moonWatch, tourbillon } from './watches';

export interface Example {
  id: string;
  /** One line on what is worth looking at. */
  text: string;
  readonly design: Design;
}

/** Draws an example when it is first looked at, so that a long gallery costs nothing at the start. */
const example = (id: string, text: string, draw: () => Design): Example => {
  let drawn: Design | undefined;
  return {
    id,
    text,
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
  example('clock', 'A falling weight and a one-second pendulum', wallClock),
  example('table', 'A mainspring, a short pendulum, the moon and the date', tableClock),
  example('gearbox', 'Two helical stages, 11 to 1', gearbox),
  example('angle', 'Two ways to turn a corner', angleDrive),
  example('planetary', 'Two stages on one line', planetary),
];

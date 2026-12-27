import { isLoad, isSource } from './design';
import type { Effort } from './joint';

/** Something that is tried out while a design runs, without changing the design. */
export interface Trial {
  /** How far the throttle, the valve or the sluice is open, 0 to 1. */
  power: number;
  /** How many times the load it was designed for. */
  load: number;
  /** The regulator of a watch or clock, seconds a day. */
  trim: number;
}
export const AS_DRAWN: Trial = { power: 1, load: 1, trim: 0 };

/** Below this a source is off, and only holds back what turns it. */
const OFF = 1e-3;

/**
 * An effort that follows what is tried out. With less power a source turns slower without a load and pulls less
 * when it is held, both in the same share, as a motor does at a lower voltage.
 */
export function tried(effort: Effort, trial: () => Trial): Effort {
  const { part } = effort;
  if (part && isSource(part))
    return {
      ...effort,
      at: (speed, angle) => {
        const { power } = trial();
        if (power === 1) return effort.at(speed, angle);
        if (power < OFF) {
          const [, slope] = effort.at(0, angle);
          return [slope * speed, slope];
        }
        const [torque, slope] = effort.at(speed / power, angle);
        return [torque * power, slope];
      },
      get knee() {
        return effort.knee === undefined ? undefined : effort.knee * trial().power;
      },
    };
  if (part && isLoad(part))
    return {
      ...effort,
      at: (speed, angle) => {
        const { load } = trial();
        const [torque, slope] = effort.at(speed, angle);
        return load === 1 ? [torque, slope] : [torque * load, slope * load];
      },
    };
  return effort;
}

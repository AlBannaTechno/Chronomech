import { type Effort, friction } from '../joint';

const TAU = Math.PI * 2;

/** A place on a straight path, mm, and how it changes with the angle of the shaft, once and twice, per radian. */
export interface Stroke {
  x: number;
  dx: number;
  ddx: number;
}

/** Something that a turning shaft pushes back and forth. */
export interface Stroking {
  body: string;
  /** Place at an angle of the body, radians. */
  law: (angle: number) => Stroke;
  /** kg */
  mass: number;
  /** Force against the motion, N, on the way out and on the way back. */
  out: number;
  back: number;
  /** Force that always pushes it back, such as a spring or its own weight, N. */
  push?: number;
  /** Speed of the body below which it can stand still, rad/s. */
  near: number;
}

/**
 * What it does to the shaft. The work goes into the load, and what it takes to speed the mass up comes back
 * when it slows down.
 */
export function strokeEffort(s: Stroking): Pick<Effort, 'terms' | 'at' | 'knee' | 'stands' | 'swing'> {
  const { law, out, back, push = 0, near } = s;
  const drag = (speed: number, dx: number) =>
    friction(((dx * speed >= 0 ? out : back) * Math.abs(dx)) / 1000 || 1e-12, near)(speed, null);
  const mean = averageOf(s);
  return {
    ...{ terms: [{ body: s.body, k: 1 }], knee: 0, stands: true },
    at: (speed, angle) => {
      if (angle === null) return friction(mean || 1e-12, near)(speed, null);
      const { dx } = law(angle);
      const [torque, slope] = drag(speed, dx);
      return [torque - (push * dx) / 1000, slope];
    },
    swing: (angle) => {
      const { dx, ddx } = law(angle);
      return [(s.mass * dx * dx) / 1e6, (2 * s.mass * dx * ddx) / 1e6];
    },
  };
}

const COUNT = 180;
const around = (law: Stroking['law']) => Array.from({ length: COUNT }, (_, i) => law((i / COUNT) * TAU));

/** Torque that the load needs over a whole turn, on average, N·m. */
export const averageOf = ({ law, out, back }: Pick<Stroking, 'law' | 'out' | 'back'>) =>
  around(law).reduce((sum, { dx }) => sum + (dx > 0 ? out * dx : -back * dx), 0) / COUNT / 1000;

/** The largest torque that it asks for on the way, N·m, when it turns slowly. */
export const peakOf = ({ law, out, back, push = 0 }: Pick<Stroking, 'law' | 'out' | 'back' | 'push'>) =>
  Math.max(...around(law).map(({ dx }) => ((dx > 0 ? out + push : back - push) * Math.abs(dx)) / 1000));

/** Largest acceleration back towards the shaft, mm per rad². */
export const pullOf = (law: Stroking['law']) => Math.max(...around(law).map(({ ddx }) => -ddx));

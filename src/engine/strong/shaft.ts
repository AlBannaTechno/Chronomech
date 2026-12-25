import { cyclesAt, type Fatigue, type Strong } from './metals';

/** A force from the side on a round rod, N, and the couple of a push along it that acts beside its middle, N·mm. */
export interface Push {
  /** Along the rod, mm. */
  at: number;
  x: number;
  y: number;
  turnX?: number;
  turnY?: number;
}
/** Something that turns the rod or holds it back, N·m with its sign. */
export interface Twist {
  at: number;
  torque: number;
}

export interface Bent {
  /** Force on the first and the last bearing, N. The second one is left out when both are the same. */
  near: number;
  far?: number;
  /** Largest bending moment, N·mm, the torque where the metal is strained most, N·mm, and that place. */
  moment: number;
  torque: number;
  /** Bending and twisting together, MPa, without any notch. */
  stress: number;
  /** Most that it gives way, mm, and that one end turns against the other, degrees. */
  bend: number;
  twist: number;
}

const DEG = 180 / Math.PI;

/** Torque in the rod just after a place, N·m. */
const torqueAt = (twists: Twist[], z: number) =>
  twists.reduce((sum, t) => sum + (t.at <= z ? t.torque : 0), 0);

/** A round rod on two bearings, or held at one place, with forces from the side. Lengths in mm. */
export function bentRod(
  pushes: Push[],
  twists: Twist[],
  held: readonly number[],
  diameter: number,
  { young, poisson }: Pick<Strong, 'young' | 'poisson'>,
): Bent | null {
  const sorted = [...held].sort((a, b) => a - b);
  const [first, last] = [sorted[0], sorted.at(-1)];
  if (first === undefined || last === undefined || pushes.length + twists.length === 0) return null;
  const stiff = (young * Math.PI * diameter ** 4) / 64;
  const span = last - first;
  const inPlane = (axis: 'x' | 'y') => {
    const loads = pushes.map((p) => ({
      ...{ at: p.at, f: p[axis], c: (axis === 'x' ? p.turnX : p.turnY) ?? 0 },
    }));
    const sum = loads.reduce((s, l) => s + l.f, 0);
    if (span < 1e-6) {
      // Fixed in one place: every load bends all that lies between it and that place.
      const moment = (z: number) =>
        loads.reduce((s, l) => {
          const beyond = z >= first ? l.at > z : l.at < z;
          return beyond ? s + l.f * (l.at - z) - l.c : s;
        }, 0);
      const bend = () =>
        loads.reduce((s, l) => {
          const arm = Math.abs(l.at - first);
          return s + (Math.abs(l.f) * arm ** 3) / (3 * stiff) + (Math.abs(l.c) * arm ** 2) / (2 * stiff);
        }, 0);
      return { near: -sum, far: 0, moment, bend };
    }
    const far = -loads.reduce((s, l) => s + l.f * (l.at - first) - l.c, 0) / span;
    const near = -sum - far;
    const forces = [...loads, { at: first, f: near, c: 0 }, { at: last, f: far, c: 0 }];
    const moment = (z: number) =>
      forces.reduce((s, l) => s + l.f * Math.max(0, z - l.at) + (z >= l.at ? l.c : 0), 0);
    // Twice the integral of the moment, with no movement in either bearing.
    const raw = (z: number) =>
      forces.reduce((s, l) => {
        const arm = Math.max(0, z - l.at);
        return s + (l.f * arm ** 3) / 6 + (l.c * arm ** 2) / 2;
      }, 0);
    const [r0, r1] = [raw(first), raw(last)];
    return {
      ...{ far, near, moment },
      bend: (z: number) => (raw(z) - r0 - ((r1 - r0) * (z - first)) / span) / stiff,
    };
  };
  const [x, y] = [inPlane('x'), inPlane('y')];
  const own = [first, last, ...pushes.map((p) => p.at), ...twists.map((t) => t.at)];
  const [low, high] = [Math.min(...own), Math.max(...own)];
  // Just before and just after a place, because a couple or a torque makes a step there.
  const hair = Math.max(1e-9, (high - low) * 1e-7);
  const steps = Array.from({ length: 21 }, (_, i) => low + ((high - low) * i) / 20);
  const places = [...own.flatMap((z) => [z - hair, z, z + hair]), ...steps];
  // A free end past the last force swings out further, but nothing there minds.
  const loaded = [first, last, ...pushes.map((p) => p.at)];
  const [from, to] = [Math.min(...loaded), Math.max(...loaded)];
  const carried = [...loaded, ...Array.from({ length: 21 }, (_, i) => from + ((to - from) * i) / 20)];
  const wall = (Math.PI * diameter ** 3) / 32;
  let worst = { moment: 0, torque: 0, stress: 0 };
  for (const z of places) {
    const moment = Math.hypot(x.moment(z), y.moment(z));
    const torque = Math.abs(torqueAt(twists, z)) * 1000;
    const stress = Math.sqrt((moment / wall) ** 2 + 3 * (torque / (2 * wall)) ** 2);
    if (stress > worst.stress) worst = { moment, torque, stress };
  }
  const turns = [...twists].sort((a, b) => a.at - b.at);
  const gives = young / (2 * (1 + poisson));
  const twist = turns.slice(1).reduce((sum, t, i) => {
    const before = turns[i] as Twist;
    const torque = torqueAt(turns, before.at) * 1000;
    return sum + (torque * (t.at - before.at)) / (gives * ((Math.PI * diameter ** 4) / 32));
  }, 0);
  return {
    ...worst,
    near: Math.hypot(x.near, y.near),
    ...(span < 1e-6 ? {} : { far: Math.hypot(x.far, y.far) }),
    bend: Math.max(...carried.map((z) => Math.hypot(x.bend(z), y.bend(z)))),
    twist: Math.abs(twist) * DEG,
  };
}

/** Notches where a gear or a bearing sits against a rounded shoulder, Shigley table 7-1. */
export const SEAT = { bends: 1.7, twists: 1.5 };

/** Bending that a turning rod bears for ever, MPa, after Marin (Shigley 6-7), so that 99 of 100 last. */
export function enduring(tensile: number, diameter: number, ground = false): number {
  const test = Math.min(700, 0.5 * tensile);
  const skin = Math.min(1, ground ? 1.58 * tensile ** -0.085 : 4.51 * tensile ** -0.265);
  const size =
    diameter < 2.79
      ? 1
      : diameter <= 51
        ? 1.24 * diameter ** -0.107
        : 1.51 * Math.min(254, diameter) ** -0.157;
  return test * skin * size * 0.814;
}

/**
 * How many times too strong a turning rod is, and the turns that it lasts. The bending goes to and fro with
 * each turn while the torque stays, by Goodman's line. `to` is the share of the torque that comes and goes.
 * A `ground` rod, as in a watch, has a finer skin than one from the lathe.
 */
export function rodLife(
  { moment, torque }: { moment: number; torque: number },
  diameter: number,
  { tensile, yields }: Pick<Strong, 'tensile' | 'yields'>,
  { notch = SEAT, turning = true, to = 0, ground = false } = {},
): { fatigue: number; yielding: number; turns: number } {
  const wall = (Math.PI * diameter ** 3) / 32;
  const [bent, twisted] = [(notch.bends * moment) / wall, (notch.twists * torque) / (2 * wall)];
  const yielding = yields / Math.max(1e-300, Math.sqrt(bent ** 2 + 3 * twisted ** 2));
  const swing = Math.sqrt((turning ? bent : 0) ** 2 + 3 * (twisted * to) ** 2);
  const steady = Math.sqrt((turning ? 0 : bent) ** 2 + 3 * (twisted * (1 - to)) ** 2);
  const limit = enduring(tensile, diameter, ground);
  const fatigue = 1 / Math.max(1e-300, swing / limit + steady / tensile);
  // From nine tenths of the strength at a thousand turns down to the limit at a million.
  const start = 0.9 * tensile;
  const curve: Fatigue = {
    ...{ limit, knee: 1e6, after: 50, most: start / limit },
    slope: 3 / Math.log10(start / limit),
  };
  const alone = steady >= tensile ? 1 / 0 : swing / (1 - steady / tensile);
  // Steel that is spared below its limit never tires.
  const turns = alone <= limit ? 1 / 0 : cyclesAt(curve, alone);
  return { fatigue, yielding, turns: yielding < 1 ? 0 : turns };
}

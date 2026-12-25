import type { MaterialId } from '../design';
import { cyclesAt, STRONG, stressFor } from './metals';

/**
 * Strength of two gears that mesh, after ISO 6336 (bending at the foot, method B) and AGMA 2001 (pressure on
 * the faces, dynamic and load distribution factors), with what they need of measured tooth errors left out.
 */

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** Sizes of the usual cutter in modules: height of the tooth above and below the pitch line, and its tip. */
const CUTTER = { up: 1, down: 1.25, tip: 0.38 };
/** Teeth of a watch, in modules, as `gear.ts` draws them. */
const WATCH = {
  wheel: { up: 1.3, down: 1.57, thick: 1.52 },
  pinion: { up: 0.67, down: 1.75, thick: 1.05 },
};
const PINION = 14;

export interface Toothed {
  teeth: number;
  /** Across the arbor, as drawn, mm. */
  module: number;
  pressureAngle: number;
  /** Slant of the teeth, degrees. */
  helix?: number;
  width: number;
  material: MaterialId;
  profile?: 'involute' | 'watch' | undefined;
  /** Teeth inside a ring. */
  ring?: boolean;
}

export const radiusOf = (g: Pick<Toothed, 'teeth' | 'module'>) => (g.teeth * g.module) / 2;
const involute = (a: number) => Math.tan(a) - a;

/** How many pairs of teeth carry at once, on average, and along the slant. */
export function overlapOf(a: Toothed, b: Toothed): { across: number; along: number } {
  const alpha = a.pressureAngle;
  const path = (g: Toothed) => {
    const r = radiusOf(g);
    const tip = r + CUTTER.up * g.module * (g.ring ? -1 : 1);
    const base = r * Math.cos(alpha);
    return Math.sqrt(Math.max(0, tip ** 2 - base ** 2)) - r * Math.sin(alpha);
  };
  const length = path(a) * (a.ring ? -1 : 1) + path(b) * (b.ring ? -1 : 1);
  const slant = Math.abs(a.helix ?? 0) * DEG;
  return {
    across: Math.min(2.5, Math.max(1, length / (Math.PI * a.module * Math.cos(alpha)))),
    along: (Math.min(a.width, b.width) * Math.tan(slant)) / (Math.PI * a.module),
  };
}

/** Stress at the notch for a force of one newton on a tooth one module high and one millimetre wide. */
export function footFactor(g: Toothed, pairs: number): number {
  return g.profile === 'watch' ? watchFoot(g) : involuteFoot(g, pairs);
}

/**
 * Form factor times notch factor of ISO 6336-3, for a load on the last point where one pair carries alone.
 * The section that breaks is where lines at 30 degrees touch the fillet. A ring is taken as a rack.
 */
function involuteFoot(g: Toothed, pairs: number): number {
  const slant = Math.abs(g.helix ?? 0) * DEG;
  const alpha = Math.atan(Math.tan(g.pressureAngle) * Math.cos(slant));
  const base = Math.asin(Math.sin(slant) * Math.cos(alpha));
  const z = g.ring ? 1000 : Math.max(6, g.teeth / (Math.cos(base) ** 2 * Math.cos(slant)));
  const { up, down, tip } = CUTTER;
  const e = Math.PI / 4 - down * Math.tan(alpha) - ((1 - Math.sin(alpha)) * tip) / Math.cos(alpha);
  const low = tip - down;
  const h = (2 / z) * (Math.PI / 2 - e) - Math.PI / 3;
  let turn = Math.PI / 6;
  for (let i = 0; i < 12; i++) turn = ((2 * low) / z) * Math.tan(turn) - h;
  const chord = z * Math.sin(Math.PI / 3 - turn) + Math.sqrt(3) * (low / Math.cos(turn) - tip);
  const fillet = tip + (2 * low ** 2) / (Math.cos(turn) * (z * Math.cos(turn) ** 2 - 2 * low));
  const [rb, ra] = [(z * Math.cos(alpha)) / 2, z / 2 + up];
  const shift = Math.PI * Math.cos(alpha) * (Math.max(1, pairs / Math.cos(base) ** 2) - 1);
  const reach = Math.sqrt(Math.max(0, ra ** 2 - rb ** 2)) - shift;
  const load = Math.sqrt(Math.max(rb * 0.05, reach) ** 2 + rb ** 2);
  const angle = Math.acos(rb / load);
  const own = Math.PI / 2 / z + involute(alpha) - involute(angle);
  const way = angle - own;
  const arm =
    0.5 *
    ((Math.cos(own) - Math.sin(own) * Math.tan(way)) * 2 * load -
      z * Math.cos(Math.PI / 3 - turn) -
      low / Math.cos(turn) +
      tip);
  const form = (6 * arm * Math.cos(way)) / (chord ** 2 * Math.cos(alpha));
  const lean = chord / arm;
  const sharp = Math.min(8, Math.max(1, chord / (2 * fillet)));
  const notch = (1.2 + 0.13 * lean) * sharp ** (1 / (1.21 + 2.3 / lean));
  // Slanted teeth meet the load at an angle.
  const eased = 1 - (Math.min(1, overlapAlong(g)) * Math.min(30, slant / DEG)) / 120;
  return form * notch * eased;
}
const overlapAlong = (g: Toothed) =>
  (g.width * Math.tan(Math.abs(g.helix ?? 0) * DEG)) / (Math.PI * g.module);

/** A tooth with straight sides that lead to the middle, pushed halfway up its rounded top. */
function watchFoot(g: Toothed): number {
  const { up, down, thick } = g.teeth <= PINION ? WATCH.pinion : WATCH.wheel;
  const r = g.teeth / 2;
  const at = r - down + 0.3;
  const chord = (thick * at) / r;
  const arm = down - 0.3 + up / 2;
  const lean = chord / arm;
  const sharp = Math.max(1, chord / 0.6);
  return ((6 * arm) / chord ** 2) * (1.2 + 0.13 * lean) * sharp ** (1 / (1.21 + 2.3 / lean));
}

/** What the errors of the teeth add as they hit each other, AGMA 2001. Speed in m/s. */
export function knocks(quality: number, speed: number): number {
  const b = 0.25 * (12 - quality) ** (2 / 3);
  const a = 50 + 56 * (1 - b);
  return ((a + Math.sqrt(200 * speed)) / a) ** b;
}

/**
 * How much more one end of the teeth carries than the average, AGMA 2001: for teeth without a crown, in a
 * closed housing of usual or of good accuracy. Width and diameter of the smaller gear in mm.
 */
export function uneven(width: number, diameter: number, quality: number): number {
  const inch = width / 25.4;
  const slim = Math.max(0.05, width / (10 * diameter));
  const bends = slim - (inch <= 1 ? 0.025 : 0.0375 - 0.0125 * Math.min(17, inch));
  const [a, b, c] = quality >= 10 ? [0.0675, 0.0128, -0.926e-4] : [0.127, 0.0158, -0.93e-4];
  return 1 + bends + a + b * Math.min(17, inch) + c * Math.min(17, inch) ** 2;
}

/** Pressure between two teeth where the pitch circles touch, MPa, by Hertz. `load` in N for each mm of width. */
export function pressure(a: Toothed, b: Toothed, load: number): number {
  const alpha = a.pressureAngle;
  const give = [a, b].reduce((sum, g) => {
    const { young, poisson } = STRONG[g.material];
    return sum + (1 - poisson ** 2) / young;
  }, 0);
  let [push, round] = [load, 0];
  if (a.profile === 'watch') {
    // The rounded top of the larger wheel slides along the straight side of the other one.
    const large = a.teeth >= b.teeth ? a : b;
    const { up, thick } = large.teeth <= PINION ? WATCH.pinion : WATCH.wheel;
    round = (thick / 2 / up ** 2) * (1 / large.module);
  } else {
    push /= Math.cos(alpha);
    round = [a, b].reduce((sum, g) => sum + (g.ring ? -1 : 1) / (radiusOf(g) * Math.sin(alpha)), 0);
  }
  return Math.sqrt((push * Math.abs(round)) / (Math.PI * give));
}

/** The largest share of their way that two teeth slide on each other instead of rolling, for each of the two. */
export function sliding(a: Toothed, b: Toothed): [number, number] {
  // Teeth of a watch slide past the middle line only, but over most of their height.
  if (a.profile === 'watch') return [1, 1];
  const s = Math.sin(a.pressureAngle);
  // Halfway from the pitch point to the end of the contact, where one pair still carries all of it.
  const off = Math.min(1.2 * a.module, 0.45 * Math.min(radiusOf(a), radiusOf(b)) * s);
  const [ra, rb] = [a, b].map((g) => radiusOf(g) * s * (g.ring ? -1 : 1)) as [number, number];
  const slip = off * Math.abs(1 / ra + 1 / rb);
  return [ra, rb].map((r) => slip / (1 - off / Math.abs(r))) as [number, number];
}

/** Share of the wear that is left once the teeth drag a film of oil between them. Speed in m/s. */
export const film = (speed: number) => Math.min(1, Math.max(0.03, (0.1 / Math.max(speed, 1e-9)) ** 0.7));

export interface MeshLoad {
  /** Along the pitch circle, N. */
  force: number;
  /** Speed there, m/s. */
  speed: number;
  /** Shocks from what drives and what is driven, 1 for a clock. */
  shocks: number;
  /** Wheels of watches and clocks run without oil. */
  dry: boolean;
}

/** How often a tooth is loaded, and whether from both sides. */
export interface Duty {
  /** Loads on one tooth in an hour of running. */
  each: number;
  /** Bent to and fro, as in a gear between two others. */
  both: boolean;
}

/** Stresses at the teeth of one of two gears, and the hours of running that each of them allows. */
export interface ToothLife {
  bending: number;
  /** Null for wood. */
  contact: number | null;
  hours: { bending: number; contact: number; wear: number };
  /** How many times the load it would still last the hours that were asked for. */
  spare: { bending: number; contact: number; wear: number };
}

/** A tooth that is 1.25 times too strong gives way in one of a hundred. */
const MARGIN = 1.25;
/** ISO 6336-3 gives an idler 0.7 of the strength. */
const BOTH = 0.7;
/** Thickness that a tooth may lose, in modules (VDI 2736 names 0.1 to 0.2). */
const WORN = 0.1;

export function rateMesh(
  pair: readonly [Toothed, Toothed],
  { force, speed, shocks, dry }: MeshLoad,
  duty: readonly [Duty, Duty],
  wanted: number,
): [ToothLife, ToothLife] {
  const [a, b] = pair;
  const width = Math.min(a.width, b.width);
  const quality = Math.min(STRONG[a.material].quality, STRONG[b.material].quality);
  const small = 2 * Math.min(radiusOf(a), radiusOf(b));
  const more = shocks * knocks(quality, speed) * uneven(width, small, quality);
  const { across, along } = overlapOf(a, b);
  // Slanted teeth share the load, once the slant reaches from one tooth to the next.
  const share = 1 - Math.min(1, along) + Math.min(1, along) / across;
  const rough = a.material !== 'oak' && b.material !== 'oak';
  const load = (force * more) / width;
  const contact = rough ? pressure(a, b, load * share) : null;
  const slides = sliding(a, b);
  return pair.map((g, i): ToothLife => {
    const { bending: foot, contact: face, wear } = STRONG[g.material];
    const own = Math.min(g.width, width + 2 * g.module);
    const module = g.module * Math.cos((g.helix ?? 0) * DEG);
    const bending = ((force * more) / (own * module)) * footFactor(g, across);
    const { each, both } = duty[i] as Duty;
    const hard = (bending * MARGIN) / (both ? BOTH : 1);
    const cycles = wanted * each;
    // Depth lost with each pass: load for each mm of width, times the way it slides, times the wear rate.
    const rate = (dry ? wear.dry : wear.oiled * film(speed)) / 1000;
    const depth = rate * (force / width) * (slides[i] as number);
    const passes = depth > 0 ? (WORN * g.module) / depth : 1 / 0;
    const lasts = (n: number) => (n === 0 ? 0 : each > 0 ? n / each : 1 / 0);
    return {
      ...{ bending, contact },
      hours: {
        bending: lasts(cyclesAt(foot, hard)),
        contact: face && contact ? lasts(cyclesAt(face, contact)) : 1 / 0,
        wear: lasts(passes),
      },
      spare: {
        bending: hard > 0 ? stressFor(foot, cycles) / hard : 1 / 0,
        contact: face && contact ? (stressFor(face, cycles) / contact) ** 2 : 1 / 0,
        wear: cycles > 0 ? passes / cycles : 1 / 0,
      },
    };
  }) as [ToothLife, ToothLife];
}

/** A speed in rad/s to loads on one tooth in an hour. */
export const perHour = (radians: number, meshes = 1) => ((Math.abs(radians) * 3600) / TAU) * meshes;

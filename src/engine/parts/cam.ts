import { addPart } from '../compose';
import { arborOf } from '../design';
import type { Vec2 } from '../gear';
import { circle } from '../outline';
import { box, placed, slab } from './bodies';
import { beyond, still } from './place';
import { discInertia, fine, plain, sizeOf, tidy } from './size';
import { averageOf, peakOf, pullOf, type Stroke, strokeEffort } from './stroke';
import { MACHINES, type OnArbor, type SpecOf } from './types';

export type CamShape = 'smooth' | 'rest' | 'drop' | 'twice';

/** A disc that is not round, and a rod with a roller that follows its edge. */
export interface CamPart extends OnArbor {
  kind: 'cam';
  shape: CamShape;
  /** Smallest radius of the disc. */
  base: number;
  lift: number;
  /** Side of the arbor that the follower is on, degrees. */
  angle: number;
  width: number;
  /** What presses the follower against the disc, N: a spring, or what it lifts. And its mass, kg. */
  force: number;
  mass: number;
}

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
/** Rubbing of the roller and the guide, as a share of the force. */
const LOSS = 0.05;

type Law = (t: number) => [value: number, rate: number, change: number];
/** From 0 to 1 without a jerk at either end. */
const ease: Law = (t) => [t - Math.sin(TAU * t) / TAU, 1 - Math.cos(TAU * t), TAU * Math.sin(TAU * t)];
/** Up between two moments of a turn, at the top until a third one, and down until the fourth. */
const phases =
  (up: number, top: number, down: number): Law =>
  (t) => {
    const part = (from: number, to: number, sign: 1 | -1) => {
      const [v, r, c] = ease((t - from) / (to - from));
      return [sign > 0 ? v : 1 - v, (sign * r) / (to - from), (sign * c) / (to - from) ** 2] as const;
    };
    if (t < up) return [...part(0, up, 1)];
    if (t < top) return [1, 0, 0];
    if (t < down) return [...part(top, down, -1)];
    return [0, 0, 0];
  };
const wave =
  (times: number): Law =>
  (t) => {
    const w = TAU * times;
    return [(1 - Math.cos(w * t)) / 2, (w * Math.sin(w * t)) / 2, (w * w * Math.cos(w * t)) / 2];
  };
/** Height of the follower through one turn, with the lift as one. */
export const SHAPES: Record<CamShape, { label: string; law: Law }> = {
  smooth: { label: 'Up and down evenly', law: wave(1) },
  rest: { label: 'Up, rest, down, rest', law: phases(0.28, 0.5, 0.78) },
  drop: { label: 'Slowly up, quickly down', law: phases(0.72, 0.74, 1) },
  twice: { label: 'Twice in each turn', law: wave(2) },
};

export const rollerOf = (p: Pick<CamPart, 'base' | 'width'>) => p.base * 0.32;
/** Lift of the follower for an angle of the arbor in radians. */
export function liftAt(p: Pick<CamPart, 'shape' | 'lift' | 'angle'>, angle: number): Stroke {
  const t = (angle - p.angle * RAD) / TAU;
  const [v, r, c] = SHAPES[p.shape].law(t - Math.floor(t));
  return { x: p.lift * v, dx: (p.lift * r) / TAU, ddx: (p.lift * c) / TAU ** 2 };
}

/** The edge of the disc: the way of the roller around it, moved in by the size of the roller. */
export function camOutline(p: CamPart, count = 240): Vec2[] {
  const roller = rollerOf(p);
  return Array.from({ length: count }, (_, i): Vec2 => {
    const a = (i / count) * TAU;
    // The disc turns under the follower, so its edge runs the other way around.
    const { x, dx } = liftAt({ ...p, angle: 0 }, -a);
    const [r, dr] = [p.base + roller + x, -dx];
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const [tx, ty] = [dr * c - r * s, dr * s + r * c];
    const size = Math.hypot(tx, ty);
    return [r * c - (roller * ty) / size, r * s + (roller * tx) / size];
  });
}
/** Steepest angle at which the edge pushes the follower, degrees. Too steep, and it jams in its guide. */
export const steepest = (p: CamPart) =>
  Math.max(
    ...Array.from({ length: 180 }, (_, i) => {
      const { x, dx } = liftAt(p, (i / 180) * TAU);
      return Math.atan(Math.abs(dx) / (p.base + rollerOf(p) + x)) / RAD;
    }),
  );
/** Length of the rod of the follower. */
export const stemOf = (p: CamPart) => p.base * 1.5 + p.lift * 1.3;
const loads = (p: CamPart) => ({
  law: (angle: number) => liftAt(p, angle),
  ...{ out: p.force * LOSS, back: p.force * LOSS, push: p.force },
});

export const cam: SpecOf<'cam'> = {
  label: 'Cam and follower',
  tool: {
    label: 'Cam',
    shelf: 'Special motions',
    kinds: MACHINES,
    text: 'A disc with a shaped edge that lifts a rod in any rhythm',
    words: 'follower valve eccentric lobe lift camshaft tappet',
  },
  add: (design, arborId) => {
    const u = sizeOf(design);
    const base = tidy(Math.max(24 * u, arborOf(design, arborId).diameter * 1.5));
    const [lift, width] = [tidy(base * 0.6), tidy(12 * u)];
    const at = beyond(design, arborId, base + lift, width / 2);
    return addPart(design, 'Cam', arborId, {
      ...{ kind: 'cam', at, shape: 'rest', base, lift, width },
      ...{ angle: arborOf(design, arborId).lying ? 0 : 90 },
      ...{ force: tidy(30 * u ** 2), mass: tidy(0.2 * u ** 3) },
    });
  },
  numbers: {
    ...{ base: [1e-3, 1e5], lift: [0, 1e5], angle: [-1e4, 1e4], width: [1e-3, 1e5] },
    ...{ force: [0, 1e9], mass: [0, 1e9] },
  },
  choices: () => ({ shape: Object.keys(SHAPES) }),
  size: (p) => `Ø ${plain(p.base * 2)}, lift ${plain(p.lift)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.base + p.lift,
  bodies: (p, design) => {
    const bore = circle(arborOf(design, p.arborId).diameter / 2, 48);
    const roller = rollerOf(p);
    const x = p.base + roller + liftAt(p, 0).x;
    const turned = (outline: Vec2[]) => placed(outline, 0, 0, p.angle * RAD);
    return [
      slab(camOutline(p), [bore], p.at, p.width),
      slab(turned(placed(circle(roller, 48), x, 0)), [], p.at, p.width),
      slab(turned(box(x, x + stemOf(p) + p.lift, roller * 0.42)), [], p.at, p.width * 0.5),
    ];
  },
  discs: (p, at) => {
    const a = p.angle * RAD;
    const roller = rollerOf(p);
    const base = { partId: p.id, staffId: p.arborId, gear: false };
    const levels = { low: p.at - p.width / 2, high: p.at + p.width / 2 };
    const [near, far] = [p.base + roller, p.base + roller + p.lift + stemOf(p)];
    const count = Math.min(16, Math.ceil((far - near) / roller));
    return [
      { ...base, ...levels, x: at.x, y: at.y, radius: p.base + p.lift },
      ...Array.from({ length: count + 1 }, (_, i) => {
        const r = near + ((far - near) * i) / count;
        return { ...base, ...levels, x: at.x + r * Math.cos(a), y: at.y + r * Math.sin(a), radius: roller };
      }),
    ];
  },
  inertia: (p) => discInertia(p.base + p.lift / 2, p.width, 7850),
  efforts: (p, context) => [
    {
      ...strokeEffort({
        ...{ ...loads(p), body: p.arborId, mass: p.mass },
        near: still(context, p.arborId),
      }),
      part: p,
    },
  ],
  review: (p, { train, say }) => {
    const speed = (train.steadyOf(p.arborId) * Math.PI) / 30;
    if ((p.mass * pullOf((a) => liftAt(p, a)) * speed ** 2) / 1000 > p.force)
      say(
        'warning',
        `The follower of ${p.name} flies off at ${Math.round(train.steadyOf(p.arborId))} rpm. Turn it slower, press harder or make the follower lighter.`,
        p.id,
      );
    if (steepest(p) > 45)
      say(
        'warning',
        `${p.name} is too steep, so its follower would jam. Lift it less, or make the disc larger.`,
        p.id,
      );
  },
  fields: (p, design) => [
    {
      type: 'choice',
      ...{ label: 'Moves the rod', value: p.shape },
      options: Object.entries(SHAPES).map(([value, { label }]) => ({ value, label })),
      to: (shape) => ({ shape: shape as CamShape }),
    },
    { type: 'number', ...fine(design), label: 'Lift', value: p.lift, to: (lift) => ({ lift }) },
    {
      type: 'number',
      ...{ label: 'Force on the rod', value: p.force, unit: 'N', min: 0, step: 5 },
      to: (force) => ({ force }),
    },
    {
      type: 'number',
      ...{ label: 'Side the rod is on', value: p.angle, unit: '°', min: -360, max: 360, step: 15 },
      to: (angle) => ({ angle }),
    },
    {
      type: 'number',
      ...fine(design),
      label: 'Smallest radius',
      value: p.base,
      deep: true,
      to: (base) => ({ base }),
    },
    {
      type: 'number',
      ...fine(design),
      label: 'Thickness',
      value: p.width,
      deep: true,
      to: (width) => ({ width }),
    },
    {
      type: 'number',
      ...{ label: 'Mass of the rod', value: p.mass, unit: 'kg', min: 0, step: 0.1, deep: true },
      to: (mass) => ({ mass }),
    },
    {
      type: 'fact',
      label: 'Steepest push',
      text: `${steepest(p).toFixed(0)}°`,
      bad: steepest(p) > 45,
      deep: true,
    },
    {
      type: 'fact',
      ...{ label: 'Torque it needs', deep: true },
      text: `${Number(averageOf(loads(p)).toPrecision(2))} N·m, ${Number(peakOf(loads(p)).toPrecision(2))} N·m at most`,
    },
  ],
};

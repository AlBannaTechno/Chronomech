import { addPart } from '../compose';
import { arborOf } from '../design';
import type { Vec2 } from '../gear';
import { circle } from '../outline';
import { halves } from './clutch';
import { inLineWith } from './place';
import { discInertia, fine, plain, sizeOf, tidy } from './size';
import { MACHINES, type OnArbor, type SpecOf } from './types';

/**
 * A strain wave gear. An oval cam presses a thin toothed cup into a rigid ring that has two more teeth. Where
 * the oval points, the teeth meet, and the place where they meet runs around with the cam. The cup falls back
 * by two teeth for each turn.
 */
export interface HarmonicPart extends OnArbor {
  kind: 'harmonic';
  /** The arbor that comes out, in line with the one that goes in. */
  outId: string;
  /** Teeth of the cup. An even number, because it meets the ring on two sides. */
  teeth: number;
  module: number;
  width: number;
  /** What turns the arbor that comes out. The other one stands still. */
  out?: 'cup' | 'ring';
}

const TAU = Math.PI * 2;
/** Height of the teeth above and below the pitch circle, in modules. Lower than usual, so that they part. */
const TIP = 0.75;
const FOOT = 0.95;
/** Slope of their flanks, radians. */
const SLOPE = (30 * Math.PI) / 180;
/** Air at the flanks, in modules. */
const AIR = 0.05;
/** Bending to and fro that a steel cup takes without an end, MPa. */
const LASTING = 250;

export const ringTeeth = (p: Pick<HarmonicPart, 'teeth'>) => p.teeth + 2;

/** Radii at rest, mm: the pitch circles, the wall of the cup, the cam with its balls, and the ring. */
export function harmonicSizes(p: Pick<HarmonicPart, 'teeth' | 'module'>) {
  const { module: m } = p;
  const cup = (m * p.teeth) / 2;
  const root = cup - FOOT * m;
  const wall = cup * 0.022;
  const inner = root - wall;
  const balls = inner * 0.13;
  return {
    ...{ cup, root, wall, inner, balls },
    /** How far the cup gives way at the ends of the oval. */
    wave: m,
    cam: inner - balls,
    ring: cup + m,
    outer: cup + m + FOOT * m + Math.max(3 * m, cup * 0.12),
  };
}
type Sizes = ReturnType<typeof harmonicSizes>;

/** Turns that go in for one that comes out. */
export const reductionOf = (p: Pick<HarmonicPart, 'teeth' | 'out'>) =>
  (p.out === 'ring' ? ringTeeth(p) : p.teeth) / 2;
/** What catalogues give at a usual load: the larger the reduction, the more it rubs. */
export const efficiencyOf = (p: Pick<HarmonicPart, 'teeth' | 'out'>) =>
  Math.min(0.85, Math.max(0.6, 0.86 - 0.0008 * reductionOf(p)));
/** Stress in the wall of the cup as it is bent to an oval and back, MPa. */
export function flexStress(p: Pick<HarmonicPart, 'teeth' | 'module'>) {
  const { cup, wall, wave } = harmonicSizes(p);
  return (1.5 * 206_000 * wall * wave) / cup ** 2;
}

/**
 * Where a point of the cup goes when the oval points to `wave`. The point is given by its angle on the cup,
 * its radius and how far the cup has turned. The middle of the wall keeps its length, so points also move
 * along it, and lean over.
 */
export function flexed(s: Sizes, angle: number, r: number, turn: number, wave: number, share = 1): Vec2 {
  const at = angle + turn;
  const twice = 2 * (at - wave);
  const [c, sn] = [Math.cos(twice), Math.sin(twice)];
  const out = s.cup + s.wave * share * c;
  const along = (-s.wave * share * sn) / 2;
  const lean = (1.5 * s.wave * share * sn) / s.cup;
  const [a, h] = [at + along / s.cup, r - s.cup];
  const [x, y] = [out + h, h * lean];
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

/** One tooth of a rack-like shape: angles and radii, for a tooth on a circle of that radius. */
function tooth(m: number, r: number, tip: number, foot: number, sign: 1 | -1): [angle: number, r: number][] {
  const half = (h: number) => (Math.PI * m) / 4 - AIR * m - h * Math.tan(SLOPE);
  return [
    [-half(-foot), r - sign * foot],
    [-half(tip), r + sign * tip],
    [half(tip), r + sign * tip],
    [half(-foot), r - sign * foot],
  ].map(([w, at]) => [(w as number) / r, at as number]);
}

/** Outline of the cup as it is bent now, with a tooth at zero when nothing has turned. */
export function cupOutline(p: HarmonicPart, turn: number, wave: number, share = 1): Vec2[] {
  const s = harmonicSizes(p);
  const one = tooth(p.module, s.cup, TIP * p.module, FOOT * p.module, 1);
  return Array.from({ length: p.teeth }, (_, i) =>
    one.map(([a, r]) => flexed(s, (i / p.teeth) * TAU + a, r, turn, wave, share)),
  ).flat();
}
/** A smooth line around the wall of the cup or the cam, at some radius. */
export const waveLine = (p: HarmonicPart, r: number, wave: number, count = 96): Vec2[] => {
  const s = harmonicSizes(p);
  return Array.from({ length: count }, (_, i) => flexed(s, (i / count) * TAU, r, 0, wave));
};

/** The inside of the ring, with a gap at zero. */
export function ringInside(p: HarmonicPart, turn = 0): Vec2[] {
  const { ring } = harmonicSizes(p);
  const teeth = ringTeeth(p);
  const one = tooth(p.module, ring, TIP * p.module, FOOT * p.module, -1);
  return Array.from({ length: teeth }, (_, i) =>
    one.map(([a, r]): Vec2 => {
      const at = ((i + 0.5) / teeth) * TAU + a + turn;
      return [r * Math.cos(at), r * Math.sin(at)];
    }),
  ).flat();
}

export const harmonic: SpecOf<'harmonic'> = {
  label: 'Strain wave gear',
  tool: {
    label: 'Strain wave',
    shelf: 'Arbors and gears',
    kinds: MACHINES,
    text: 'A thin cup that flexes inside a ring: a very large reduction in line with the arbor, without play',
    words: 'harmonic drive robot arm joint flexspline wave generator reduction speed reducer backlash',
  },
  add: (design, arborId) => {
    const u = sizeOf(design);
    const shape = { teeth: 60, module: tidy(1.25 * u) };
    const width = tidy(26 * u);
    const { outer } = harmonicSizes(shape);
    const { next, outId, at } = inLineWith(design, arborId, 'Joint shaft', outer, width);
    return addPart(next, 'Strain wave gear', arborId, { kind: 'harmonic', at, outId, width, ...shape });
  },
  links: ['outId'],
  numbers: { teeth: [20, 1000], module: [1e-3, 1e3], width: [1e-3, 1e5] },
  choices: () => ({ 'out?': ['cup', 'ring'] }),
  size: (p) => `Ø ${plain(tidy(harmonicSizes(p).outer * 2))} × ${plain(p.width)}, ${plain(reductionOf(p))}:1`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => harmonicSizes(p).outer,
  span: halves,
  inertia: (p) => discInertia(harmonicSizes(p).cam, p.width * 0.4, 7850, 0.8),
  joints: (p) => {
    const k = p.out === 'ring' ? -ringTeeth(p) : p.teeth;
    const efficiency = efficiencyOf(p);
    return [
      {
        ...{ id: p.id, part: p, efficiency, backward: efficiency - 0.12 },
        terms: [
          { body: p.arborId, k: 2 },
          { body: p.outId, k },
        ],
        phase: (to, other) => (to === p.outId ? (-2 * other) / k : (-k * other) / 2),
      },
    ];
  },
  bodies: (p, design) => {
    const s = harmonicSizes(p);
    const [w, bore] = [p.width, arborOf(design, p.arborId).diameter / 2];
    const at = (from: number, to: number) => ({ low: p.at + w * from, high: p.at + w * to });
    return [
      { outline: circle(s.outer, 180), holes: [ringInside(p)], ...at(-0.32, 0.1) },
      { outline: cupOutline(p, 0, 0), holes: [waveLine(p, s.inner, 0)], ...at(-0.3, 0.12) },
      { outline: circle(s.root, 128), holes: [circle(s.inner, 128)], ...at(0.11, 0.38) },
      {
        outline: circle(s.root, 128),
        holes: [circle(arborOf(design, p.outId).diameter / 2, 48)],
        ...at(0.37, 0.46),
      },
      {
        outline: waveLine(p, s.cam, 0),
        holes: [circle(Math.min(bore, s.cam * 0.7), 48)],
        ...at(-0.24, 0.04),
      },
    ];
  },
  review: (p, { design, say }) => {
    if (p.teeth % 2 !== 0)
      say(
        'error',
        `${p.name} needs an even number of teeth, because its cup meets the ring on two sides.`,
        p.id,
      );
    const stress = flexStress(p);
    if (stress > LASTING)
      say(
        'warning',
        `The cup of ${p.name} would crack from bending to and fro. Give it at least ${Math.ceil((p.teeth * stress) / LASTING / 2) * 2} teeth.`,
        p.id,
      );
    const { diameter, name } = arborOf(design, p.arborId);
    if (diameter / 2 > harmonicSizes(p).cam * 0.7)
      say('error', `${name} is too thick for ${p.name}. Make the teeth larger, or the arbor thinner.`, p.id);
  },
  fields: (p, design) => [
    {
      type: 'number',
      ...{ label: 'Teeth of the cup', value: p.teeth, whole: true, min: 40, max: 400, step: 2 },
      to: (v) => ({ teeth: 2 * Math.round(v / 2) }),
    },
    { type: 'fact', label: 'Teeth of the ring', text: String(ringTeeth(p)) },
    { type: 'fact', label: 'Reduction', text: `${plain(reductionOf(p))}:1` },
    {
      type: 'choice',
      ...{ label: 'Comes out', value: p.out ?? 'cup' },
      options: [
        { value: 'cup', label: 'At the cup, turned around' },
        { value: 'ring', label: 'At the ring, the same way' },
      ],
      to: (v) => ({ out: v === 'ring' ? 'ring' : 'cup' }),
    },
    {
      type: 'number',
      ...{ label: 'Module', value: p.module, unit: 'mm', min: 0.02, max: 40, step: 0.05 },
      to: (module) => ({ module }),
    },
    { type: 'number', ...fine(design), label: 'Width', value: p.width, to: (width) => ({ width }) },
    {
      type: 'fact',
      ...{ label: 'Efficiency', text: `${Math.round(efficiencyOf(p) * 100)} %`, deep: true },
    },
    {
      type: 'fact',
      ...{ label: 'The cup gives way by', text: `${plain(harmonicSizes(p).wave)} mm`, deep: true },
    },
    {
      type: 'fact',
      ...{ label: 'Stress in the cup', text: `${Math.round(flexStress(p))} MPa`, deep: true },
      bad: flexStress(p) > LASTING,
    },
  ],
};

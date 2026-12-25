import { addOutside } from '../compose';
import { type Arbor, arborOf, type Design } from '../design';
import type { Vec2 } from '../gear';
import { friction } from '../joint';
import { circle } from '../outline';
import { GRAVITY } from '../regulator';
import { placed } from './bodies';
import { still } from './place';
import { bulk, fine, plain, sizeOf, tidy } from './size';
import { type Field, MACHINES, type OnArbor, type SpecOf } from './types';

/** An arm on an arbor with a weight at its end, as the arm of a robot. It is heaviest when it lies level. */
export interface LeverPart extends OnArbor {
  kind: 'lever';
  /** From the arbor to the middle of the weight, mm. */
  length: number;
  /** kg at the end, and kg of the arm itself. */
  mass: number;
  own: number;
  /** Thickness of the arm, mm. */
  width: number;
  /** Direction at the start, degrees from straight up. */
  angle: number;
}

const DEG = Math.PI / 180;
const STEEL = 7850;

/**
 * The way up as an angle in the plane that an arbor turns in, or null when the arbor itself points up and
 * nothing on it is ever higher or lower.
 */
export const upIn = (design: Pick<Design, 'pose'>, arbor: Arbor): number | null =>
  arbor.lying ? 0 : design.pose === 'upright' ? Math.PI / 2 : null;

/** Where the arm points in the plane of its arbor when the design starts, rad. */
export const leverAngle = (p: LeverPart, design: Design) =>
  (upIn(design, arborOf(design, p.arborId)) ?? Math.PI / 2) + p.angle * DEG;

/** The weight as a round of steel, and the sizes of the arm, mm. */
export function leverSizes(p: LeverPart) {
  const thick = p.width * 2.4;
  const radius = Math.sqrt(p.mass / (STEEL * Math.PI * (thick / 1000)) || 0) * 1000;
  return { thick, weight: Math.max(p.width * 0.8, radius), hub: p.length * 0.085 + p.width * 0.9 };
}
/** What it pulls with when it lies level, N·m. */
export const leverTorque = (p: LeverPart) => ((p.mass + p.own / 2) * GRAVITY * p.length) / 1000;

/** The arm along x from above, wide at the arbor and slim at the end. */
export function leverOutline(p: LeverPart): Vec2[] {
  const { hub } = leverSizes(p);
  const slim = hub * 0.62;
  const lean = Math.asin(Math.min(0.9, (hub - slim) / p.length));
  const arc = (x: number, r: number, from: number, to: number) =>
    Array.from({ length: 25 }, (_, i): Vec2 => {
      const a = from + ((to - from) * i) / 24;
      return [x + r * Math.cos(a), r * Math.sin(a)];
    });
  const edge = Math.PI / 2 - lean;
  return [...arc(p.length, slim, -edge, edge), ...arc(0, hub, edge, 2 * Math.PI - edge)];
}

export const lever: SpecOf<'lever'> = {
  label: 'Arm with a weight',
  tool: {
    label: 'Arm',
    shelf: 'Output',
    kinds: MACHINES,
    text: 'An arm with a weight at its end, as on a robot. It pulls hardest when it lies level',
    words: 'lever robot arm joint gravity pendulum load weight crane',
  },
  add: (design, arborId) => {
    const u = Math.max(0.2, sizeOf(design));
    return addOutside(
      design,
      'Arm',
      arborId,
      {
        ...{ kind: 'lever', at: 0, length: tidy(200 * u), width: tidy(10 * u), angle: 90 },
        ...{ mass: tidy(2 * bulk(design) ** 2), own: tidy(0.5 * bulk(design) ** 2) },
      },
      1,
    );
  },
  numbers: {
    ...{ length: [1e-3, 1e6], mass: [0, 1e9], own: [0, 1e9], width: [1e-3, 1e5], angle: [-1e5, 1e5] },
  },
  size: (p) => `Length ${plain(p.length)}, ${plain(p.mass)} kg`,
  load: true,
  outside: true,
  halfHeight: (p) => leverSizes(p).thick / 2,
  reach: (p) => p.length + leverSizes(p).weight,
  inertia: (p) => (p.mass + p.own / 3) * (p.length / 1000) ** 2,
  efforts: (p, context) => {
    const up = upIn(context.design, arborOf(context.design, p.arborId));
    if (up === null) return [];
    const peak = leverTorque(p);
    const start = leverAngle(p, context.design) - up;
    // What drives it has to carry it past the place where it is heaviest.
    const worst = friction(peak, still(context, p.arborId));
    return [
      {
        ...{ terms: [{ body: p.arborId, k: 1 }], part: p, stands: true, start: true },
        at: (speed, angle) => (angle === null ? worst(speed, null) : [peak * Math.sin(start + angle), 0]),
      },
    ];
  },
  bodies: (p, design) => {
    const bore = arborOf(design, p.arborId).diameter / 2;
    const { thick, weight } = leverSizes(p);
    const a = leverAngle(p, design);
    const at = (half: number) => ({ low: p.at - half, high: p.at + half });
    return [
      { outline: placed(leverOutline(p), 0, 0, a), holes: [circle(bore, 48)], ...at(p.width / 2) },
      {
        outline: placed(circle(weight, 96), p.length * Math.cos(a), p.length * Math.sin(a)),
        ...{ holes: [], ...at(thick / 2) },
      },
    ];
  },
  review: (p, { design, say }) => {
    if (upIn(design, arborOf(design, p.arborId)) === null)
      say(
        'warning',
        `${p.name} swings level, so its weight does not pull. Stand the design up, or put it on an arbor that lies flat.`,
        p.id,
      );
  },
  fields: (p, design): Field<LeverPart>[] => [
    { type: 'number', ...fine(design), label: 'Length', value: p.length, to: (length) => ({ length }) },
    {
      type: 'number',
      ...{ label: 'Weight at the end', value: p.mass, unit: 'kg', min: 0, step: 0.5 },
      to: (mass) => ({ mass }),
    },
    { type: 'fact', label: 'Pulls with up to', text: `${plain(Number(leverTorque(p).toPrecision(3)))} N·m` },
    {
      type: 'number',
      ...{ label: 'At the start, from straight up', value: p.angle, unit: '°', step: 15 },
      to: (angle) => ({ angle }),
    },
    {
      type: 'number',
      ...{ label: 'Mass of the arm', value: p.own, unit: 'kg', min: 0, step: 0.1, deep: true },
      to: (own) => ({ own }),
    },
    {
      ...fine(design),
      ...{ type: 'number', label: 'Thickness of the arm', value: p.width, deep: true },
      to: (width: number) => ({ width }),
    },
  ],
};

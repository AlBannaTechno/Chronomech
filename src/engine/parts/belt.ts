import { arborOf, type Design } from '../design';
import type { Disc } from '../frame';
import { friction } from '../joint';
import { circle } from '../outline';
import {
  apartFor,
  arborBeside,
  atOther,
  besideOf,
  type Joining,
  placeFor,
  putBetween,
  reviewBeside,
  seated,
} from './beside';
import { placed, slab } from './bodies';
import { still } from './place';
import { discInertia, fine, plain, sizeOf, tidy } from './size';
import { type Field, MACHINES, type SpecOf } from './types';
import { bandOf, runPoints, wrapOf } from './wrap';

/** A belt around two pulleys. */
export interface BeltPart extends Joining {
  kind: 'belt';
  /** Of the pulley on the first arbor and of that on the second. */
  radius: number;
  outRadius: number;
  /** Of the belt itself. */
  width: number;
  /** Laid crosswise, so that the second arbor turns the other way. */
  crossed?: boolean;
  /** Pull in each run at rest, N. The belt slips past what it can hold then. Left out, it never slips. */
  tension?: number;
  /** Pulleys with several steps, and the one that the belt runs on, from 0. */
  steps?: number;
  step?: number;
}

const EFFICIENCY = 0.96;
/** Of a belt in a groove, or on leather. */
const FRICTION = 0.4;

/** Radius of both pulleys where the belt runs now. */
export function pulleysOf(p: BeltPart): [number, number] {
  return stepOf(p, p.step ?? 0);
}
/** The first pulley grows by as much as the second one shrinks, so one belt fits all steps. */
export function stepOf(p: BeltPart, step: number): [number, number] {
  const t = (p.steps ?? 1) > 1 ? step / ((p.steps as number) - 1) : 0;
  return [p.radius + (p.outRadius - p.radius) * t, p.outRadius + (p.radius - p.outRadius) * t];
}
/** Height of one step, with its edges. */
export const stepHeight = (p: BeltPart) => p.width * 1.3;
/** How far above the middle of the pulleys the belt runs. */
export const beltLevel = (p: BeltPart, step = p.step ?? 0) =>
  (step - ((p.steps ?? 1) - 1) / 2) * stepHeight(p);
export const beltThickness = (p: BeltPart) =>
  tidy(Math.min(p.width * 0.35, Math.min(p.radius, p.outRadius) * 0.2));
/** With the edges that keep the belt on. */
export const rimOf = (p: BeltPart, radius: number) => radius + beltThickness(p) * 0.9;

export function beltWrap(p: BeltPart, design: Design) {
  const to = besideOf(design, p.arborId, p.outId);
  const [a, b] = pulleysOf(p);
  return to && wrapOf(a, b, to, p.crossed);
}

/** Torque on the first arbor above which the belt slips, N·m. Euler's formula, for the pulley it lies on least. */
export function slipTorque(p: BeltPart, design: Design): number | undefined {
  const wrap = beltWrap(p, design);
  if (p.tension === undefined || !wrap) return undefined;
  const grip = Math.exp(FRICTION * Math.min(...wrap.arcs));
  return (((2 * p.tension * (grip - 1)) / (grip + 1)) * pulleysOf(p)[0]) / 1000;
}

const termsOf = (p: BeltPart) => {
  const [a, b] = pulleysOf(p);
  const way = (p.crossed ? -1 : 1) * (p.flip ?? 1);
  return [
    { body: p.arborId, k: 1 },
    { body: p.outId, k: (-way * b) / a },
  ];
};

function join(design: Design, arborId: string, outId: string) {
  const u = sizeOf(design);
  const { distance } = besideOf(design, arborId, outId) ?? { distance: 160 * u };
  const room = distance * 0.86;
  const small = tidy(Math.max(arborOf(design, arborId).diameter * 0.9, Math.min(25 * u, room / 3)));
  const large = tidy(Math.min(small * 2, room - small));
  const width = tidy(Math.min(16 * u, small * 0.9));
  const shape = { radius: small, outRadius: large, width };
  const rim = (r: number) => r + Math.min(width * 0.35, small * 0.2);
  const at = placeFor(design, [arborId, rim(small)], [outId, rim(large)], width * 0.65);
  return putBetween(design, 'Belt', arborId, { kind: 'belt', at, outId, ...shape });
}

const ratioText = ([a, b]: [number, number]) =>
  b >= a ? `${plain(tidy(Number((b / a).toFixed(2))))} : 1` : `1 : ${Number((a / b).toFixed(2))}`;

export const belt: SpecOf<'belt'> = {
  label: 'Belt',
  tool: {
    label: 'Belt',
    shelf: 'Links and couplings',
    kinds: MACHINES,
    text: 'Two pulleys and a belt, between arbors that stand apart',
    words: 'pulley strap v-belt cone step transmission drive sheave',
    second: 'Now click the arbor that the belt goes to, or an empty spot.',
  },
  join,
  refuse: apartFor,
  add: (design, arborId) => {
    const made = arborBeside(design, arborId, 160 * sizeOf(design));
    return join(made.design, arborId, made.id);
  },
  links: ['outId'],
  beside: true,
  fit: (p, design) => ({ ...p, ...seated(design, p) }),
  numbers: {
    ...{ radius: [1e-3, 1e5], outRadius: [1e-3, 1e5], width: [1e-3, 1e5], 'tension?': [0, 1e9] },
    ...{ 'steps?': [1, 8], 'step?': [0, 7], 'shift?': [-1e6, 1e6] },
  },
  size: (p) => `Pulleys Ø ${plain(p.radius * 2)} and ${plain(p.outRadius * 2)}, ${plain(p.width)} wide`,
  halfHeight: (p) => ((p.steps ?? 1) * stepHeight(p)) / 2,
  reach: (p) => rimOf(p, (p.steps ?? 1) > 1 ? Math.max(p.radius, p.outRadius) : p.radius),
  span: (p, arborId) => {
    const half = ((p.steps ?? 1) * stepHeight(p)) / 2;
    const at = arborId === p.outId ? atOther(p) : p.at;
    return { low: at - half, high: at + half };
  },
  bodies: (p, design) => {
    const bore = (id: string) => circle(arborOf(design, id).diameter / 2, 48);
    const to = besideOf(design, p.arborId, p.outId);
    const wrap = beltWrap(p, design);
    const pulley = (side: 0 | 1, id: string, x: number, y: number) =>
      Array.from({ length: p.steps ?? 1 }, (_, i) => {
        // The steps overlap by a hair, so that a printer makes one body of them.
        const rim = placed(circle(rimOf(p, stepOf(p, i)[side]), 96), x, y);
        return slab(rim, [placed(bore(id), x, y)], p.at + beltLevel(p, i), stepHeight(p) * 1.002);
      });
    const band = wrap && bandOf(wrap, beltThickness(p));
    return [
      ...pulley(0, p.arborId, 0, 0),
      ...(to ? pulley(1, p.outId, to.x, to.y) : []),
      ...(band ? [slab(band[0], [band[1]], p.at + beltLevel(p), p.width)] : []),
    ];
  },
  discs: (p, at, design) => {
    const to = besideOf(design, p.arborId, p.outId);
    const wrap = beltWrap(p, design);
    const base = { partId: p.id, gear: false };
    const pulley = (staffId: string, x: number, y: number, side: 0 | 1): Disc[] =>
      Array.from({ length: p.steps ?? 1 }, (_, i) => {
        const middle = p.at + beltLevel(p, i);
        return {
          ...{ ...base, staffId, x, y, radius: rimOf(p, stepOf(p, i)[side]) },
          ...{ low: middle - stepHeight(p) / 2, high: middle + stepHeight(p) / 2 },
        };
      });
    if (!to || !wrap) return pulley(p.arborId, at.x, at.y, 0);
    const middle = p.at + beltLevel(p);
    return [
      ...pulley(p.arborId, at.x, at.y, 0),
      ...pulley(p.outId, at.x + to.x, at.y + to.y, 1),
      ...runPoints(wrap, p.width).map(({ x, y }) => ({
        ...{ ...base, staffId: p.arborId, x: at.x + x, y: at.y + y, radius: beltThickness(p) / 2 },
        ...{ low: middle - p.width / 2, high: middle + p.width / 2 },
      })),
    ];
  },
  others: (p) => [
    {
      ...{ arborId: p.outId, at: atOther(p), half: ((p.steps ?? 1) * stepHeight(p)) / 2 },
      radius: rimOf(p, (p.steps ?? 1) > 1 ? Math.max(p.radius, p.outRadius) : p.outRadius),
    },
  ],
  inertia: (p) => discInertia(p.radius, p.width, 7200, 0.5),
  joints: (p, design) => {
    if (!besideOf(design, p.arborId, p.outId)) return [];
    const limit = slipTorque(p, design);
    return [
      {
        ...{ id: p.id, part: p, efficiency: EFFICIENCY, backward: EFFICIENCY, terms: termsOf(p) },
        ...(limit === undefined ? {} : { slip: { limit } }),
      },
    ];
  },
  efforts: (p, context) => {
    const limit = slipTorque(p, context.design);
    if (limit === undefined) return [];
    const near = still(context, p.arborId) * 0.1;
    return [{ terms: termsOf(p), part: p, knee: 0, at: friction(limit, near) }];
  },
  press: (p, design) => {
    if ((p.steps ?? 1) < 2) return design;
    const step = ((p.step ?? 0) + 1) % (p.steps as number);
    return { ...design, parts: design.parts.map((q) => (q.id === p.id ? { ...p, step } : q)) };
  },
  review: (p, context) => {
    reviewBeside(p, context);
    const { design, train, say } = context;
    const to = besideOf(design, p.arborId, p.outId);
    const [a, b] = pulleysOf(p);
    if (to && to.distance < rimOf(p, a) + rimOf(p, b))
      say('error', `The pulleys of ${p.name} touch each other. Make them smaller.`, p.id);
    const limit = slipTorque(p, design);
    const share = termsOf(p)[1]?.k ?? -1;
    if (limit !== undefined && train.slips(p.arborId, p.outId, -share))
      say(
        'warning',
        `${p.name} slips: it holds ${Number(limit.toPrecision(2))} N·m at this tension. Tighten it, or make the pulleys larger.`,
        p.id,
      );
  },
  fields: (p, design) => {
    const { step, min, unit } = fine(design);
    const steps = p.steps ?? 1;
    const name = (id: string) => design.arbors.find((a) => a.id === id)?.name ?? '';
    const wide = (label: string, value: number, to: (v: number) => Partial<BeltPart>): Field<BeltPart> => ({
      type: 'number',
      ...{ label, value: tidy(value * 2), unit, step: step * 2, min: min * 10, to: (v: number) => to(v / 2) },
    });
    const limit = slipTorque(p, design);
    const wrap = beltWrap(p, design);
    return [
      ...(steps > 1
        ? [
            {
              type: 'choice' as const,
              ...{ label: 'Belt runs on step', value: p.step ?? 0, switch: true },
              options: Array.from({ length: steps }, (_, i) => ({
                value: i,
                label: ratioText(stepOf(p, i)),
              })),
              to: (v: string | number) => ({ step: Number(v) }),
            },
          ]
        : []),
      wide(`Pulley on ${name(p.arborId)}`, p.radius, (radius) => ({ radius })),
      wide(`Pulley on ${name(p.outId)}`, p.outRadius, (outRadius) => ({ outRadius })),
      { type: 'fact', label: 'Slows down by', text: ratioText(pulleysOf(p)) },
      {
        type: 'check',
        ...{ label: 'Crossed, to turn the other way', value: p.crossed === true, deep: true },
        to: (crossed) => ({ crossed: crossed || undefined }),
      },
      {
        type: 'number',
        ...{ label: 'Steps, to change speed', value: steps, whole: true, buttons: true, min: 1, max: 6 },
        deep: true,
        to: (n) => ({ steps: n > 1 ? n : undefined, step: n > 1 ? Math.min(p.step ?? 0, n - 1) : undefined }),
      },
      {
        type: 'number',
        ...fine(design),
        label: 'Belt width',
        value: p.width,
        deep: true,
        to: (width) => ({ width }),
      },
      ...(wrap
        ? [
            {
              type: 'fact' as const,
              ...{ label: 'Belt length', text: `${wrap.length.toFixed(1)} mm`, deep: true },
            },
          ]
        : []),
      {
        type: 'check',
        ...{ label: 'Slips when it is too loose', value: p.tension !== undefined, deep: true },
        to: (on) => ({ tension: on ? tidy(150 * sizeOf(design) ** 2) : undefined }),
      },
      ...(p.tension === undefined
        ? []
        : [
            {
              type: 'number' as const,
              ...{ label: 'Tension', value: p.tension, unit: 'N', min: 0, step: 10, deep: true },
              to: (tension: number) => ({ tension }),
            },
            {
              type: 'fact' as const,
              ...{ label: 'Slips above', text: `${Number((limit ?? 0).toPrecision(3))} N·m`, deep: true },
            },
          ]),
    ];
  },
};

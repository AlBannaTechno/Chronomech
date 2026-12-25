import { arborOf, type Design } from '../design';
import type { Vec2 } from '../gear';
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
import { discInertia, plain, sizeOf, tidy } from './size';
import { MACHINES, type SpecOf } from './types';
import { bandOf, runPoints, type Wrap, wrapOf } from './wrap';

/** A roller chain around two sprockets. It cannot slip, so the ratio is exact. */
export interface ChainPart extends Joining {
  kind: 'chain';
  /** From one roller to the next, mm. */
  pitch: number;
  teeth: number;
  outTeeth: number;
  /** Of the teeth. */
  width: number;
}

const TAU = Math.PI * 2;
const EFFICIENCY = 0.98;
/** Radius of the circle that the rollers lie on. */
export const sprocketRadius = (pitch: number, teeth: number) => pitch / (2 * Math.sin(Math.PI / teeth));
/** The same with one pitch of arc for each tooth, which keeps the count along the chain exact. */
const evenRadius = (pitch: number, teeth: number) => (pitch * teeth) / TAU;
export const chainHalf = (p: ChainPart) => p.width * 1.15;
const outer = (p: ChainPart, teeth: number) => sprocketRadius(p.pitch, teeth) + p.pitch * 0.42;

export interface ChainRun {
  wrap: Wrap;
  links: number;
  /** Distance between the rollers as drawn, so that whole links fill the loop. */
  step: number;
  /** Turning angle of the first sprocket to the place of a roller. */
  travel: (angle: number) => number;
}

export function chainRun(p: ChainPart, design: Design): ChainRun | null {
  const to = besideOf(design, p.arborId, p.outId);
  if (!to) return null;
  const [a, b] = [evenRadius(p.pitch, p.teeth), evenRadius(p.pitch, p.outTeeth)];
  const wrap = wrapOf(a, b, to);
  // An odd number needs a cranked link, which nobody likes.
  const links = Math.max(4, 2 * Math.round(wrap.length / p.pitch / 2));
  return { wrap, links, step: wrap.length / links, travel: (angle) => a * (angle - wrap.from[0]) };
}

/** Outline of a sprocket with a roller seat at angle zero. */
export function sprocketOutline(pitch: number, teeth: number): Vec2[] {
  const r = sprocketRadius(pitch, teeth);
  const seat = pitch * 0.33;
  const tip = r + pitch * 0.3;
  return Array.from({ length: teeth }, (_, i) => {
    const middle = (i / teeth) * TAU;
    const half = Math.PI / teeth;
    const at = (radius: number, a: number): Vec2 => [
      radius * Math.cos(middle + a),
      radius * Math.sin(middle + a),
    ];
    const round = Array.from({ length: 9 }, (_, j): Vec2 => {
      // Around the roller, from one flank over the root to the other.
      const a = Math.PI - 1.15 + (2.3 * j) / 8;
      const [x, y] = [r + seat * Math.cos(a), -seat * Math.sin(a)];
      const [c, s] = [Math.cos(middle), Math.sin(middle)];
      return [x * c - y * s, x * s + y * c];
    }).sort((p, q) => turnOf(p, middle) - turnOf(q, middle));
    return [at(tip, -half * 0.8), ...round, at(tip, half * 0.8)];
  }).flat();
}
const turnOf = ([x, y]: Vec2, from: number) => {
  const a = Math.atan2(y, x) - from;
  return a - TAU * Math.round(a / TAU);
};

function join(design: Design, arborId: string, outId: string) {
  const u = sizeOf(design);
  const { distance } = besideOf(design, arborId, outId) ?? { distance: 160 * u };
  const pitch = tidy(Math.min(12.7 * u, distance / 9));
  const least = Math.max(11, Math.ceil((TAU / pitch) * (arborOf(design, arborId).diameter * 0.75)));
  const teeth = Math.max(least, 15);
  const most = Math.floor(((distance * 0.9 - sprocketRadius(pitch, teeth)) * TAU) / pitch);
  const outTeeth = Math.max(9, Math.min(teeth * 2, most));
  const width = tidy(pitch * 0.55);
  const shape = { pitch, teeth, outTeeth, width };
  const rim = (z: number) => sprocketRadius(pitch, z) + pitch * 0.42;
  const at = placeFor(design, [arborId, rim(teeth)], [outId, rim(outTeeth)], width * 1.15);
  return putBetween(design, 'Chain', arborId, { kind: 'chain', at, outId, ...shape });
}

export const chain: SpecOf<'chain'> = {
  label: 'Chain',
  tool: {
    label: 'Chain',
    shelf: 'Links and couplings',
    kinds: MACHINES,
    text: 'Two sprockets and a chain, between arbors that stand apart. It never slips',
    words: 'sprocket bicycle roller drive bike motorcycle',
    second: 'Now click the arbor that the chain goes to, or an empty spot.',
  },
  join,
  refuse: apartFor,
  add: (design, arborId) => {
    const made = arborBeside(design, arborId, 180 * sizeOf(design));
    return join(made.design, arborId, made.id);
  },
  links: ['outId'],
  beside: true,
  fit: (p, design) => ({ ...p, ...seated(design, p) }),
  numbers: {
    ...{ pitch: [1e-3, 1e4], teeth: [5, 400], outTeeth: [5, 400], width: [1e-3, 1e4] },
    'shift?': [-1e6, 1e6],
  },
  size: (p) => `Sprockets ${p.teeth} and ${p.outTeeth}, pitch ${plain(p.pitch)}`,
  halfHeight: chainHalf,
  reach: (p) => outer(p, p.teeth),
  span: (p, arborId) => {
    const at = arborId === p.outId ? atOther(p) : p.at;
    return { low: at - chainHalf(p), high: at + chainHalf(p) };
  },
  bodies: (p, design) => {
    const bore = (id: string) => circle(arborOf(design, id).diameter / 2, 48);
    const to = besideOf(design, p.arborId, p.outId);
    const run = chainRun(p, design);
    const wheel = (teeth: number, id: string, x: number, y: number) =>
      slab(placed(sprocketOutline(p.pitch, teeth), x, y), [placed(bore(id), x, y)], p.at, p.width * 0.9);
    const band = run && bandOf(run.wrap, p.pitch * 0.8);
    return [
      wheel(p.teeth, p.arborId, 0, 0),
      ...(to ? [wheel(p.outTeeth, p.outId, to.x, to.y)] : []),
      ...(band ? [slab(band[0], [band[1]], p.at, chainHalf(p) * 2)] : []),
    ];
  },
  discs: (p, at, design) => {
    const to = besideOf(design, p.arborId, p.outId);
    const run = chainRun(p, design);
    const base = { partId: p.id, gear: false, low: p.at - chainHalf(p), high: p.at + chainHalf(p) };
    const first = { ...base, staffId: p.arborId, x: at.x, y: at.y, radius: outer(p, p.teeth) };
    if (!to || !run) return [first];
    return [
      first,
      { ...base, staffId: p.outId, x: at.x + to.x, y: at.y + to.y, radius: outer(p, p.outTeeth) },
      ...runPoints(run.wrap, p.pitch * 1.5).map(({ x, y }) => ({
        ...{ ...base, staffId: p.arborId, x: at.x + x, y: at.y + y, radius: p.pitch * 0.42 },
      })),
    ];
  },
  others: (p) => [{ arborId: p.outId, at: atOther(p), half: chainHalf(p), radius: outer(p, p.outTeeth) }],
  inertia: (p) => discInertia(sprocketRadius(p.pitch, p.teeth), p.width, 7850, 0.6),
  joints: (p, design) => {
    const run = chainRun(p, design);
    if (!run) return [];
    const [a, b] = [evenRadius(p.pitch, p.teeth), evenRadius(p.pitch, p.outTeeth)];
    const { wrap } = run;
    const flip = p.flip ?? 1;
    const before = a * wrap.arcs[0] + wrap.run;
    return [
      {
        ...{ id: p.id, part: p, efficiency: EFFICIENCY, backward: EFFICIENCY },
        terms: [
          { body: p.arborId, k: p.teeth / p.outTeeth },
          { body: p.outId, k: -flip },
        ],
        // The same row of rollers lies in the seats of both sprockets.
        phase: (to, other) =>
          to === p.outId
            ? flip * (wrap.from[1] + (a * (other - wrap.from[0]) - before) / b)
            : wrap.from[0] + (before + b * (flip * other - wrap.from[1])) / a,
      },
    ];
  },
  review: (p, context) => {
    reviewBeside(p, context);
    const to = besideOf(context.design, p.arborId, p.outId);
    if (to && to.distance < outer(p, p.teeth) + outer(p, p.outTeeth))
      context.say('error', `The sprockets of ${p.name} touch each other. Give them fewer teeth.`, p.id);
  },
  fields: (p, design) => {
    const name = (id: string) => design.arbors.find((a) => a.id === id)?.name ?? '';
    const teeth = { type: 'number', whole: true, buttons: true, min: 9, max: 150 } as const;
    const run = chainRun(p, design);
    const slack = run ? run.links * p.pitch - run.wrap.length : 0;
    return [
      { ...teeth, label: `Teeth on ${name(p.arborId)}`, value: p.teeth, to: (v: number) => ({ teeth: v }) },
      {
        ...teeth,
        label: `Teeth on ${name(p.outId)}`,
        value: p.outTeeth,
        to: (v: number) => ({ outTeeth: v }),
      },
      {
        ...{ type: 'fact', label: p.outTeeth >= p.teeth ? 'Slows down by' : 'Speeds up by' },
        text: `${Number((Math.max(p.teeth, p.outTeeth) / Math.min(p.teeth, p.outTeeth)).toFixed(3))} : 1`,
      },
      {
        type: 'number',
        ...{ label: 'Pitch', value: p.pitch, unit: 'mm', min: 0.1, step: 0.5, deep: true },
        to: (pitch) => ({ pitch, width: tidy((p.width * pitch) / p.pitch) }),
      },
      ...(run
        ? [
            { type: 'fact' as const, label: 'Links', text: String(run.links), deep: true },
            {
              ...{ type: 'fact' as const, label: slack < 0 ? 'Too tight by' : 'Slack', deep: true },
              text: `${Math.abs(slack).toFixed(1)} mm`,
            },
          ]
        : []),
    ];
  },
};

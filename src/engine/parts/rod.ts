import { addPart, type Made, outside, settleOutside } from '../compose';
import { arborOf, type Design, type Part } from '../design';
import type { Disc } from '../frame';
import type { Vec2 } from '../gear';
import { capsule, circle } from '../outline';
import { apartFor, arborBeside, atOther, besideOf, type Joining, reviewBeside, seated } from './beside';
import { placed, slab } from './bodies';
import { layersOf, pinOn, SIDES, type Side } from './rails';
import { fine, plain, sizeOf, tidy } from './size';
import { type Body, MACHINES, type SpecOf } from './types';

/** A straight bar from the crank pin of one arbor to that of another, so that both turn as one. */
export interface RodPart extends Joining {
  kind: 'rod';
  /** From the middle of an arbor to its pin. The pins of rail wheels go before it. */
  crank: number;
  /** Degrees to the pins at the start. */
  pin: number;
  thickness: number;
  /** Set when it hangs on the pins of rail wheels, on this side of the frame. */
  side?: Side;
}

/** Joints with oil in them. */
const EFFICIENCY = 0.99;

/** Where it takes hold of its arbors: on a wheel that has a pin, or else on a crank of its own. */
export function gripOf(p: RodPart, design: Design) {
  const [first, second] = [p.arborId, p.outId].map((id) => pinOn(design, id, p.side));
  const wheel = first ?? second;
  return {
    crank: wheel?.crank ?? p.crank,
    pin: ((wheel?.pin ?? p.pin) * Math.PI) / 180,
    /** Whether it brings a crank for the first and for the second arbor. */
    own: [!first, !second] as const,
  };
}

/** Half the height of the bar, the radius of the eyes at its ends, and the thickness of its own cranks. */
export const rodSizes = (p: Pick<RodPart, 'thickness'>) => ({
  bar: p.thickness * 0.85,
  eye: p.thickness * 1.5,
  pin: p.thickness * 0.75,
  web: p.thickness * 1.6,
});
/** Cranks behind it and a little air, or the bar alone. */
const thickOf = (p: RodPart) => (p.side ? p.thickness : p.thickness * 2.8);
/** How far the middle of the bar is in front of the middle of the whole. */
export const barAt = (p: RodPart) => (thickOf(p) - p.thickness) / 2;

/** Other rods that turn on a pin of this one. One is forked there, and holds the other in the middle. */
export const sharing = (p: RodPart, design: Design) =>
  design.parts.filter(
    (q): q is RodPart =>
      q.kind === 'rod' &&
      q.id !== p.id &&
      q.side !== undefined &&
      q.side === p.side &&
      [q.arborId, q.outId].some((id) => id === p.arborId || id === p.outId),
  );
/** Whether it is the forked one of two rods on an arbor: the one that came later. */
export const isForked = (p: RodPart, design: Design, arborId: string) =>
  sharing(p, design).some(
    (q) => [q.arborId, q.outId].includes(arborId) && design.parts.indexOf(q) < design.parts.indexOf(p),
  );

/** The arm of a crank, from a round end on the arbor to one around the pin. */
export function crankArm(crank: number, shaft: number, pin: number): Vec2[] {
  const [wide, narrow] = [shaft * 1.7, pin * 1.6];
  const lean = Math.asin(Math.max(-1, Math.min(1, (wide - narrow) / crank)));
  const edge = Math.PI / 2 - lean;
  const arc = (x: number, r: number, from: number, to: number) =>
    Array.from({ length: 25 }, (_, i): Vec2 => {
      const a = from + ((to - from) * i) / 24;
      return [x + r * Math.cos(a), r * Math.sin(a)];
    });
  if (crank <= Math.abs(wide - narrow)) return circle(crank + narrow, 48);
  return [...arc(crank, narrow, -edge, edge), ...arc(0, wide, edge, 2 * Math.PI - edge)];
}

function joinOn(design: Design, arborId: string, outId: string, side: Side | undefined): Made {
  const u = sizeOf(design);
  const thickness = tidy(5 * u);
  const wheel = pinOn(design, arborId, side) ?? pinOn(design, outId, side);
  const { distance } = besideOf(design, arborId, outId) ?? { distance: 100 * u };
  const crank = wheel?.crank ?? tidy(Math.min(25 * u, distance * 0.3));
  const part = { kind: 'rod' as const, at: 0, outId, crank, pin: wheel?.pin ?? 30, thickness };
  if (side) {
    const at = layersOf(design, side).rod;
    const made = addPart(design, 'Coupling rod', arborId, { ...part, side, at });
    return { ...made, design: settleOutside(alike(made.design, made.id)) };
  }
  const trial: RodPart = { ...part, id: '', name: '', arborId };
  const made = addPart(design, 'Coupling rod', arborId, {
    ...{ ...part, ...seated(design, trial) },
    at: over(design, trial),
  });
  return { ...made, design: settleOutside(made.design) };
}

/** Gives both wheels that a new rod joins the same crank and the same place for their pins. */
function alike(design: Design, rodId: string): Design {
  const rod = design.parts.find((p): p is RodPart => p.id === rodId && p.kind === 'rod');
  if (!rod) return design;
  const ids = [rod.arborId, rod.outId];
  const own = design.parts.map((p): Part => {
    if (p.kind !== 'railwheel' || p.crank === 0 || p.side !== rod.side || !ids.includes(p.arborId)) return p;
    return { ...p, crank: rod.crank, pin: rod.pin };
  });
  return { ...design, parts: own };
}

/** On top of everything on both arbors, so that these can end behind it. */
function over(design: Design, p: RodPart): number {
  const { eye } = rodSizes(p);
  const half = thickOf(p) / 2;
  const [a, b] = [arborOf(design, p.arborId), arborOf(design, p.outId)];
  if (a.lying || b.lying) return p.at;
  const rest = { ...design, parts: design.parts.filter((q) => q.id !== p.id) };
  return Math.max(...[a, b].map((arbor) => outside(rest, arbor, p.crank + eye, half)));
}

/** Sides on which wheels with pins wait for a rod between two arbors. */
const waiting = (design: Design, arborId: string, outId: string) =>
  SIDES.filter(
    (side) =>
      pinOn(design, arborId, side) &&
      pinOn(design, outId, side) &&
      !design.parts.some(
        (p) =>
          p.kind === 'rod' &&
          p.side === side &&
          [p.arborId, p.outId].includes(arborId) &&
          [p.arborId, p.outId].includes(outId),
      ),
  );

function join(all: Design, arborId: string, outId: string): Made {
  const sides = waiting(all, arborId, outId);
  const [first, ...others] = sides;
  const made = joinOn(all, arborId, outId, first);
  // Rail wheels have one on each side, as every locomotive does.
  const design = others.reduce((d, side) => joinOn(d, arborId, outId, side).design, made.design);
  return { design, id: made.id };
}

function refuse(design: Design, arborId: string, outId: string): string | null {
  const why = apartFor(design, arborId, outId);
  if (why) return why;
  if (arborOf(design, arborId).lying) return 'The rod needs arbors that stand upright. Stand these up first.';
  const joined = design.parts.some(
    (p) => p.kind === 'rod' && [p.arborId, p.outId].includes(arborId) && [p.arborId, p.outId].includes(outId),
  );
  if (joined && waiting(design, arborId, outId).length === 0) return 'A rod joins these two already.';
  const sizes = SIDES.flatMap((side) => {
    const [a, b] = [pinOn(design, arborId, side), pinOn(design, outId, side)];
    return a && b ? [Math.abs(a.radius - b.radius)] : [];
  });
  return sizes.some((d) => d > 1e-3)
    ? 'A rod makes both wheels turn as one, so they need the same diameter.'
    : null;
}

export const rod: SpecOf<'rod'> = {
  label: 'Coupling rod',
  tool: {
    label: 'Coupling rod',
    shelf: 'Links and couplings',
    kinds: MACHINES,
    text: 'An arm from one crank pin to another, so that two axles turn as one. It moves as on a steam locomotive',
    words: 'side rod arm bar link train locomotive wheels parallel crank connecting moving arms',
    second: 'Now click the arbor that turns along, or an empty spot.',
  },
  join,
  refuse,
  add: (design, arborId) => {
    const made = arborBeside(design, arborId, 100 * sizeOf(design));
    return join(made.design, arborId, made.id);
  },
  links: ['outId'],
  beside: true,
  fit: (p, design) => ({ ...p, ...seated(design, p) }),
  numbers: {
    ...{ crank: [1e-3, 1e5], pin: [-1e5, 1e5], thickness: [1e-3, 1e5], 'shift?': [-1e6, 1e6] },
  },
  size: (p) => `Cranks of ${plain(p.crank)}, ${plain(p.thickness)} thick`,
  outside: true,
  follows: (p) => p.side !== undefined,
  settle: (p, design) => {
    if (p.side) {
      const at = layersOf(design, p.side).rod;
      return at === p.at ? p : { ...p, at };
    }
    const free = over(design, p);
    return free > p.at ? { ...p, at: free } : p;
  },
  hangs: (p) => p.side !== undefined,
  halfHeight: (p) => thickOf(p) / 2,
  reach: (p) => p.crank + rodSizes(p).eye,
  // The arbors end in the cranks, so that the bar can pass in front of them.
  span: (p, arborId) => {
    const low = (arborId === p.outId ? atOther(p) : p.at) - thickOf(p) / 2;
    return { low, high: low };
  },
  bodies: (p, design) => {
    const to = besideOf(design, p.arborId, p.outId);
    if (!to) return [];
    const { crank, pin, own } = gripOf(p, design);
    const { bar, eye, pin: r, web } = rodSizes(p);
    const [px, py] = [crank * Math.cos(pin), crank * Math.sin(pin)];
    const at = p.at + barAt(p);
    const ends = [
      [px, py],
      [px + to.x, py + to.y],
    ] as const;
    const shared = sharing(p, design).flatMap((q) => [q.arborId, q.outId]);
    // Where two rods turn on one pin, the forked one leaves the middle to the other.
    const holds = [p.arborId, p.outId].map((id) => ({
      fork: isForked(p, design, id),
      thick: p.thickness * (shared.includes(id) ? 0.44 : 1),
    }));
    const [dx, dy] = [to.x / to.distance, to.y / to.distance];
    const inset = holds.map((h) => (h.fork ? eye * 1.05 : r));
    const [i0 = 0, i1 = 0] = inset;
    const list: Body[] = [
      slab(
        capsule(px + dx * i0, py + dy * i0, px + to.x - dx * i1, py + to.y - dy * i1, bar).map(
          ([x, y]): Vec2 => [x, y],
        ),
        [],
        at,
        p.thickness * 0.6,
      ),
    ];
    for (const [i, [x, y]] of ends.entries()) {
      const { fork, thick } = holds[i] as (typeof holds)[0];
      const ring = [placed(circle(r, 40), x, y)];
      const eyes = placed(circle(eye, 56), x, y);
      if (!fork) list.push(slab(eyes, ring, at, thick));
      else
        for (const s of [-1, 1]) list.push(slab(eyes, ring, at + s * p.thickness * 0.38, p.thickness * 0.24));
    }
    for (const [i, id] of [p.arborId, p.outId].entries()) {
      if (!own[i]) continue;
      const shaft = arborOf(design, id).diameter / 2;
      const [x, y] = i === 0 ? [0, 0] : [to.x, to.y];
      list.push(
        slab(
          placed(crankArm(crank, shaft, r), x, y, pin),
          [placed(circle(shaft, 40), x, y)],
          p.at - thickOf(p) / 2 + web / 2,
          web,
        ),
      );
    }
    return list;
  },
  discs: (p, at, design) => {
    const to = besideOf(design, p.arborId, p.outId);
    const { crank, own } = gripOf(p, design);
    const { bar, eye, web } = rodSizes(p);
    const mates = sharing(p, design).map((q) => q.id);
    const [low, high] = [p.at + barAt(p) - p.thickness / 2, p.at + barAt(p) + p.thickness / 2];
    // Every point of the bar goes round in a circle as large as the cranks.
    const spot = (staffId: string, x: number, y: number, r: number): Disc => ({
      ...{ partId: p.id, staffId, x: at.x + x, y: at.y + y, radius: crank + r, low, high },
      ...{ gear: false, mates },
    });
    const crankAt = (staffId: string, x: number, y: number): Disc => ({
      ...spot(staffId, x, y, eye),
      ...{ low: p.at - thickOf(p) / 2, high: p.at - thickOf(p) / 2 + web },
    });
    if (!to) return [spot(p.arborId, 0, 0, eye)];
    const steps = Math.max(1, Math.ceil(to.distance / (crank * 0.8)));
    return [
      spot(p.arborId, 0, 0, eye),
      spot(p.outId, to.x, to.y, eye),
      ...Array.from({ length: steps - 1 }, (_, i) =>
        spot(p.arborId, (to.x * (i + 1)) / steps, (to.y * (i + 1)) / steps, bar),
      ),
      ...(own[0] ? [crankAt(p.arborId, 0, 0)] : []),
      ...(own[1] ? [crankAt(p.outId, to.x, to.y)] : []),
    ];
  },
  others: (p) => [
    {
      ...{ arborId: p.outId, at: atOther(p), half: thickOf(p) / 2 },
      radius: p.crank + rodSizes(p).eye,
    },
  ],
  joints: (p, design) =>
    besideOf(design, p.arborId, p.outId)
      ? [
          {
            ...{ id: p.id, part: p, efficiency: EFFICIENCY, backward: EFFICIENCY },
            terms: [
              { body: p.arborId, k: 1 },
              { body: p.outId, k: -(p.flip ?? 1) },
            ],
          },
        ]
      : [],
  review: (p, context) => {
    reviewBeside(p, context);
    const { design, say } = context;
    if (arborOf(design, p.arborId).lying)
      say('warning', `${p.name} needs arbors that stand upright, not lying ones.`, p.id);
    const [a, b] = [pinOn(design, p.arborId, p.side), pinOn(design, p.outId, p.side)];
    if (a && b && (Math.abs(a.crank - b.crank) > 1e-6 || Math.abs(a.pin - b.pin) > 1e-6))
      say(
        'error',
        `${p.name} cannot turn: the pins of ${a.name} and ${b.name} are not in the same place on their wheels.`,
        p.id,
        a.id,
        b.id,
      );
  },
  fields: (p, design) => {
    const mm = fine(design);
    const to = besideOf(design, p.arborId, p.outId);
    const { crank, own } = gripOf(p, design);
    const length = {
      type: 'fact' as const,
      ...{ label: 'Length of the rod', text: `${(to?.distance ?? 0).toFixed(1)} mm` },
    };
    const thick = {
      type: 'number' as const,
      ...{ ...mm, label: 'Thickness', value: p.thickness, deep: true },
      to: (thickness: number) => ({ thickness }),
    };
    // On a wheel, the place of the pin belongs to that wheel.
    if (!own[0] || !own[1])
      return [
        length,
        { type: 'fact', label: 'Middle to the crank pin', text: `${plain(crank)} mm, as on its wheels` },
        thick,
      ];
    return [
      {
        type: 'number',
        ...{ ...mm, label: 'Middle to the crank pin', value: p.crank },
        to: (v) => ({ crank: v }),
      },
      length,
      {
        type: 'number',
        ...{ label: 'Pin stands at', value: p.pin, unit: '°', step: 15, deep: true },
        to: (pin) => ({ pin }),
      },
      thick,
    ];
  },
};

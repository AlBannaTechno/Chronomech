import { addPart } from '../compose';
import { arborOf } from '../design';
import type { Vec2 } from '../gear';
import { circle } from '../outline';
import { placed } from './bodies';
import { halves } from './clutch';
import { inLineWith } from './place';
import { discInertia, fine, plain, sizeOf, tidy } from './size';
import { MACHINES, type OnArbor, type SpecOf } from './types';

/**
 * A cycloidal gear. A bearing that sits off its middle swings two lobed discs around inside a ring of pins.
 * They have one lobe less than there are pins, so they roll back by one lobe for each turn. Pins through wide
 * holes in the discs take off the slow turn alone.
 */
export interface CycloidalPart extends OnArbor {
  kind: 'cycloidal';
  /** The arbor that comes out, in line with the one that goes in. */
  outId: string;
  /** Pins in the ring. */
  pins: number;
  /** Radius of the circle that they stand on. */
  radius: number;
  width: number;
  /** Radius of a pin, and how far the bearing is off its middle. Left out, they follow from the rest. */
  pin?: number;
  off?: number;
  /** What turns the arbor that comes out. The other one stands still. */
  out?: 'discs' | 'ring';
}

const TAU = Math.PI * 2;
/** Pins that take off the slow turn. */
export const TAKERS = 6;
const EFFICIENCY = 0.92;
const BACKWARD = 0.88;

export const lobesOf = (p: Pick<CycloidalPart, 'pins'>) => p.pins - 1;
/** Turns that go in for one that comes out. */
export const turnsOf = (p: Pick<CycloidalPart, 'pins' | 'out'>) => (p.out === 'ring' ? p.pins : p.pins - 1);

type Shape = Pick<CycloidalPart, 'pins' | 'radius' | 'pin' | 'off'>;
/** All sizes that follow from the pins and the circle they stand on, mm. */
export function cycloidSizes(p: Shape) {
  const { radius: r, pins } = p;
  const off = p.off ?? (r / pins) * 0.62;
  const pin = p.pin ?? Math.min(r * Math.sin(Math.PI / pins) * 0.42, tightest(r, pins, off) * 0.7);
  const root = r - off - pin;
  const hub = root * 0.36;
  const circleOf = (hub + root) / 2;
  const hole = Math.min((root - hub) * 0.4, circleOf * Math.sin(Math.PI / TAKERS) * 0.8);
  return { off, pin, root, hub, takers: circleOf, hole, taker: hole - off, outer: r + pin * 1.3 + r * 0.06 };
}

/** The path of a pin's middle as the disc sees it, and which way is in. */
function path(r: number, pins: number, off: number, a: number) {
  const x = r * Math.cos(a) - off * Math.cos(pins * a);
  const y = r * Math.sin(a) - off * Math.sin(pins * a);
  const dx = -r * Math.sin(a) + pins * off * Math.sin(pins * a);
  const dy = r * Math.cos(a) - pins * off * Math.cos(pins * a);
  return { x, y, dx, dy };
}

const known = new Map<string, number>();
/** Smallest radius of the outward curves of that path. A thicker pin would cut the lobes away. */
export function tightest(r: number, pins: number, off: number): number {
  const key = `${r} ${pins} ${off}`;
  const found = known.get(key);
  if (found !== undefined) return found;
  let least = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= 400; i++) {
    const a = ((i / 400) * TAU) / (pins - 1);
    const { dx, dy } = path(r, pins, off, a);
    const ddx = -r * Math.cos(a) + pins * pins * off * Math.cos(pins * a);
    const ddy = -r * Math.sin(a) + pins * pins * off * Math.sin(pins * a);
    const bend = (dx * ddy - dy * ddx) / Math.hypot(dx, dy) ** 3;
    if (bend > 0) least = Math.min(least, 1 / bend);
  }
  known.set(key, least);
  return least;
}

/** One disc around its own middle, with a gap for the pin at zero. */
export function lobedDisc(p: Shape, steps = 20): Vec2[] {
  const { off, pin } = cycloidSizes(p);
  const count = (p.pins - 1) * steps;
  return Array.from({ length: count }, (_, i): Vec2 => {
    const { x, y, dx, dy } = path(p.radius, p.pins, off, (i / count) * TAU);
    const l = Math.hypot(dx, dy);
    return [x - (pin * dy) / l, y + (pin * dx) / l];
  });
}

/**
 * Where a disc stands for the angles of the two arbors: its middle, and how far its lobes and its holes have
 * turned. The second disc swings on the other side, so that nothing shakes.
 */
export function discPose(p: Shape & Pick<CycloidalPart, 'out'>, which: 0 | 1, input: number, output: number) {
  const { off } = cycloidSizes(p);
  const a = input + which * Math.PI;
  const holes = p.out === 'ring' ? 0 : output;
  return { x: off * Math.cos(a), y: off * Math.sin(a), holes, lobes: holes - (which * Math.PI) / lobesOf(p) };
}

const around = (count: number, r: number, size: number) =>
  Array.from({ length: count }, (_, i) => {
    const a = (i / count) * TAU;
    return placed(circle(size, 40), r * Math.cos(a), r * Math.sin(a));
  });
export const holesIn = (p: Shape) => {
  const s = cycloidSizes(p);
  return around(TAKERS, s.takers, s.hole);
};

export const cycloidal: SpecOf<'cycloidal'> = {
  label: 'Cycloidal gear',
  tool: {
    label: 'Cycloidal',
    shelf: 'Arbors and gears',
    kinds: MACHINES,
    text: 'Lobed discs that roll inside a ring of pins: a large reduction that takes hard knocks',
    words: 'cycloid cyclo drive robot arm joint reduction speed reducer eccentric pins lobes rv',
  },
  add: (design, arborId) => {
    const u = sizeOf(design);
    const shape = { pins: 16, radius: tidy(42 * u) };
    const width = tidy(26 * u);
    const { outer } = cycloidSizes(shape);
    const { next, outId, at } = inLineWith(design, arborId, 'Joint shaft', outer, width);
    return addPart(next, 'Cycloidal gear', arborId, { kind: 'cycloidal', at, outId, width, ...shape });
  },
  links: ['outId'],
  numbers: {
    ...{ pins: [4, 400], radius: [1e-3, 1e5], width: [1e-3, 1e5] },
    ...{ 'pin?': [1e-4, 1e5], 'off?': [1e-5, 1e5] },
  },
  choices: () => ({ 'out?': ['discs', 'ring'] }),
  size: (p) => `Ø ${plain(tidy(cycloidSizes(p).outer * 2))} × ${plain(p.width)}, ${turnsOf(p)}:1`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => cycloidSizes(p).outer,
  span: halves,
  inertia: (p) => discInertia(cycloidSizes(p).hub, p.width * 0.5, 7850),
  joints: (p) => {
    const k = p.out === 'ring' ? -p.pins : p.pins - 1;
    return [
      {
        ...{ id: p.id, part: p, efficiency: EFFICIENCY, backward: BACKWARD },
        terms: [
          { body: p.arborId, k: 1 },
          { body: p.outId, k },
        ],
        phase: (to, other) => (to === p.outId ? -other / k : -k * other),
      },
    ];
  },
  bodies: (p, design) => {
    const s = cycloidSizes(p);
    const bore = Math.min(arborOf(design, p.arborId).diameter / 2, s.hub * 0.8);
    const out = arborOf(design, p.outId).diameter / 2;
    const at = (from: number, to: number) => ({ low: p.at + p.width * from, high: p.at + p.width * to });
    const disc = (which: 0 | 1, from: number, to: number) => {
      const { x, y, lobes, holes } = discPose(p, which, 0, 0);
      return {
        outline: placed(lobedDisc(p), x, y, lobes),
        holes: [placed(circle(s.hub, 64), x, y), ...holesIn(p).map((h) => placed(h, x, y, holes))],
        ...at(from, to),
      };
    };
    return [
      { outline: circle(s.outer, 180), holes: [circle(p.radius + s.pin * 0.4, 180)], ...at(-0.42, 0.2) },
      ...around(p.pins, p.radius, s.pin).map((outline) => ({ outline, holes: [], ...at(-0.42, 0.2) })),
      disc(0, -0.4, -0.12),
      disc(1, -0.1, 0.18),
      ...([0, 1] as const).map((which) => {
        const { x, y } = discPose(p, which, 0, 0);
        const outline = placed(circle(s.hub * 0.98, 64), x, y);
        return { outline, holes: [circle(bore, 48)], ...(which ? at(-0.1, 0.18) : at(-0.4, -0.12)) };
      }),
      ...around(TAKERS, s.takers, s.taker).map((outline) => ({ outline, holes: [], ...at(-0.4, 0.26) })),
      { outline: circle(s.takers + s.taker * 1.3, 128), holes: [circle(out, 48)], ...at(0.26, 0.46) },
    ];
  },
  review: (p, { design, say }) => {
    const s = cycloidSizes(p);
    const { diameter, name } = arborOf(design, p.arborId);
    if (s.off * p.pins >= p.radius * 0.98)
      say(
        'error',
        `The bearing of ${p.name} is too far off its middle for ${p.pins} pins. It can be ${plain(tidy((p.radius / p.pins) * 0.75))} mm at most.`,
        p.id,
      );
    else if (
      s.pin > tightest(p.radius, p.pins, s.off) ||
      s.pin > p.radius * Math.sin(Math.PI / p.pins) * 0.95
    )
      say(
        'error',
        `The pins of ${p.name} are too thick: they would cut the lobes away. Take thinner or fewer pins, or a larger ring.`,
        p.id,
      );
    else if (s.taker < s.off * 0.8)
      say(
        'error',
        `The holes in the discs of ${p.name} leave no room for the pins in them. Bring the bearing closer to the middle.`,
        p.id,
      );
    if (diameter / 2 > s.hub * 0.8)
      say(
        'error',
        `${name} is too thick for ${p.name}. It can be ${plain(tidy(s.hub * 1.6))} mm at most, or the ring has to be larger.`,
        p.id,
      );
  },
  fields: (p, design) => {
    const s = cycloidSizes(p);
    const { unit, step, min } = fine(design);
    return [
      {
        type: 'number',
        ...{ label: 'Pins in the ring', value: p.pins, whole: true, buttons: true, min: 6, max: 120 },
        to: (pins) => ({ pins }),
      },
      { type: 'fact', label: 'Lobes of a disc', text: String(lobesOf(p)) },
      { type: 'fact', label: 'Reduction', text: `${turnsOf(p)}:1` },
      {
        type: 'choice',
        ...{ label: 'Comes out', value: p.out ?? 'discs' },
        options: [
          { value: 'discs', label: 'At the discs, turned around' },
          { value: 'ring', label: 'At the ring, the same way' },
        ],
        to: (v) => ({ out: v === 'ring' ? 'ring' : 'discs' }),
      },
      {
        type: 'number',
        ...{ label: 'Ring radius', value: p.radius, unit, step, min },
        // Sizes that somebody typed keep their share.
        to: (radius) => ({
          radius,
          ...(p.pin === undefined ? {} : { pin: tidy((p.pin * radius) / p.radius) }),
          ...(p.off === undefined ? {} : { off: tidy((p.off * radius) / p.radius) }),
        }),
      },
      { type: 'number', ...fine(design), label: 'Width', value: p.width, to: (width) => ({ width }) },
      {
        type: 'number',
        ...{ label: 'Bearing is off its middle by', value: tidy(s.off), unit, min: min / 10, step: step / 5 },
        ...{ deep: true, to: (off: number) => ({ off }) },
      },
      {
        type: 'number',
        ...{ label: 'Radius of a pin', value: tidy(s.pin), unit, min: min / 10, step: step / 5, deep: true },
        to: (pin) => ({ pin }),
      },
      { type: 'fact', label: 'Efficiency', text: `${EFFICIENCY * 100} %`, deep: true },
    ];
  },
};

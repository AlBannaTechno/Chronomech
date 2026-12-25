import { arborOf, type Design } from '../design';
import type { Vec2 } from '../gear';
import { capsule, circle } from '../outline';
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
import { discInertia, fine, sizeOf, tidy } from './size';
import { MACHINES, type SpecOf } from './types';

/**
 * A pin that turns all the time and moves a slotted wheel on by one slot in each turn. In between, a round
 * shoulder holds the wheel still.
 */
export interface GenevaPart extends Joining {
  kind: 'geneva';
  slots: number;
  /** Of the slotted wheel. The arm with the pin is as thick again, below it. */
  width: number;
  /** Between the arbors, which sets all sizes. It follows them. */
  distance: number;
}

const TAU = Math.PI * 2;

export const shapeOf = (p: Pick<GenevaPart, 'slots' | 'distance' | 'width'>) => {
  const half = Math.PI / p.slots;
  const [arm, wheel] = [p.distance * Math.sin(half), p.distance * Math.cos(half)];
  const pin = Math.min(arm * 0.13, p.distance * 0.06);
  // The hollows leave a good part of the rim beside each slot.
  const [c, hollow] = [p.distance, half * 0.6];
  const shoulder = Math.sqrt(c * c + wheel * wheel - 2 * c * wheel * Math.cos(hollow));
  return {
    ...{ half, arm, wheel, pin },
    /** Radius of the shoulder that holds the wheel between two steps. */
    shoulder: Math.min(arm - pin * 1.7, shoulder),
    /** Where a slot ends, from the middle of the wheel. */
    root: p.distance - arm - pin * 1.25,
  };
};

/**
 * Angle of the wheel and its speed, for each angle of the arm, as seen along the first arbor. Slot zero of
 * the wheel then lies at that angle.
 */
export function wheelAt(p: GenevaPart, towards: number, arm: number): { angle: number; rate: number } {
  const { half, arm: r } = shapeOf(p);
  const c = p.distance;
  const turns = Math.round((arm - towards) / TAU);
  const a = arm - towards - turns * TAU;
  const reach = Math.PI / 2 - half;
  const inside = Math.abs(a) < reach;
  const lean = inside ? Math.atan2(r * Math.sin(a), c - r * Math.cos(a)) : Math.sign(a) * half;
  const rate = inside ? -(c * r * Math.cos(a) - r * r) / (c * c + r * r - 2 * c * r * Math.cos(a)) : 0;
  return { angle: towards + Math.PI - turns * 2 * half - lean, rate };
}

/** The slotted wheel, with a slot at angle zero. */
export function wheelOutline(p: GenevaPart): Vec2[] {
  const { half, wheel, pin, shoulder, root } = shapeOf(p);
  const slot = pin * 1.06;
  const points: Vec2[] = [];
  const turn = ([x, y]: Vec2, a: number): Vec2 => [
    x * Math.cos(a) - y * Math.sin(a),
    x * Math.sin(a) + y * Math.cos(a),
  ];
  // The shoulder of the arm fits into a hollow between two slots.
  const hollow = shoulder * 1.02;
  const c = p.distance;
  const cos = (c * c + wheel * wheel - hollow * hollow) / (2 * c * wheel);
  const open = cos < 1 ? Math.acos(cos) : 0;
  const mouth = Math.asin(Math.min(1, slot / wheel));
  for (let i = 0; i < p.slots; i++) {
    const at = i * 2 * half;
    for (let j = 0; j <= 10; j++) {
      const a = Math.PI * 1.5 - (Math.PI * j) / 10;
      points.push(turn([root + slot * Math.cos(a), slot * Math.sin(a)], at));
    }
    const rim = (from: number, to: number) => {
      for (let j = 0; j <= 6; j++) {
        const a = from + ((to - from) * j) / 6;
        points.push(turn([wheel * Math.cos(a), wheel * Math.sin(a)], at));
      }
    };
    rim(mouth, Math.max(mouth, half - open));
    if (open > 0) {
      const spread = Math.asin(Math.min(1, (wheel * Math.sin(open)) / hollow));
      for (let j = 1; j < 16; j++) {
        const a = Math.PI + spread - (2 * spread * j) / 16;
        const [x, y] = [c + hollow * Math.cos(a), hollow * Math.sin(a)];
        points.push(turn([x, y], at + half));
      }
    }
    rim(Math.min(2 * half - mouth, half + open), 2 * half - mouth);
  }
  return points;
}

/** The shoulder on the arm, cut away where the wheel turns past. The pin is at angle zero. */
export function shoulderOutline(p: GenevaPart): Vec2[] {
  const { wheel, shoulder } = shapeOf(p);
  const c = p.distance;
  const clear = wheel * 1.03;
  const cos = (c * c + shoulder * shoulder - clear * clear) / (2 * c * shoulder);
  const open = Math.acos(Math.max(-1, Math.min(1, cos)));
  const spread = Math.asin(Math.min(1, (shoulder * Math.sin(open)) / clear));
  return [
    ...Array.from({ length: 61 }, (_, i): Vec2 => {
      const a = open + ((TAU - 2 * open) * i) / 60;
      return [shoulder * Math.cos(a), shoulder * Math.sin(a)];
    }),
    ...Array.from({ length: 21 }, (_, i): Vec2 => {
      const a = Math.PI + spread - (2 * spread * i) / 20;
      return [c + clear * Math.cos(a), clear * Math.sin(a)];
    }),
  ];
}

function join(design: Design, arborId: string, outId: string) {
  const { distance } = besideOf(design, arborId, outId) ?? { distance: 100 * sizeOf(design) };
  const width = tidy(Math.min(8 * sizeOf(design), distance * 0.1));
  const shape = { slots: 4, width, distance: tidy(distance) };
  const { arm, wheel, pin } = shapeOf(shape);
  const at = placeFor(design, [arborId, arm + pin * 1.6], [outId, wheel], width);
  return putBetween(design, 'Geneva drive', arborId, { kind: 'geneva', at, outId, ...shape });
}

const towards = (p: GenevaPart, design: Design) => besideOf(design, p.arborId, p.outId)?.angle ?? 0;

export const geneva: SpecOf<'geneva'> = {
  label: 'Geneva drive',
  tool: {
    label: 'Geneva drive',
    shelf: 'Special motions',
    kinds: MACHINES,
    text: 'Turns the second arbor one step at a time, and holds it still in between',
    words: 'maltese cross intermittent index step stop film projector',
    second: 'Now click the arbor that should move in steps, or an empty spot. The size follows the distance.',
  },
  join,
  refuse: apartFor,
  add: (design, arborId) => {
    const made = arborBeside(design, arborId, 100 * sizeOf(design));
    return join(made.design, arborId, made.id);
  },
  links: ['outId'],
  beside: true,
  fit: (p, design) => ({
    ...{ ...p, ...seated(design, p) },
    distance: tidy(besideOf(design, p.arborId, p.outId)?.distance ?? p.distance),
  }),
  numbers: { slots: [3, 24], width: [1e-3, 1e5], distance: [1e-3, 1e6], 'shift?': [-1e6, 1e6] },
  size: (p) => `${p.slots} slots, Ø ${(2 * shapeOf(p).wheel).toFixed(1)}`,
  halfHeight: (p) => p.width,
  reach: (p) => shapeOf(p).arm + shapeOf(p).pin * 1.6,
  span: (p, arborId) => {
    if (arborId !== p.outId) return { low: p.at - p.width, high: p.at + p.width };
    const ends = [atOther(p), atOther({ ...p, at: p.at + p.width })];
    return { low: Math.min(...ends), high: Math.max(...ends) };
  },
  bodies: (p, design) => {
    const bore = (id: string) => circle(arborOf(design, id).diameter / 2, 48);
    const to = besideOf(design, p.arborId, p.outId);
    const { arm, pin, shoulder } = shapeOf(p);
    const wide = Math.max(pin * 1.6, shoulder * 0.5);
    const own = bore(p.arborId);
    return [
      slab(capsule(-shoulder * 0.5, 0, arm, 0, wide), [own], p.at - p.width / 2, p.width * 0.8),
      slab(shoulderOutline(p), [own], p.at + p.width / 2, p.width),
      slab(placed(circle(pin, 48), arm, 0), [], p.at + p.width / 4, p.width * 1.5),
      ...(to
        ? [
            slab(
              placed(wheelOutline(p), to.x, to.y),
              [placed(bore(p.outId), to.x, to.y)],
              p.at + p.width / 2,
              p.width * 0.8,
            ),
          ]
        : []),
    ];
  },
  discs: (p, at, design) => {
    const to = besideOf(design, p.arborId, p.outId);
    const { arm, wheel, pin, shoulder } = shapeOf(p);
    const base = { partId: p.id, gear: false };
    const upper = { low: p.at, high: p.at + p.width };
    const own = { ...base, staffId: p.arborId, x: at.x, y: at.y };
    return [
      { ...own, low: p.at - p.width, high: p.at, radius: arm + pin * 1.6 },
      { ...own, ...upper, radius: shoulder },
      ...(to ? [{ ...base, ...upper, staffId: p.outId, x: at.x + to.x, y: at.y + to.y, radius: wheel }] : []),
    ];
  },
  others: (p) => [
    {
      ...{ arborId: p.outId, at: atOther({ ...p, at: p.at + p.width / 2 }), half: p.width / 2 },
      radius: shapeOf(p).wheel,
    },
  ],
  inertia: (p) => discInertia(shapeOf(p).arm, p.width, 7850, 0.5),
  joints: (p, design) => {
    if (!besideOf(design, p.arborId, p.outId)) return [];
    const flip = p.flip ?? 1;
    return [
      {
        ...{ id: p.id, part: p, efficiency: 1, slip: {} },
        // On average. The effort below says what happens at each moment.
        terms: [
          { body: p.arborId, k: 1 / p.slots },
          { body: p.outId, k: flip },
        ],
        aim: { every: TAU / p.slots, to: (angle) => flip * wheelAt(p, towards(p, design), angle).angle },
      },
    ];
  },
  efforts: (p, context) => {
    const way = towards(p, context.design);
    const flip = p.flip ?? 1;
    const step = TAU / p.slots;
    const speed = Math.max(still(context, p.outId) * 1e3, 1e-3);
    // Stiff enough that the pin never leaves the slot by more than a hair.
    const hold = (Math.max(context.strength(p.outId), context.strength(p.arborId)) * 1e5) / speed;
    return [
      {
        ...{ part: p, at: (v) => [-hold * v, -hold] },
        terms: [
          { body: p.outId, k: 1 },
          { body: p.arborId, k: flip / p.slots },
        ],
        pose: (angleOf, speedOf, dt) => {
          const [arm, turns] = [angleOf(p.arborId), speedOf(p.arborId)];
          const { rate } = wheelAt(p, way, arm + (turns * dt) / 2);
          const off = flip * wheelAt(p, way, arm).angle - angleOf(p.outId);
          const left = off - step * Math.round(off / step);
          const most = Math.abs(turns) + speed * 0.01;
          return {
            terms: [
              { body: p.outId, k: 1 },
              { body: p.arborId, k: -flip * rate },
            ],
            lead: Math.max(-most, Math.min(most, left / dt)),
          };
        },
      },
    ];
  },
  review: reviewBeside,
  fields: (p, design) => {
    const rests = 1 / 2 + 1 / p.slots;
    return [
      {
        type: 'choice',
        ...{ label: 'Steps in one turn', value: p.slots },
        options: [3, 4, 5, 6, 8].map((n) => ({ value: n, label: String(n) })),
        to: (slots) => ({ slots: Number(slots) }),
      },
      { type: 'fact', label: 'Stands still for', text: `${Math.round(rests * 100)}% of the time` },
      { type: 'fact', label: 'Distance of the arbors', text: `${p.distance.toFixed(1)} mm` },
      {
        type: 'number',
        ...fine(design),
        label: 'Thickness',
        value: p.width,
        deep: true,
        to: (width) => ({ width }),
      },
      {
        type: 'fact',
        ...{ label: 'Fastest moment', deep: true },
        text: `${Math.abs(wheelAt(p, 0, 0).rate).toFixed(2)} times the arm`,
      },
    ];
  },
};

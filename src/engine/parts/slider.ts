import { addPart } from '../compose';
import { arborOf } from '../design';
import type { Vec2 } from '../gear';
import { circle } from '../outline';
import { box, placed, slab } from './bodies';
import { beyond, still } from './place';
import { discInertia, fine, plain, sizeOf, tidy } from './size';
import { averageOf, peakOf, type Stroke, strokeEffort } from './stroke';
import { MACHINES, type OnArbor, type SpecOf } from './types';

/**
 * A disc that sits off its middle on the arbor, and a rod that pushes a block back and forth in a straight
 * guide. The disc is a crank whose pin is thicker than the arbor, so the arbor can go on behind it.
 */
export interface SliderPart extends OnArbor {
  kind: 'slider';
  /** From the arbor to the middle of the disc, half of the stroke. */
  radius: number;
  /** From the middle of the disc to the pin in the block. */
  rod: number;
  /** Direction from the arbor to the block, degrees. */
  angle: number;
  /** Thickness of all of it, along the arbor. */
  width: number;
  /** What the block works against, N, and what it weighs, kg. */
  force: number;
  mass: number;
  works: 'out' | 'back' | 'both';
}

const RAD = Math.PI / 180;
/** Share of the load that is lost on the way, in the guide and the pins. */
const LOSS = 0.04;

/** Distance of the block from the arbor, for an angle of the arbor in radians. */
export function blockAt(p: Pick<SliderPart, 'radius' | 'rod' | 'angle'>, angle: number): Stroke {
  const { radius: r, rod: l } = p;
  const a = angle - p.angle * RAD;
  const [s, c] = [Math.sin(a), Math.cos(a)];
  const k = r / l;
  const q = Math.sqrt(Math.max(1e-6, 1 - k * k * s * s));
  return {
    x: r * c + l * q,
    dx: -r * s - (r * k * s * c) / q,
    ddx: -r * c - r * k * ((c * c - s * s) / q + (k * k * s * s * c * c) / q ** 3),
  };
}
/** Radius of the disc, and of the ring that runs around it at the end of the rod. */
export const discOf = (p: Pick<SliderPart, 'radius'>) => ({ disc: p.radius * 1.4, ring: p.radius * 1.66 });
const room = (p: SliderPart) => p.radius + discOf(p).ring;
/** Half the size of the block along its way and across it. */
export const blockOf = (p: SliderPart) => ({ long: p.radius * 0.55, wide: p.radius * 0.6 });
const loads = (p: SliderPart) => ({
  law: (angle: number) => blockAt(p, angle),
  out: p.force * (p.works === 'back' ? LOSS : 1 + LOSS),
  back: p.force * (p.works === 'out' ? LOSS : 1 + LOSS),
});

export const slider: SpecOf<'slider'> = {
  label: 'Crank and slider',
  tool: {
    label: 'Crank and slider',
    shelf: 'Special motions',
    kinds: MACHINES,
    text: 'Pushes a block back and forth, as in a press, a pump or a saw',
    words: 'piston connecting rod press pump reciprocating stroke eccentric saw',
  },
  add: (design, arborId) => {
    const u = sizeOf(design);
    const radius = tidy(Math.max(24 * u, arborOf(design, arborId).diameter * 1.6));
    const width = tidy(24 * u);
    const at = beyond(design, arborId, radius * 2.66, width / 2);
    return addPart(design, 'Crank and slider', arborId, {
      ...{ kind: 'slider', at, radius, rod: tidy(radius * 3.4), width },
      ...{ angle: arborOf(design, arborId).lying ? 180 : 0, works: 'out' },
      ...{ force: tidy(40 * u ** 2), mass: tidy(0.4 * u ** 3) },
    });
  },
  numbers: {
    ...{ radius: [1e-3, 1e5], rod: [1e-3, 1e5], angle: [-1e4, 1e4], width: [1e-3, 1e5] },
    ...{ force: [0, 1e9], mass: [0, 1e9] },
  },
  choices: () => ({ works: ['out', 'back', 'both'] }),
  size: (p) => `Stroke ${plain(p.radius * 2)}, rod ${plain(p.rod)}`,
  halfHeight: (p) => p.width / 2,
  reach: room,
  bodies: (p, design) => {
    const bore = circle(arborOf(design, p.arborId).diameter / 2, 48);
    const { long, wide } = blockOf(p);
    // As it stands when the disc points at the block.
    const turned = (outline: Vec2[]) => placed(outline, 0, 0, p.angle * RAD);
    const far = p.radius + p.rod;
    return [
      slab(turned(placed(circle(discOf(p).disc, 96), p.radius, 0)), [bore], p.at, p.width * 0.78),
      slab(turned(placed(rodOutline(p), p.radius, 0)), [], p.at, p.width * 0.5),
      slab(turned(box(far - long, far + long, wide)), [], p.at, p.width),
    ];
  },
  discs: (p, at) => {
    const a = p.angle * RAD;
    const { long, wide } = blockOf(p);
    const base = { partId: p.id, staffId: p.arborId, gear: false };
    const levels = { low: p.at - p.width / 2, high: p.at + p.width / 2 };
    // The space that the block passes through.
    const [near, far] = [p.rod - p.radius - long + wide, p.rod + p.radius + long - wide];
    return [
      { ...base, ...levels, x: at.x, y: at.y, radius: room(p) },
      ...[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const r = near + (far - near) * t;
        return { ...base, ...levels, x: at.x + r * Math.cos(a), y: at.y + r * Math.sin(a), radius: wide };
      }),
    ];
  },
  inertia: (p) => discInertia(p.radius * 1.6, p.width * 0.5, 7850, 0.8),
  efforts: (p, context) => [
    {
      ...strokeEffort({
        ...{ ...loads(p), body: p.arborId, mass: p.mass },
        near: still(context, p.arborId),
      }),
      part: p,
    },
  ],
  review: (p, { design, say }) => {
    const { diameter, name } = arborOf(design, p.arborId);
    if (diameter > p.radius * 0.75)
      say(
        'error',
        `${name} is too thick for a stroke of ${plain(tidy(p.radius * 2))} mm. ${p.name} needs at least ${plain(tidy(diameter * 2.8))} mm.`,
        p.id,
      );
    if (p.rod < p.radius * 2.4)
      say(
        'error',
        `The rod of ${p.name} is too short for its stroke. Make it ${plain(tidy(p.radius * 2.6))} mm or longer.`,
        p.id,
      );
  },
  fields: (p, design) => {
    const { unit, step, min } = fine(design);
    const load = loads(p);
    return [
      {
        type: 'number',
        ...{ label: 'Stroke', value: tidy(p.radius * 2), unit, step: step * 2, min: min * 10 },
        // The rod keeps its share, so the stroke can be set alone.
        to: (stroke) => ({ radius: tidy(stroke / 2), rod: tidy((p.rod * stroke) / 2 / p.radius) }),
      },
      {
        type: 'number',
        ...{ label: 'Force at the block', value: p.force, unit: 'N', min: 0, step: 10 },
        to: (force) => ({ force }),
      },
      {
        type: 'number',
        ...{ label: 'Direction', value: p.angle, unit: '°', min: -360, max: 360, step: 15 },
        to: (angle) => ({ angle }),
      },
      {
        type: 'choice',
        ...{ label: 'Works', value: p.works, deep: true },
        options: [
          { value: 'out', label: 'On the way out' },
          { value: 'back', label: 'On the way back' },
          { value: 'both', label: 'Both ways' },
        ],
        to: (works) => ({ works: works as SliderPart['works'] }),
      },
      {
        type: 'number',
        unit,
        step,
        min,
        label: 'Length of the rod',
        value: p.rod,
        deep: true,
        to: (rod) => ({ rod }),
      },
      {
        type: 'number',
        unit,
        step,
        min,
        label: 'Thickness',
        value: p.width,
        deep: true,
        to: (width) => ({ width }),
      },
      {
        type: 'number',
        ...{ label: 'Mass of the block', value: p.mass, unit: 'kg', min: 0, step: 0.1, deep: true },
        to: (mass) => ({ mass }),
      },
      {
        type: 'fact',
        label: 'Torque it needs',
        text: `${newtons(averageOf(load))}, ${newtons(peakOf(load))} at most`,
        deep: true,
      },
    ];
  },
};
const newtons = (v: number) => `${Number(v.toPrecision(2))} N·m`;

/** The rod: a ring around the disc, with an arm that gets narrower towards the pin. */
export function rodOutline(p: SliderPart): Vec2[] {
  const { ring } = discOf(p);
  const [end, neck] = [ring * 0.24, ring * 0.34];
  const from = Math.asin(neck / ring);
  const around = Array.from({ length: 61 }, (_, i): Vec2 => {
    const a = from + ((2 * Math.PI - 2 * from) * i) / 60;
    return [ring * Math.cos(a), ring * Math.sin(a)];
  });
  const tip = Array.from({ length: 21 }, (_, i): Vec2 => {
    const a = -Math.PI / 2 + (Math.PI * i) / 20;
    return [p.rod + end * Math.cos(a), end * Math.sin(a)];
  });
  return [...around, ...tip];
}

import type { Design } from '../engine/design';
import { bodyOf } from '../engine/design';
import { periodOf } from '../engine/regulator';
import { ownerOf } from '../engine/strong/life';
import { analyse } from './analysis';

/** What the colours of the 3D model stand for. */
export type Paint = 'metal' | 'speed' | 'torque' | 'strength';

/** From little to much. Each step is darker than the one before, so that it also reads without colour. */
const STEPS = ['#f1e4bd', '#e3bd74', '#cc8b4a', '#a35a35', '#6b3529'];

export interface Flow {
  /** Colour of an arbor, a part, or anything else. Null for what does not turn. */
  colour: (id: string) => string | null;
  /** Smallest and largest value: rpm, or N·m. Null when nothing is driven. */
  range: [number, number] | null;
  steps: string[];
}

/** A colour between two others, written as `#rrggbb`. */
export const mix = (a: string, b: string, t: number) => {
  const part = (hex: string, i: number) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const channel = (i: number) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * t);
  return `#${[0, 1, 2].map((i) => channel(i).toString(16).padStart(2, '0')).join('')}`;
};

/** How fast each arbor turns, or how much torque it carries, as colours on one scale of tenfold steps. */
export function flowOf(design: Design, paint: 'speed' | 'torque'): Flow {
  const { train, torques, speedOf } = analyse(design);
  const speed = (body: string) => {
    const period = periodOf(design, train, body);
    return period ? 60 / period : Math.abs(speedOf(body));
  };
  const amount = paint === 'speed' ? speed : (body: string) => Math.abs(torques.get(body) ?? 0);
  const bodies = [
    ...design.arbors.map((a) => a.id),
    ...design.parts.map(bodyOf).filter((id) => !design.arbors.some((a) => a.id === id)),
  ];
  const known = new Map(bodies.map((id) => [id, amount(id)]));
  const values = [...known.values()].filter((v) => v > 0 && Number.isFinite(v));
  const range: Flow['range'] = values.length > 0 ? [Math.min(...values), Math.max(...values)] : null;
  const colour = (id: string) => {
    const part = design.parts.find((p) => p.id === id);
    const value = known.get(part ? bodyOf(part) : id) ?? 0;
    if (!range || !(value > 0)) return null;
    const [low, high] = range.map(Math.log) as [number, number];
    const t = high - low < 1e-6 ? 0.5 : (Math.log(value) - low) / (high - low);
    const at = Math.min(STEPS.length - 1.0001, t * (STEPS.length - 1));
    const i = Math.floor(at);
    return mix(STEPS[i] as string, STEPS[i + 1] as string, at - i);
  };
  return { colour, range, steps: STEPS };
}

/** How much more load a part could take, in steps that anybody can tell apart. */
export const SPARE = [
  { from: 0, colour: '#9c4a34', label: 'too weak' },
  { from: 1, colour: '#d9a441', label: '1 to 1.5 times' },
  { from: 1.5, colour: '#c3bb7c', label: '1.5 to 3 times' },
  { from: 3, colour: '#8fa58c', label: '3 times or more' },
];

/** The colour of the weakest thing about a part or an arbor. Null for what carries nothing. */
export function spareOf(design: Design): (id: string) => string | null {
  const { train, strength } = analyse(design);
  const least = new Map<string, number>();
  if (train.conflicts.length === 0)
    for (const w of strength().weak) {
      const id = ownerOf(w);
      least.set(id, Math.min(w.spare, least.get(id) ?? Number.POSITIVE_INFINITY));
    }
  return (id) => {
    const spare = least.get(id);
    return spare === undefined ? null : (SPARE.findLast((s) => spare >= s.from)?.colour ?? null);
  };
}

/** The colours for the 3D model, or null for the metals themselves. */
export const paintOf = (design: Design, paint: Paint) =>
  paint === 'metal' ? null : paint === 'strength' ? spareOf(design) : flowOf(design, paint).colour;

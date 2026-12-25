import { addOutside, addPart, makeRoom, meet, raise } from '../compose';
import { arborOf, KITS } from '../design';
import { floorOf, solidPlates, top } from '../frame';
import { plateDistance } from '../outline';
import { solidsOf } from '../solids';
import { drag } from './place';
import { discInertia, metres, plain, tidy } from './size';
import type { OnArbor, SpecOf } from './types';

/** Two round stones that grind grain. The lower one lies still on the floor, and the upper one turns. */
export interface MillstonePart extends OnArbor {
  kind: 'millstone';
  radius: number;
  /** Grain between the stones, as a share of what they can take. */
  grain: number;
}

/** Thickness of each stone, as a share of the radius. */
export const STONE = { bed: 0.3, runner: 0.36, slit: 0.02 };
const HALF = (STONE.bed + STONE.runner + STONE.slit) / 2;
/**
 * N·m for a stone one metre across. It grows with the third power of the size. A pair of 1.4 m takes about
 * 10 kW at a hundred turns a minute.
 */
const PULL = 348;
/** Empty stones still rub. */
const EMPTY = 0.15;

/** Another size, with the lower stone still on the floor. */
const resize = (p: MillstonePart, radius: number) => ({
  radius,
  at: tidy(p.at + (radius - p.radius) * HALF),
});

export const stoneTorque = (p: MillstonePart) =>
  PULL * (p.radius / 500) ** 3 * (EMPTY + (1 - EMPTY) * p.grain);
/** Millers' rule for flour: 5000 over the size in inches, rpm. */
export const stoneSpeed = (p: MillstonePart) => 5000 / ((2 * p.radius) / 25.4);

export const millstone: SpecOf<'millstone'> = {
  label: 'Millstones',
  tool: {
    label: 'Millstones',
    shelf: 'Output',
    kinds: ['large'],
    usual: ['large'],
    text: 'Grind grain on the floor of the mill. The arbor has to stand',
    words: 'grinding stone flour grain mill runner bedstone output load',
  },
  add: (design, arborId) => {
    const base = {
      ...design,
      parts: design.parts.filter((p) => p.kind !== 'millstone' || p.arborId !== arborId),
    };
    const part = { kind: 'millstone' as const, at: 0, radius: 400, grain: 1 };
    if (arborOf(base, arborId).lying) return addOutside(base, 'Millstones', arborId, part, 1);
    // They lie on the highest floor. On the lowest one, what is there already goes up.
    const { x, y } = arborOf(base, arborId);
    const floors = solidPlates(base).filter((p) => p.role === 'plate' && plateDistance(p, { x, y }) < 0);
    part.at = tidy(Math.max(floorOf(base), ...floors.map(top)) + part.radius * HALF);
    const made = addPart(base, 'Millstones', arborId, part);
    const bodies = solidsOf(made.design);
    const own = bodies.find((s) => s.id === made.id);
    const hits = bodies.filter(
      (s) =>
        own &&
        s.id !== made.id &&
        !s.shaft &&
        (s.arborId === arborId ? s.low < own.high && s.high > own.low : meet(s, own, 0)),
    );
    if (!own || hits.length === 0) return { ...made, design: makeRoom(made.design, [made.id]) };
    const from = Math.min(...hits.map((s) => s.low));
    const by = own.high + KITS[design.kind].gap - from;
    return { ...made, design: makeRoom(raise(made.design, from, by, new Set([made.id])), [made.id]) };
  },
  numbers: { radius: [1, 1e5], grain: [0, 1] },
  size: (p) => `Ø ${plain(p.radius * 2)}`,
  load: true,
  halfHeight: (p) => p.radius * HALF,
  reach: (p) => p.radius,
  inertia: (p) => discInertia(p.radius, p.radius * STONE.runner, 2400),
  efforts: (p, context) => [
    {
      ...{ terms: [{ body: p.arborId, k: 1 }], part: p, knee: 0 },
      at: drag(context, p.arborId, stoneTorque(p)),
    },
  ],
  review: (p, { design, say }) => {
    if (arborOf(design, p.arborId).lying)
      say('error', `${p.name} have to lie flat, so their arbor has to stand.`, p.id);
  },
  fields: (p) => [
    metres('Diameter', p.radius * 2, (d) => resize(p, tidy(d / 2)), 3),
    {
      type: 'choice',
      ...{ label: 'Grain', value: p.grain },
      options: [
        { value: 1, label: 'Plenty' },
        { value: 0.5, label: 'Half' },
        { value: 0, label: 'None' },
      ],
      to: (v) => ({ grain: Number(v) }),
    },
    { type: 'fact', label: 'Grinds best at', text: `${Math.round(stoneSpeed(p))} rpm` },
    { type: 'fact', label: 'Torque it needs', text: `${Math.round(stoneTorque(p))} N·m`, deep: true },
  ],
};

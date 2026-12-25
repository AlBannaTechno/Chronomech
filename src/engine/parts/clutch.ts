import { addPart } from '../compose';
import { friction } from '../joint';
import { inLineWith, still } from './place';
import { fine, plain, sizeOf, tidy } from './size';
import { MACHINES, type OnArbor, type SpecOf } from './types';

/** Two discs that press together: joins two arbors that stand in line, or lets them go. */
export interface ClutchPart extends OnArbor {
  kind: 'clutch';
  /** The second arbor. It is held by the upper disc, or along a lying arbor by the farther one. */
  outId: string;
  engaged: boolean;
  /** Torque above which it slips, N·m. Left out, it never does. */
  limit?: number;
  width: number;
  radius: number;
}

export const clutch: SpecOf<'clutch'> = {
  label: 'Clutch',
  tool: {
    label: 'Clutch',
    shelf: 'Links and couplings',
    kinds: MACHINES,
    text: 'Joins two arbors in line, and lets them go while they turn',
    words: 'coupling friction disconnect engage release',
  },
  add: (design, arborId) => {
    const u = sizeOf(design);
    const [width, radius] = [tidy(22 * u), tidy(26 * u)];
    const { next, outId, at } = inLineWith(design, arborId, 'Clutch output', radius, width);
    return addPart(next, 'Clutch', arborId, { kind: 'clutch', at, outId, engaged: true, width, radius });
  },
  links: ['outId'],
  numbers: { width: [1e-3, 1e5], radius: [1e-3, 1e5], 'limit?': [0, 1e9] },
  size: (p) => `Ø ${plain(p.radius * 2)} × ${plain(p.width)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  span: halves,
  joints: (p) => [
    {
      ...{ id: p.id, efficiency: 1, part: p, open: !p.engaged },
      terms: [
        { body: p.arborId, k: 1 },
        { body: p.outId, k: -1 },
      ],
      ...(p.limit === undefined ? {} : { slip: { limit: p.limit } }),
    },
  ],
  efforts: (p, context) => {
    if (!p.engaged || p.limit === undefined) return [];
    const near = Math.max(still(context, p.arborId), still(context, p.outId)) * 0.1;
    return [
      {
        terms: [
          { body: p.arborId, k: 1 },
          { body: p.outId, k: -1 },
        ],
        ...{ part: p, knee: 0, at: friction(p.limit, near) },
      },
    ];
  },
  press: (p, design) => ({
    ...design,
    parts: design.parts.map((q) => (q.id === p.id ? { ...p, engaged: !p.engaged } : q)),
  }),
  review: (p, { train, say }) => {
    if (p.engaged && p.limit !== undefined && train.slips(p.arborId, p.outId))
      say('warning', `${p.name} slips: it has to carry more than ${p.limit} N·m.`, p.id);
  },
  fields: (p, design) => [
    {
      type: 'choice',
      ...{ label: 'Now', value: p.engaged ? 1 : 0, switch: true },
      options: [
        { value: 1, label: 'Joined' },
        { value: 0, label: 'Let go' },
      ],
      to: (v) => ({ engaged: v === 1 }),
    },
    {
      type: 'check',
      ...{ label: 'Slips when it has to carry too much', value: p.limit !== undefined },
      ...{ deep: true, to: (on: boolean) => ({ limit: on ? tidy(20 * sizeOf(design) ** 3) : undefined }) },
    },
    ...(p.limit === undefined
      ? []
      : [
          {
            type: 'number' as const,
            ...{ label: 'Slips above', value: p.limit, unit: 'N·m', deep: true },
            ...{ min: 0.001, step: 1, to: (limit: number) => ({ limit }) },
          },
        ]),
    {
      type: 'number',
      ...fine(design),
      label: 'Radius',
      value: p.radius,
      deep: true,
      to: (radius) => ({ radius }),
    },
  ],
};

/** The first arbor ends in the lower half of a coupling, the second begins in the upper one. */
export function halves(p: { at: number; width: number; outId: string }, arborId: string) {
  const half = p.width / 2;
  return arborId === p.outId ? { low: p.at, high: p.at + half } : { low: p.at - half, high: p.at };
}

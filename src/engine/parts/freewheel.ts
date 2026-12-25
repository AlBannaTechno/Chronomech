import { addPart } from '../compose';
import type { Effort } from '../joint';
import { Train } from '../train';
import { halves } from './clutch';
import { inLineWith, still } from './place';
import { fine, plain, sizeOf, tidy } from './size';
import { MACHINES, type OnArbor, type SpecOf } from './types';

/** Drives in one direction only. When its output runs ahead, it lets go, like the hub of a bicycle. */
export interface FreewheelPart extends OnArbor {
  kind: 'freewheel';
  outId: string;
  /** Way the first arbor turns to drive, 1 for anticlockwise. */
  way: 1 | -1;
  width: number;
  radius: number;
}

export const freewheel: SpecOf<'freewheel'> = {
  label: 'Freewheel',
  tool: {
    label: 'Freewheel',
    shelf: 'Links and couplings',
    kinds: MACHINES,
    text: 'Drives in one direction and runs free in the other',
    words: 'one-way clutch overrunning sprag bicycle ratchet',
  },
  add: (design, arborId) => {
    const u = sizeOf(design);
    const [width, radius] = [tidy(18 * u), tidy(24 * u)];
    const way = new Train(design).way(arborId);
    const { next, outId, at } = inLineWith(design, arborId, 'Freewheel output', radius, width);
    return addPart(next, 'Freewheel', arborId, { kind: 'freewheel', at, outId, way, width, radius });
  },
  links: ['outId'],
  numbers: { width: [1e-3, 1e5], radius: [1e-3, 1e5] },
  choices: () => ({ way: [1, -1] }),
  size: (p) => `Ø ${plain(p.radius * 2)} × ${plain(p.width)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  span: halves,
  joints: (p) => [
    {
      ...{ id: p.id, efficiency: 1, part: p, slip: { oneWay: p.way } },
      terms: [
        { body: p.arborId, k: 1 },
        { body: p.outId, k: -1 },
      ],
    },
  ],
  efforts: (p, context): Effort[] => {
    // As stiff as the drive is strong, so that it gives way by no more than a hair.
    const near = Math.max(still(context, p.arborId), still(context, p.outId)) * 0.01;
    const stiff = context.strength(p.arborId) / near;
    return [
      {
        terms: [
          { body: p.arborId, k: 1 },
          { body: p.outId, k: -1 },
        ],
        part: p,
        at: (ahead) => (ahead * p.way > 0 ? [-stiff * ahead, -stiff] : [0, 0]),
      },
    ];
  },
  fields: (p, design) => [
    {
      type: 'choice',
      ...{ label: 'Drives when it turns', value: p.way },
      options: [
        { value: 1, label: 'Anticlockwise' },
        { value: -1, label: 'Clockwise' },
      ],
      to: (v) => ({ way: v === 1 ? 1 : -1 }),
    },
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

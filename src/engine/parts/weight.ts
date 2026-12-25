import { addWeight } from '../compose';
import { fine, plain } from './size';
import { runsDown } from './store';
import type { OnArbor, SpecOf } from './types';

export interface WeightPart extends OnArbor {
  kind: 'weight';
  /** kg on a cord around a drum, mm. */
  mass: number;
  drum: number;
  drop: number;
  height: number;
  /** How many times larger than the one for a gearbox. */
  size?: number;
}

export const weight: SpecOf<'weight'> = {
  label: 'Weight',
  tool: {
    label: 'Weight',
    shelf: 'Power',
    kinds: ['clock', 'large'],
    usual: ['clock'],
    text: 'Pulls on a cord around a drum',
    words: 'drum cord rope gravity power',
  },
  add: addWeight,
  numbers: { mass: [0, 1e9], drum: [1e-3, 1e5], drop: [0, 1e6], height: [1e-3, 1e5], 'size?': [1e-3, 1e3] },
  size: (p) => `${plain(p.mass)} kg, drum Ø ${plain(p.drum * 2)}`,
  halfHeight: (p) => p.height / 2,
  reach: (p) => p.drum + 3 * (p.size ?? 1),
  ...runsDown<WeightPart>(),
  fields: (p, design) => [
    {
      type: 'number',
      ...{ label: 'Mass', value: p.mass, unit: 'kg', min: 0.01, step: 0.1 },
      to: (mass) => ({ mass }),
    },
    { type: 'number', ...fine(design), label: 'Drum radius', value: p.drum, to: (drum) => ({ drum }) },
    {
      type: 'number',
      ...{ label: 'Drop', value: p.drop, unit: 'mm', min: 10, step: 50, max: 50000 },
      to: (drop) => ({ drop }),
    },
  ],
};

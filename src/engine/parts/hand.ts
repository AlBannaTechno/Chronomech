import { fine, plain } from './size';
import type { OnArbor, SpecOf } from './types';

export interface HandPart extends OnArbor {
  kind: 'hand';
  shows: 'hour' | 'minute' | 'second';
  length: number;
  /** The side it is read from. */
  faces: 'up' | 'down';
}

export const hand: SpecOf<'hand'> = {
  label: 'Hand',
  single: true,
  numbers: { length: [1e-3, 1e5] },
  choices: () => ({ shows: ['hour', 'minute', 'second'], faces: ['up', 'down'] }),
  size: (p) => `Length ${plain(p.length)}`,
  halfHeight: () => 0.1,
  reach: (p) => p.length,
  discs: () => [],
  fields: (p, design) => [
    { type: 'number', ...fine(design), label: 'Length', value: p.length, to: (length) => ({ length }) },
  ],
};

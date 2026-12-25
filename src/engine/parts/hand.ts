import { type Design, sameSpot } from '../design';
import { fine, plain } from './size';
import type { OnArbor, SpecOf } from './types';

export type Shows = 'hour' | 'minute' | 'second' | 'day';

export interface HandPart extends OnArbor {
  kind: 'hand';
  /** `day` goes round once in 24 hours. */
  shows: Shows;
  length: number;
  /** The side it is read from. */
  faces: 'up' | 'down';
}

export const hand: SpecOf<'hand'> = {
  label: 'Hand',
  single: true,
  numbers: { length: [1e-3, 1e5] },
  choices: () => ({ shows: ['hour', 'minute', 'second', 'day'], faces: ['up', 'down'] }),
  size: (p) => `Length ${plain(p.length)}`,
  halfHeight: () => 0.1,
  reach: (p) => p.length,
  discs: () => [],
  fields: (p, design) => [
    { type: 'number', ...fine(design), label: 'Length', value: p.length, to: (length) => ({ length }) },
    {
      type: 'choice',
      ...{ label: 'Goes round in', value: p.shows, deep: true },
      options: [
        { value: 'second', label: 'a minute' },
        { value: 'minute', label: 'an hour' },
        { value: 'hour', label: '12 hours' },
        { value: 'day', label: '24 hours' },
      ],
      to: (shows) => ({ shows: shows as Shows }),
    },
  ],
};

/** A hand beside the middle of the dial needs a scale of its own. */
export function offCentre(design: Design, p: HandPart): boolean {
  const dial = design.plates.find((q) => q.role === 'dial');
  const home = design.arbors.find((a) => a.id === p.arborId);
  return dial !== undefined && home !== undefined && !sameSpot(dial, home);
}

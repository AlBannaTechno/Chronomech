import type { Design, Part } from '../design';
import { adviceFor } from '../join';
import { reviewOf } from '../review';
import { Train } from '../train';
import { gearbox } from './gearbox';
import { type Made, many } from './made';
import { mill } from './mill';
import { timepiece } from './timepiece';
import { type Key, settle, type What, type Wish } from './wish';

const makers: Record<What, (wish: Wish) => Made | null> = {
  ...{ watch: timepiece, wall: timepiece, table: timepiece },
  ...{ gearbox, watermill: mill, windmill: mill },
};

/** What has to be in the design when somebody asked for it. */
const SHOWS: Partial<Record<Key, { what: string; is: (part: Part) => boolean }>> = {
  seconds: {
    what: 'a seconds hand',
    is: (p) => (p.kind === 'hand' && p.shows === 'second') || (p.kind === 'escapement' && p.fixedTeeth !== undefined),
  },
  date: { what: 'the date', is: (p) => p.kind === 'date' },
  moon: { what: 'the moon', is: (p) => p.kind === 'moon' },
  reserve: { what: 'the power reserve', is: (p) => p.kind === 'reserve' },
  automatic: { what: 'a rotor', is: (p) => p.kind === 'rotor' },
};

/** Asked for and not there. */
export const lacking = (wish: Wish, design: Design): string[] =>
  Object.entries(SHOWS)
    .filter(([key, { is }]) => wish[key as Key] === true && !design.parts.some(is))
    .map(([, { what }]) => what);

/** Why a design cannot be handed out, or null when it is fine: no errors, all of it joined, and it turns. */
export function flaw(design: Design): string | null {
  const train = new Train(design);
  const wrong = reviewOf(design, train).find((i) => i.level === 'error');
  if (wrong) return wrong.text;
  const advice = adviceFor(design, train);
  if (advice) return advice.title;
  const still = design.arbors.find((a) => train.ratio(a.id) === 0 && train.steadyOf(a.id) === 0);
  return still && design.kind !== 'watch' && design.kind !== 'clock' ? `${still.name} does not turn.` : null;
}

/** "Automatic watch", "Gearbox 3,000 to 50 rpm" */
export function titleOf(wish: Wish): string {
  switch (wish.what) {
    case 'watch':
      return wish.tourbillon ? 'Tourbillon' : wish.automatic ? 'Automatic watch' : wish.moon ? 'Moon watch' : 'Hand watch';
    case 'wall':
      return 'Wall clock';
    case 'table':
      return 'Table clock';
    case 'gearbox':
      return `Gearbox ${many(wish.input as number)} to ${many(wish.output as number)} rpm`;
    case 'watermill':
      return 'Water mill';
    case 'windmill':
      return 'Windmill';
  }
}

/**
 * A complete design for a wish, with what it does and where it falls short. Null when no way of building it
 * came out right: a design with an error is never handed out.
 */
export function build(wish: Wish): Made | null {
  const full = settle(wish).wish;
  let made: Made | null;
  try {
    made = makers[full.what](full);
  } catch {
    // A wish at the edge of what the parts allow. Nothing is better than half a design.
    return null;
  }
  if (!made || flaw(made.design)) return null;
  const lost = lacking(full, made.design);
  const misses = [...made.misses, ...(lost.length ? [`There was no room for ${lost.join(' and ')}.`] : [])];
  return { ...made, misses, design: { ...made.design, name: titleOf(full) } };
}

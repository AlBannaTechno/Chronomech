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
    is: (p) =>
      (p.kind === 'hand' && p.shows === 'second') || (p.kind === 'escapement' && p.fixedTeeth !== undefined),
  },
  date: { what: 'the date', is: (p) => p.kind === 'date' },
  moon: { what: 'the moon', is: (p) => p.kind === 'moon' },
  reserve: { what: 'the power reserve', is: (p) => p.kind === 'reserve' },
  automatic: { what: 'a rotor', is: (p) => p.kind === 'rotor' },
  stopwatch: { what: 'the chronograph', is: (p) => p.kind === 'chronograph' },
  perpetual: { what: 'the perpetual calendar', is: (p) => p.kind === 'perpetual' },
  strikes: { what: 'the chimes', is: (p) => p.kind === 'strike' || p.kind === 'repeater' },
  alarm: { what: 'the alarm', is: (p) => p.kind === 'alarm' },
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
      return wish.tourbillon
        ? 'Tourbillon'
        : wish.stopwatch
          ? 'Chronograph'
          : wish.perpetual
            ? 'Calendar watch'
            : wish.strikes
              ? 'Repeater'
              : wish.automatic
                ? 'Automatic watch'
                : wish.moon
                  ? 'Moon watch'
                  : 'Hand watch';
    case 'wall':
      return wish.strikes ? 'Chiming wall clock' : wish.alarm ? 'Alarm clock' : 'Wall clock';
    case 'table':
      return wish.strikes ? 'Chiming table clock' : wish.alarm ? 'Alarm clock' : 'Table clock';
    case 'gearbox':
      return `Gearbox ${many(wish.input as number)} to ${many(wish.output as number)} rpm`;
    case 'watermill':
      return 'Water mill';
    case 'windmill':
      return 'Windmill';
  }
}

/** What to give up when nothing came out right, the least important first, and how to say it. */
const YIELDS: { key: Key; text: string }[] = [
  { key: 'size', text: 'It did not work in the size you wanted, so it has a usual one.' },
  { key: 'reserve', text: 'There was no room for the power reserve.' },
  { key: 'moon', text: 'There was no room for the moon.' },
  { key: 'date', text: 'There was no room for the date.' },
  { key: 'automatic', text: 'There was no room for the rotor, so it is wound by hand.' },
  { key: 'alarm', text: 'There was no room for the alarm.' },
  { key: 'strikes', text: 'There was no room for the chimes.' },
  { key: 'perpetual', text: 'There was no room for the perpetual calendar.' },
  { key: 'stopwatch', text: 'There was no room for the chronograph.' },
  { key: 'beats', text: 'It did not work with that beat, so it has a usual one.' },
  { key: 'compact', text: 'It could not be made smaller than usual.' },
  { key: 'turning', text: 'The output could not be made to turn that way.' },
  { key: 'shafts', text: 'The output could not be put where you wanted it.' },
  { key: 'gears', text: 'It did not work with that kind of gears.' },
  { key: 'locks', text: 'It could not be made to hold its load when the motor stops. That takes a brake.' },
  { key: 'load', text: 'The gears could not carry that load, so it has a usual one.' },
  { key: 'power', text: 'The gears could not carry that power, so it has a usual load.' },
  { key: 'lift', text: 'The gears could not lift that much, so it has a lighter load.' },
  { key: 'hours', text: 'It could not be made to run that long.' },
];

/** A design that is fit to be handed out, or null. */
function sound(full: Wish): Made | null {
  try {
    const made = makers[full.what](full);
    return made && !flaw(made.design) ? made : null;
  } catch {
    // A wish at the edge of what the parts allow. Nothing is better than half a design.
    return null;
  }
}

/**
 * A complete design for a wish, with what it does and where it falls short. When no way of building it comes
 * out right, one thing after the other is given up. Null when that does not help either: a design with an
 * error is never handed out.
 */
export function build(wish: Wish): Made | null {
  const given: string[] = [];
  let asked = wish;
  let made = sound(settle(asked).wish);
  for (const { key, text } of YIELDS) {
    if (made) break;
    if (!asked[key]) continue;
    asked = { ...asked, [key]: undefined };
    given.push(text);
    made = sound(settle(asked).wish);
  }
  if (!made) return null;
  const { wish: full } = settle(asked);
  const lost = lacking(full, made.design);
  if (lost.length > 0) given.push(`There was no room for ${lost.join(' and ')}.`);
  return { ...made, misses: [...given, ...made.misses], design: { ...made.design, name: titleOf(full) } };
}

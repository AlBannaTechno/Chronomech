import type { Made } from '../compose';
import { arborOf, type Design, find, halfHeight, type Part, sameSpot } from '../design';
import { overlap } from '../frame';
import { HAND_PERIOD, periodOf } from '../regulator';
import { Train } from '../train';
import { staffsAt } from './calendar';
import { specOf } from './index';
import type { OnArbor, ReviewContext } from './types';

/** How long something takes, as one says it. */
export function lasting(seconds: number): string {
  const [value, unit] =
    seconds < 100
      ? [seconds, 'second']
      : seconds < 6000
        ? [seconds / 60, 'minute']
        : seconds < 172800
          ? [seconds / 3600, 'hour']
          : [seconds / 86400, 'day'];
  const n = Number(value.toPrecision(3));
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}
const NAMES: Record<number, string> = {
  [HAND_PERIOD.second]: 'once a minute',
  [HAND_PERIOD.minute]: 'once an hour',
  [HAND_PERIOD.hour]: 'once in 12 hours',
};

const close = (period: number | null, wish: number) => period !== null && Math.abs(period / wish - 1) < 2e-3;

/** An arbor that goes round in this time, if there is one that stands upright. */
export function arborFor(design: Design, train: Train, every: number) {
  const own = design.arbors.filter((a) => !a.lying && close(periodOf(design, train, a.id), every));
  // The arbor that carries the hand is what people know it by.
  const hand = design.parts.find((p) => p.kind === 'hand' && own.some((a) => a.id === p.arborId));
  return own.find((a) => a.id === hand?.arborId) ?? own[0];
}

/** Says when a part sits on an arbor that turns too fast, too slowly, the wrong way round or not at all. */
export function onRightArbor(
  p: OnArbor & { faces: 'up' | 'down' },
  every: number,
  { design, train, say }: ReviewContext,
) {
  if (train.ratio(p.arborId) === 0) {
    if (find(design, 'spring') || find(design, 'weight')) say('warning', `Nothing drives ${p.name}.`, p.id);
    return;
  }
  const period = periodOf(design, train, p.arborId);
  if (period === null) return;
  if (!close(period, every)) {
    const better = arborFor(design, train, every);
    say(
      'warning',
      `${p.name} needs an arbor that turns ${NAMES[every]}. This one takes ${lasting(period)}.${better ? ` ${better.name} is right.` : ' No arbor does that yet.'}`,
      p.id,
    );
    return;
  }
  if (train.way(p.arborId) * (p.faces === 'up' ? -1 : 1) < 0)
    say('error', `${p.name} runs backwards. One more gear in between turns it around.`, p.id);
}

/** The arbor that a part should move to, or null when it is fine where it is or there is none. */
export function betterSeat(design: Design, train: Train, part: Part, every: number) {
  if (close(periodOf(design, train, part.arborId), every)) return null;
  const found = arborFor(design, train, every);
  return found && found.id !== part.arborId ? found : null;
}

/** Puts a part on another arbor as if it was new, but with its own settings. */
export function reseat(
  design: Design,
  part: Part,
  arborId: string,
  add: (design: Design, arborId: string) => Made,
  keep: readonly string[],
): Made {
  const { id: _id, ...bare } = part;
  const made = add({ ...design, parts: design.parts.filter((p) => p.id !== part.id) }, arborId);
  const own = Object.fromEntries(Object.entries(bare).filter(([key]) => keep.includes(key)));
  const parts = made.design.parts.map((p) => (p.id === made.id ? ({ ...p, ...own } as Part) : p));
  return { design: { ...made.design, parts }, id: made.id };
}

/** Period of an arbor in a design that has no analysis yet. */
export const periodIn = (design: Design, arborId: string) => periodOf(design, new Train(design), arborId);

/** A hand beside the middle whose arbor goes through the works of a part behind the dial, if there is one. */
export function inTheWay(design: Design, part: Part): Part | undefined {
  const home = arborOf(design, part.arborId);
  const discs = specOf(part).discs?.(part, home, design) ?? [];
  const staffs = staffsAt(design, part.at, 2 * halfHeight(part), part.arborId).filter(
    (s) =>
      !sameSpot(s, home) &&
      discs.some(
        (d) =>
          overlap(d, { low: s.from, high: s.to }) > 0 &&
          Math.hypot(d.x - s.x, d.y - s.y) < d.radius + s.diameter / 2,
      ),
  );
  return design.parts.find(
    (p) => (p.kind === 'hand' || p.kind === 'reserve') && staffs.some((s) => s.id === p.arborId),
  );
}

/** Says which hand takes the room that a part needs behind the dial. */
export function room(p: Part, { design, say }: ReviewContext) {
  const hand = inTheWay(design, p);
  if (hand)
    say(
      'warning',
      `${p.name} needs the room behind the dial, and the arbor of ${hand.name} goes through it. Without that hand it fits.`,
      p.id,
      hand.id,
    );
}

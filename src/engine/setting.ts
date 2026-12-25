import { motionWorkOf } from './compose';
import { contactsOf } from './contact';
import type { Design, GearPart, HandPart } from './design';
import { isGear } from './design';
import { HAND_PERIOD } from './regulator';
import type { Train } from './train';

/**
 * Setting the hands of a watch or clock. The cannon pinion, which carries the minute hand, is only pressed
 * onto its arbor. When the crown or a finger turns it, it slips there, and takes along the wheels behind the
 * dial and the hour hand. The train and the balance go on as if nothing had happened.
 */
export interface MotionWork {
  /** Hand that tells the time, the minute hand if there is one. */
  lead: HandPart;
  /** Arbor that the cannon pinion slips on. */
  hostId: string;
  /** Wheels that slip on it, and the arbors that turn with them. */
  slips: Set<string>;
  arbors: Set<string>;
  /** The wheel that the cannon pinion turns, and that pinion. */
  minute?: { wheel: GearPart; cannon: GearPart };
}

const known = new WeakMap<Design, MotionWork | null>();

export function motionWork(design: Design): MotionWork | null {
  const found = known.get(design);
  if (found !== undefined) return found;
  const made = look(design);
  known.set(design, made);
  return made;
}

function look(design: Design): MotionWork | null {
  const hands = design.parts.filter((p): p is HandPart => p.kind === 'hand' && p.shows !== 'second');
  const lead = hands.find((h) => h.shows === 'minute') ?? hands.find((h) => h.shows === 'hour') ?? hands[0];
  if (!lead) return null;
  const { parts, arbors } = motionWorkOf(design);
  const hour = hands.find((h) => h.shows === 'hour');
  const host = hands.find((h) => h.shows === 'minute')?.arborId;
  const hostId = host ?? design.arbors.find((a) => a.id === hour?.arborId)?.on ?? lead.arborId;
  const slips = new Set(
    design.parts.filter((p) => parts.has(p.id) && isGear(p) && p.arborId === hostId).map((p) => p.id),
  );
  const pair = contactsOf(design).find((c) => !c.fault && (slips.has(c.a.id) || slips.has(c.b.id)));
  const minute = pair && {
    wheel: slips.has(pair.a.id) ? pair.b : pair.a,
    cannon: slips.has(pair.a.id) ? pair.a : pair.b,
  };
  return { lead, hostId, slips, arbors, ...(minute ? { minute } : {}) };
}

/** What a gear turns with, when hands are set: itself, if only friction holds it on its arbor. */
export const slipsOn = (design: Design, partId: string): boolean =>
  motionWork(design)?.slips.has(partId) === true;

/** Way of a hand that goes clockwise as it is read, about its arbor. */
const clockwise = (h: { faces: 'up' | 'down' }) => (h.faces === 'up' ? -1 : 1);

/** Angle, rad, by which each arbor and slipping wheel moves for each second that the hands are set ahead. */
export function settingRates(design: Design, train: Train): Map<string, number> {
  const work = motionWork(design);
  const rates = new Map<string, number>();
  if (!work) return rates;
  const { lead, hostId, slips, arbors } = work;
  const rate = (clockwise(lead) * 2 * Math.PI) / HAND_PERIOD[lead.shows];
  const own = train.nodes.get(lead.arborId);
  if (!own) return rates;
  for (const id of arbors) {
    const node = train.nodes.get(id);
    if (node && node.cluster === own.cluster) rates.set(id, (rate * node.share) / own.share);
  }
  const host = train.nodes.get(hostId);
  if (host && host.cluster === own.cluster)
    for (const id of slips) rates.set(id, (rate * host.share) / own.share);
  return rates;
}

/** Seconds that the hands have gone ahead since the start, when their arbor has turned by some angle. */
export const goneBy = (lead: HandPart, turned: number) =>
  ((clockwise(lead) * turned) / (2 * Math.PI)) * HAND_PERIOD[lead.shows];

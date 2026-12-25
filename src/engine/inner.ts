import type { Design } from './design';
import { type Disc, discsOf } from './frame';
import { specOf } from './parts';
import { type InnerTrain, innerDiscs, Room } from './parts/inner';

const known = new WeakMap<Design, Map<string, InnerTrain>>();

/** The wheels inside of all parts of a design, by the id of the part, worked out once for each version of it. */
export function innerTrains(design: Design): ReadonlyMap<string, InnerTrain> {
  const found = known.get(design);
  if (found) return found;
  const made = new Map<string, InnerTrain>();
  known.set(design, made);
  const own = design.parts
    .filter((p) => specOf(p).inner)
    .sort((a, b) => (specOf(a).inner?.turn ?? 0) - (specOf(b).inner?.turn ?? 0));
  if (own.length === 0) return made;
  const room = new Room(design);
  for (const part of own) {
    const train = specOf(part).inner?.train(part, design, room);
    if (!train) continue;
    made.set(part.id, train);
    room.take(part.id, train);
  }
  return made;
}

/** The wheels inside of one part, or nothing when there is no room for them. */
export const innerOf = (design: Design, partId: string) => innerTrains(design).get(partId);

/** Every disc of a design, with the wheels inside of parts, which `discsOf` leaves out. */
export const allDiscs = (design: Design): Disc[] => [
  ...discsOf(design),
  ...[...innerTrains(design)].flatMap(([id, train]) => innerDiscs(id, train)),
];

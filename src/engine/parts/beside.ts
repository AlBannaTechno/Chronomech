import { addArbor, addPart, freeHeight, insideHeight, type Made, makeRoom } from '../compose';
import { arborOf, type Design, KITS, type Part, partsOn, spanOn } from '../design';
import { floorOf } from '../frame';
import { axisOf, dot, sub } from '../space';
import { tidy } from './size';
import type { OnArbor, ReviewContext } from './types';

/** Something that joins two arbors that stand side by side, such as a belt. */
export interface Joining extends OnArbor {
  /** The second arbor. */
  outId: string;
  /** Lying arbors: how far the origins are apart along them, and -1 when they point in opposite directions. */
  shift?: number;
  flip?: -1;
}

/** Where the second of two parallel arbors stands, seen along the first one. */
export interface Beside {
  x: number;
  y: number;
  distance: number;
  /** Direction towards it, radians. */
  angle: number;
  shift: number;
  flip: 1 | -1;
}

/** Null when two arbors do not run side by side. */
export function besideOf(design: Design, arborId: string, otherId: string): Beside | null {
  const [a, b] = [axisOf(arborOf(design, arborId)), axisOf(arborOf(design, otherId))];
  const same = dot(a.d, b.d);
  if (Math.abs(same) < 1 - 1e-9) return null;
  const way = sub(b.o, a.o);
  const [x, y] = [dot(way, a.u), dot(way, a.v)];
  const distance = Math.hypot(x, y);
  if (distance < 1e-3) return null;
  return {
    ...{ x, y, distance, angle: Math.atan2(y, x) },
    ...{ shift: tidy(-dot(way, b.d)), flip: same < 0 ? -1 : 1 },
  };
}

/** Why two arbors cannot be joined, for the person who tries. */
export function apartFor(design: Design, arborId: string, otherId: string): string | null {
  if (arborId === otherId) return 'That is the same arbor. Click another one.';
  if (besideOf(design, arborId, otherId)) return null;
  const [a, b] = [arborOf(design, arborId), arborOf(design, otherId)];
  return Boolean(a.lying) === Boolean(b.lying) && (!a.lying || a.lying.angle === b.lying?.angle)
    ? 'These two are in one line. Click an arbor beside the first one.'
    : 'These two do not point the same way. Click an arbor beside the first one.';
}

/** Place of a part along its second arbor. */
export const atOther = (p: Pick<Joining, 'at' | 'shift' | 'flip'>) =>
  tidy((p.flip ?? 1) * p.at + (p.shift ?? 0));

/** What follows from where the two arbors are now. */
export const seated = (design: Design, p: Joining): Pick<Joining, 'shift' | 'flip'> => {
  const beside = besideOf(design, p.arborId, p.outId);
  return beside
    ? { shift: beside.shift === 0 ? undefined : beside.shift, flip: beside.flip < 0 ? -1 : undefined }
    : { shift: p.shift, flip: p.flip };
};

/** The lowest place, for the first arbor, where discs of these sizes turn freely on both. */
export function placeFor(
  design: Design,
  [arborId, radius]: [string, number],
  [otherId, otherRadius]: [string, number],
  half: number,
): number {
  const { gap } = KITS[design.kind];
  const [first, second] = [arborOf(design, arborId), arborOf(design, otherId)];
  if (first.lying) {
    const { shift, flip } = besideOf(design, arborId, otherId) ?? { shift: 0, flip: 1 };
    const taken = [
      ...partsOn(design, arborId).map((p) => spanOn(p, arborId)),
      ...partsOn(design, otherId).map((p) => {
        const { low, high } = spanOn(p, otherId);
        const ends = [(low - shift) * flip, (high - shift) * flip];
        return { low: Math.min(...ends), high: Math.max(...ends) };
      }),
    ].sort((a, b) => a.low - b.low);
    let end = taken[0]?.high;
    if (end === undefined) return 0;
    for (const { low, high } of taken) {
      if (low - end >= 2 * (half + gap)) break;
      end = Math.max(end, high);
    }
    return tidy(end + gap + half);
  }
  let least = floorOf(design);
  for (let i = 0; i < 40; i++) {
    const one = insideHeight(design, first, radius, half * 2, arborId, least);
    const two = insideHeight(design, second, otherRadius, half * 2, otherId, one - half - gap);
    if (Math.abs(one - two) < 1e-6) return one;
    least = two - half - gap;
  }
  return freeHeight(design, first, radius, half * 2, arborId);
}

type Between = 'belt' | 'chain' | 'geneva';
type Fresh = {
  [K in Between]: Omit<Extract<Part, { kind: K }>, 'id' | 'name' | 'arborId'>;
}[Between];
/** Puts a part between two arbors, and lets what is above give way. */
export function putBetween(design: Design, name: string, arborId: string, part: Fresh): Made {
  const made = addPart(design, name, arborId, part);
  const { shift, flip } = seated(design, { ...part, arborId, id: '', name });
  const parts = made.design.parts.map((p) => (p.id === made.id ? ({ ...p, shift, flip } as Part) : p));
  return { ...made, design: makeRoom({ ...made.design, parts }, [made.id]) };
}

/** A new arbor beside this one, for a part that needs a second one. */
export function arborBeside(design: Design, arborId: string, distance: number): Made {
  const { x, y, lying, diameter } = arborOf(design, arborId);
  const a = lying ? ((lying.angle + 90) * Math.PI) / 180 : 0;
  return addArbor(
    design,
    { x: x + distance * Math.cos(a), y: y + distance * Math.sin(a) },
    { diameter, ...(lying ? { lying } : {}) },
  );
}

export function reviewBeside(p: Joining, { design, say }: ReviewContext) {
  if (!besideOf(design, p.arborId, p.outId))
    say('error', `${p.name} needs two arbors that stand side by side.`, p.id, p.outId);
}

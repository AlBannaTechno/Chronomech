import { addArbor, freeHeight } from '../compose';
import { arborOf, type Design, halfHeight, KITS, nextName, partsOn, spanOn } from '../design';
import { floorOf } from '../frame';
import { friction } from '../joint';
import { linksOf } from '.';
import { tidy } from './size';
import type { EffortContext } from './types';

/** Where a new part goes along its arbor: beyond everything that is on it already, with room to turn. */
export function beyond(design: Design, arborId: string, radius: number, half: number): number {
  const arbor = arborOf(design, arborId);
  const own = partsOn(design, arborId);
  if (arbor.lying) {
    const last = Math.max(...own.map((p) => p.at + halfHeight(p)));
    return tidy(own.length > 0 ? last + KITS[design.kind].gap + half : 0);
  }
  const least = Math.max(floorOf(design), ...own.map((p) => spanOn(p, arborId).high));
  return freeHeight(design, arbor, radius, half * 2, arborId, least);
}

/** All arbors on the same line as this one, itself included. */
export function sameLine(design: Design, arborId: string) {
  const { x, y, lying } = arborOf(design, arborId);
  return design.arbors.filter(
    (a) => Math.hypot(a.x - x, a.y - y) < 1e-3 && a.lying?.angle === lying?.angle && a.lying?.z === lying?.z,
  );
}

/**
 * A place at the end of an arbor for something that joins it to another one in line. That is the arbor that
 * is there already, if it begins further on, or else a new one.
 */
export function inLineWith(design: Design, arborId: string, name: string, radius: number, width: number) {
  const arbor = arborOf(design, arborId);
  const at = beyond(design, arborId, radius, width / 2);
  const start = (id: string) => Math.min(...partsOn(design, id).map((p) => spanOn(p, id).low));
  const other = sameLine(design, arborId).find(
    (a) => a.id !== arborId && a.hold !== 'sleeve' && start(a.id) >= at + width / 2,
  );
  if (other) return { next: design, outId: other.id, at };
  const made = addArbor(design, arbor, {
    ...{ name: nextName(design, name), diameter: arbor.diameter },
    ...(arbor.lying ? { lying: arbor.lying } : {}),
  });
  return { next: made.design, outId: made.id, at };
}

/**
 * Where a train that goes in line ends. Several arbors can share one axis, and a click only finds the first of
 * them, while a load belongs on the last. Of two ends, the one that has no load yet comes first.
 */
export function outputOf(design: Design, arborId: string): string {
  const chain = new Set([arborId]);
  // A set takes in what is added while it is walked through.
  const ends: string[] = [];
  for (const id of chain) {
    const next = design.parts.filter((p) => p.arborId === id).flatMap(linksOf);
    for (const to of next) chain.add(to);
    if (next.length === 0) ends.push(id);
  }
  const loaded = (id: string) => design.parts.some((p) => p.kind === 'brake' && p.arborId === id);
  return ends.find((id) => !loaded(id)) ?? arborId;
}

/** Speed below which dry friction holds a body still, rad/s. */
export const still = ({ nominal }: EffortContext, body: string) => Math.abs(nominal(body)) * 1e-3 || 1e-3;
/** Dry friction on one body. */
export const drag = (context: EffortContext, body: string, torque: number) =>
  friction(torque, still(context, body));

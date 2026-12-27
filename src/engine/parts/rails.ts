import { arborOf, type Design, KITS, partsOn, type RailWheelPart, type RodPart } from '../design';
import { floorOf, solidPlates, top } from '../frame';
import { tidy } from './size';

/** Which end of an arbor something hangs on, outside the frame: the one towards the person, or the far one. */
export type Side = 'front' | 'back';
export const SIDES: readonly Side[] = ['front', 'back'];
export const outward = (side: Side) => (side === 'front' ? 1 : -1);
export const across = (side: Side): Side => (side === 'front' ? 'back' : 'front');

/** Speed of what rolls or falls. */
export const GRAVITY = 9.81;

const isWheel = (p: { kind: string }): p is RailWheelPart => p.kind === 'railwheel';
const isRod = (p: { kind: string }): p is RodPart => p.kind === 'rod';
export const wheelsOf = (design: Design) => design.parts.filter(isWheel);
export const rodsOf = (design: Design) => design.parts.filter(isRod);

export const wheelOn = (design: Design, arborId: string, side: Side) =>
  wheelsOf(design).find((w) => w.arborId === arborId && w.side === side);

/** The wheel with a crank pin on one side of an arbor, for a rod to take hold of. */
export function pinOn(design: Design, arborId: string, side: Side | undefined): RailWheelPart | undefined {
  const wheel = side && wheelOn(design, arborId, side);
  return wheel && wheel.crank > 0 ? wheel : undefined;
}

/** All arbors that rods make turn as one with this one. */
export function coupled(design: Design, arborId: string): Set<string> {
  const found = new Set([arborId]);
  const rods = rodsOf(design);
  // A set takes in what is added while it is walked through.
  for (const id of found)
    for (const r of rods) if (r.arborId === id || r.outId === id) found.add(r.arborId).add(r.outId);
  return found;
}

// ---------------------------------------------------------------- the rails

/** The track under a design that stands on wheels. In a design that stands, y goes up and z comes to the front. */
export interface Rails {
  /** The upper face of the rails, where the wheels touch them. */
  level: number;
  /** Middle of each rail. */
  at: { side: Side; z: number }[];
  /** Radius of the largest wheel. The track is as heavy as such wheels need it. */
  size: number;
  /** The wheels that stand on them. */
  wheels: RailWheelPart[];
}

const known = new WeakMap<Design, Rails | null>();
/** Null for a design that lies flat, that stands on a base, or that has no wheels. */
export function railsOf(design: Design): Rails | null {
  const found = known.get(design);
  if (found !== undefined) return found;
  const made = findRails(design);
  known.set(design, made);
  return made;
}

/** The lowest point of a wheel in a design that stands. */
const footOf = (design: Design, w: RailWheelPart) => arborOf(design, w.arborId).y - w.radius;

function findRails(design: Design): Rails | null {
  if (design.pose !== 'upright' || design.base) return null;
  const upright = wheelsOf(design).filter((w) => !arborOf(design, w.arborId).lying);
  if (upright.length === 0) return null;
  const level = Math.min(...upright.map((w) => footOf(design, w)));
  const play = KITS[design.kind].step / 2;
  const wheels = upright.filter((w) => footOf(design, w) < level + play);
  return {
    ...{ level, wheels, size: Math.max(...upright.map((w) => w.radius)) },
    at: SIDES.flatMap((side) => {
      const wheel = upright.find((w) => w.side === side);
      return wheel ? [{ side, z: wheel.at }] : [];
    }),
  };
}

/** Sizes of what lies under the wheels, mm: the rail, the sleepers and the bed of stones, from the top down. */
export function trackOf({ size, at }: Rails) {
  const u = size / 700;
  const gauge = Math.abs((at[0]?.z ?? 0) - (at[1]?.z ?? 0)) || size;
  return {
    ...{ rail: 150 * u, head: 68 * u, foot: 130 * u },
    ...{ sleeper: { high: 130 * u, wide: 240 * u, long: gauge + 1000 * u, apart: 640 * u }, bed: 170 * u },
    high: 370 * u,
    middle: at.reduce((sum, r) => sum + r.z, 0) / at.length,
  };
}

/** Arbors on the rails, one for each group that rods hold together, with the radius of its wheels. */
export function rollersOf(design: Design): { arborId: string; radius: number; wheel: string }[] {
  const rails = railsOf(design);
  const groups: { arborId: string; radius: number; wheel: string; all: Set<string> }[] = [];
  for (const w of rails?.wheels ?? []) {
    // Wheels of another size in the same group would lock it, so they are looked at by themselves.
    if (groups.some((g) => g.all.has(w.arborId) && Math.abs(g.radius - w.radius) < 1e-6)) continue;
    groups.push({
      arborId: w.arborId,
      radius: w.radius,
      wheel: w.id,
      all: coupled(design, w.arborId),
    });
  }
  return groups;
}

/** How fast a design rolls over the ground, km/h, for the speeds of its arbors in rpm. Null without rails. */
export const rolling = (design: Design, speedOf: (arborId: string) => number): number | null => {
  const [first] = rollersOf(design);
  return first ? (Math.abs(speedOf(first.arborId)) * 2 * Math.PI * first.radius * 60) / 1e6 : null;
};

// ---------------------------------------------------------------- what hangs outside the frame

/** The face of the frame on one side. */
export function faceOf(design: Design, side: Side): number {
  const plates = solidPlates(design);
  return side === 'front'
    ? Math.max(floorOf(design), ...plates.map(top))
    : Math.min(0, ...plates.map((p) => p.z));
}

/** Middle of the wheels, of the rods between them and of the rod of an engine, from the frame outwards. */
export function layersOf(design: Design, side: Side) {
  const way = outward(side);
  const { gap } = KITS[design.kind];
  const face = faceOf(design, side);
  const wide = Math.max(0, ...wheelsOf(design).map((w) => (w.side === side ? w.width : 0)));
  const thick = Math.max(0, ...rodsOf(design).map((r) => (r.side === side ? r.thickness : 0)));
  const bore = Math.max(0, ...design.parts.map((p) => (p.kind === 'steam' && p.side === side ? p.bore : 0)));
  const wheel = gap + wide / 2;
  const rod = gap + wide + (gap + thick) / 2;
  const next = gap + wide + (thick > 0 ? gap / 2 + thick : 0);
  // The cylinder is thicker than its rod, and stands beside the frame.
  const engine = Math.max(next + gap / 2 + bore * 0.135, bore * 0.7 + gap / 2);
  return {
    wheel: tidy(face + way * wheel),
    rod: tidy(face + way * rod),
    engine: tidy(face + way * engine),
  };
}

/** Middle between the two outer faces of the frame, for what stands on it. */
export const midOf = (design: Design) => tidy((faceOf(design, 'front') + faceOf(design, 'back')) / 2);

/** Whether anything but wheels, rods and what goes with them is on an arbor, so that it has a place already. */
export const isPlaced = (design: Design, arborId: string) =>
  partsOn(design, arborId).some((p) => !['railwheel', 'boiler', 'wagons'].includes(p.kind));

import { caseBox } from './case';
import {
  type Arbor,
  coneAngle,
  type Design,
  type EscapementPart,
  halfHeight,
  isGear,
  KITS,
  type Part,
  type Plate,
  type Point,
  partsOn,
  reach,
  sameSpot,
  spanOn,
} from './design';
import { pitchRadius } from './gear';
import { plateDistance } from './outline';
import { specOf } from './parts';
import { balanceRim, escapementPoints } from './regulator';
import { along } from './space';

/** Anything that turns upright between the plates: the arbors, and the lever and balance of an escapement. */
export interface Staff extends Point {
  id: string;
  name: string;
  /** What to select when it is clicked. */
  owner: string;
  diameter: number;
  /** Space its parts take. */
  low: number;
  high: number;
  /** Where it ends. */
  from: number;
  to: number;
  hold: Arbor['hold'];
  on?: string;
  /** Nothing sits on it yet. */
  empty: boolean;
  /** Plates it turns in, the lowest first. */
  bearings: Plate[];
}

export const top = (p: Plate) => p.z + p.thickness;
/** Plates that can hold something. */
export const solidPlates = (design: Design) => design.plates.filter((p) => p.role !== 'dial');
/** The plate everything stands on: the lowest one that is not a bridge. */
export const mainPlate = (design: Design): Plate | undefined =>
  design.plates.filter((p) => p.role === 'plate').sort((a, b) => a.z - b.z)[0];

/** Where parts begin: just above the main plate, or on the table when there is none. */
export function floorOf(design: Design): number {
  const plate = mainPlate(design);
  return plate ? top(plate) : 0;
}

/** Where the two blocks stand that carry a lying arbor: beside the first part from each end. */
export function blocksOf(design: Design, arbor: Arbor): [number, number] {
  const { from, to } = lyingSpan(design, arbor);
  const parts = partsOn(design, arbor.id);
  const beside = (end: number, step: number) => {
    let at = end + step * arbor.diameter * 0.8;
    const blocked = () => parts.some((p) => Math.abs(p.at - at) < arbor.diameter * 0.7 + halfHeight(p));
    for (let i = 0; i < 400 && blocked(); i++) at += step * arbor.diameter * 0.25;
    return at;
  };
  return [beside(from, 1), beside(to, -1)];
}

/** Ends of a lying arbor, along itself. */
export function lyingSpan(design: Design, arbor: Arbor): { from: number; to: number } {
  const kit = KITS[design.kind];
  const parts = partsOn(design, arbor.id);
  const none = parts.length === 0;
  const ends = parts.flatMap((p) => {
    const { low, high } = spanOn(p, arbor.id);
    return [low, high];
  });
  const extra = arbor.diameter * 1.5;
  let from = Math.min(...ends, none ? -kit.pinion * 3 : 1 / 0) - extra;
  let to = Math.max(...ends, none ? kit.pinion * 3 : -1 / 0) + extra;
  // Next to a bevel gear it ends before the arbor that it meets there.
  for (const p of parts) {
    if (p.kind !== 'gear' || p.type !== 'bevel') continue;
    const facing = p.facing ?? 1;
    const tip = p.at + (facing * pitchRadius(p)) / Math.tan(coneAngle(p));
    const air = arbor.diameter * 1.1;
    if (facing < 0 && ends.every((e) => e > tip)) from = Math.max(from, tip + air);
    if (facing > 0 && ends.every((e) => e < tip)) to = Math.min(to, tip - air);
  }
  // Two in one line end halfway between what they carry, with a little air.
  if (!none && arbor.hold !== 'sleeve') {
    const [low, high] = [Math.min(...ends), Math.max(...ends)];
    const play = kit.gap * 0.05;
    for (const other of design.arbors) {
      if (other.id === arbor.id || other.hold === 'sleeve' || !inLine(arbor, other)) continue;
      for (const p of partsOn(design, other.id)) {
        const next = spanOn(p, other.id);
        if (next.low >= high - 1e-6) to = Math.min(to, (high + next.low) / 2 - play);
        if (next.high <= low + 1e-6) from = Math.max(from, (low + next.high) / 2 + play);
      }
    }
  }
  return { from: arbor.from ?? from, to: arbor.to ?? to };
}

const inLine = (a: Arbor, b: Arbor) =>
  sameSpot(a, b) && a.lying?.angle === b.lying?.angle && a.lying?.z === b.lying?.z;

const escapements = (design: Design) =>
  design.parts.filter((p): p is EscapementPart => p.kind === 'escapement');

/** Halfway to the nearest part below and above on another arbor in the same place. */
function besides(design: Design, s: { id: string; x: number; y: number; low: number; high: number }) {
  const others = design.arbors.filter((a) => a.id !== s.id && !a.lying && sameSpot(a, s));
  const spans = others.flatMap((a) => partsOn(design, a.id).map((p) => spanOn(p, a.id)));
  const below = Math.max(...spans.filter((o) => o.high <= s.low).map((o) => o.high));
  const above = Math.min(...spans.filter((o) => o.low >= s.high).map((o) => o.low));
  return [(below + s.low) / 2, (above + s.high) / 2] as const;
}

/** Every upright axis, with its ends and what holds it. */
export function staffsOf(design: Design): Staff[] {
  const kit = KITS[design.kind];
  const base = floorOf(design);
  const plates = solidPlates(design);
  const list: Omit<Staff, 'from' | 'to' | 'bearings'>[] = [];
  const fixed = new Map<string, { from?: number; to?: number }>();
  for (const a of design.arbors) {
    if (a.lying) continue;
    const all = partsOn(design, a.id);
    const own = all.filter((p) => !specOf(p).hangs?.(p));
    const parts = own.length > 0 ? own : all;
    const spans = parts.map((p) => spanOn(p, a.id));
    // A rod with pipes around it goes down through all of them.
    const pipes =
      a.hold === 'sleeve' ? [] : design.arbors.filter((o) => o.hold === 'sleeve' && sameSpot(o, a));
    const low = Math.min(
      ...spans.map((p) => p.low),
      ...pipes.flatMap((o) => partsOn(design, o.id).map((p) => spanOn(p, o.id).low)),
    );
    const high = Math.max(...spans.map((p) => p.high));
    const empty = parts.length === 0;
    list.push({
      ...{
        id: a.id,
        name: a.name,
        owner: a.id,
        x: a.x,
        y: a.y,
        diameter: a.diameter,
        hold: a.hold,
        on: a.on,
        empty,
      },
      low: empty ? base + kit.gap : low,
      high: empty ? base + kit.gap + kit.pinion * 2 : high,
    });
    fixed.set(a.id, { from: a.from, to: a.to });
  }
  for (const e of escapements(design)) {
    const home = design.arbors.find((a) => a.id === e.arborId);
    if (!home) continue;
    const { lever, balance } = escapementPoints(e);
    const thin = home.diameter * 0.7;
    const half = e.width / 2;
    if (e.type === 'lever' && !e.fixedTeeth) {
      list.push({
        ...{ id: `${e.id}/lever`, name: 'Lever', owner: e.id, diameter: thin, hold: 'pivots', empty: false },
        ...{ x: home.x + lever.x, y: home.y + lever.y, low: e.at - half, high: e.at + half },
      });
      const rim = balanceRim(e.balanceRadius).height / 2;
      list.push({
        ...{
          id: `${e.id}/balance`,
          name: 'Balance',
          owner: e.id,
          diameter: thin,
          hold: 'pivots',
          empty: false,
        },
        ...{ x: home.x + balance.x, y: home.y + balance.y },
        ...{ low: Math.min(e.at - half, e.balanceAt - rim), high: e.balanceAt + rim + kit.gap * 4 },
      });
    }
  }
  return list.map((s) => {
    // Arbors in line with each other end where the next one begins.
    const inline = list.filter((o) => o.id !== s.id && o.hold !== 'sleeve' && sameSpot(o, s));
    const floor = Math.max(...inline.filter((o) => o.high <= s.low + 1e-9).map((o) => (o.high + s.low) / 2));
    const roof = Math.min(...inline.filter((o) => o.low >= s.high - 1e-9).map((o) => (o.low + s.high) / 2));
    const own = fixed.get(s.id) ?? {};
    const over = plates.filter((p) => plateDistance(p, s) < -s.diameter / 2);
    const tiny = kit.gap / 2;
    const below = over.filter((p) => top(p) <= s.low + tiny).sort((a, b) => top(b) - top(a))[0];
    const above = over.filter((p) => p.z >= s.high - tiny).sort((a, b) => a.z - b.z)[0];
    const stub = kit.gap * 2;
    // A sleeve is as long as what it carries. The others reach into the plates that hold them.
    const rides = s.hold === 'sleeve';
    // It ends before whatever stands next on a pipe inside or around it.
    const [under, next] = rides ? besides(design, s) : [-1 / 0, 1 / 0];
    const from =
      own.from ??
      Math.max(
        rides ? -1 / 0 : floor,
        below && !rides ? top(below) - below.thickness * 0.75 : Math.max(under, s.low - stub),
      );
    const to =
      own.to ??
      Math.min(
        rides ? 1 / 0 : roof,
        above && !rides && (s.hold !== 'post' || !below)
          ? above.z + above.thickness * 0.75
          : Math.min(next, s.high + stub),
      );
    // Nothing but the arbors of the hands comes through a dial.
    const shown = partsOn(design, s.id).some((p) => 'faces' in p && p.faces === 'down');
    const dial = shown
      ? undefined
      : design.plates.find((p) => p.role === 'dial' && p.z >= s.high && plateDistance(p, s) < 0);
    const end = dial && own.to === undefined ? Math.min(to, dial.z - kit.gap / 4) : to;
    const bearings = rides ? [] : over.filter((p) => p.z < end && top(p) > from).sort((a, b) => a.z - b.z);
    return { ...s, from, to: end, bearings };
  });
}

/** A ring or disc of metal at some height. Everything upright is made of these when looking for clashes. */
export interface Disc extends Point {
  partId: string;
  staffId: string;
  low: number;
  high: number;
  radius: number;
  /** Set for a ring: what fits inside. */
  inner?: number;
  /** Teeth, which may reach into those of a mate. */
  gear: boolean;
  /** Other parts that these teeth are meant for, when it is a wheel inside of a part. */
  mates?: string[];
}

export function discOf(part: Part, at: Point): Disc {
  const half = halfHeight(part);
  const ring = part.kind === 'gear' && part.type === 'internal';
  return {
    partId: part.id,
    staffId: part.arborId,
    x: at.x,
    y: at.y,
    low: part.at - half,
    high: part.at + half,
    radius: reach(part),
    gear: isGear(part),
    ...(ring ? { inner: (part.module * part.teeth) / 2 - part.module } : {}),
  };
}

export function discsOf(design: Design): Disc[] {
  const discs: Disc[] = [];
  for (const part of design.parts) {
    const arbor = design.arbors.find((a) => a.id === part.arborId);
    if (!arbor || arbor.lying) continue;
    const { discs: own } = specOf(part);
    discs.push(...(own ? own(part, arbor, design) : [discOf(part, arbor)]));
  }
  return discs;
}

/** The ends of the bodies that do not turn around an arbor, such as cylinders. */
const bodyEnds = (design: Design) =>
  design.parts.flatMap((part) => {
    const arbor = design.arbors.find((a) => a.id === part.arborId);
    const bodies = (arbor && specOf(part).still?.(part, arbor, design)) ?? [];
    return bodies.flatMap((b) => [
      { at: along(b.axis, b.low), r: b.wide[0] },
      { at: along(b.axis, b.high), r: b.wide[1] },
    ]);
  });

export const overlap = (a: { low: number; high: number }, b: { low: number; high: number }) =>
  Math.min(a.high, b.high) - Math.max(a.low, b.low);

/** Whether two discs would touch if they were at the same height. */
export function cover(a: Disc, b: Disc, air = 0): boolean {
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  if (d >= a.radius + b.radius + air) return false;
  if (a.inner !== undefined && d + b.radius + air <= a.inner) return false;
  if (b.inner !== undefined && d + a.radius + air <= b.inner) return false;
  return true;
}

/** Highest and lowest point of the whole design. */
export function rangeOf(design: Design): { low: number; high: number } {
  const shell = caseBox(design);
  const all = [
    ...design.plates.flatMap((p) => [p.z, top(p)]),
    ...staffsOf(design).flatMap((s) => [s.from, s.to]),
    ...design.parts.flatMap((p) => {
      const arbor = design.arbors.find((a) => a.id === p.arborId);
      if (arbor?.lying) return [arbor.lying.z - reach(p), arbor.lying.z + reach(p)];
      return p.kind === 'gear' ? [p.at] : [p.at - halfHeight(p), p.at + halfHeight(p)];
    }),
    ...bodyEnds(design).flatMap(({ at, r }) => [at[2] - r, at[2] + r]),
    ...(shell ? [shell.low, shell.high] : []),
  ];
  const kit = KITS[design.kind];
  if (all.length === 0) return { low: 0, high: kit.plate.thickness * 4 };
  return { low: Math.min(...all), high: Math.max(...all) };
}

export interface Bounds {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

/** Edges of the design seen from above. */
export function boundsOf(design: Design): Bounds | null {
  const spots: { x: number; y: number; r: number }[] = [
    ...design.plates.flatMap((p) => {
      if (p.shape.type === 'bridge') {
        const { radius } = p.shape;
        return p.shape.points.map((q) => ({ x: p.x + q.x, y: p.y + q.y, r: radius }));
      }
      if (p.shape.type === 'round') return [{ x: p.x, y: p.y, r: p.shape.radius }];
      const { width: w, height: h } = p.shape;
      return [
        { x: p.x - w / 2, y: p.y - h / 2, r: 0 },
        { x: p.x + w / 2, y: p.y + h / 2, r: 0 },
      ];
    }),
    ...design.arbors.map((a) => ({ x: a.x, y: a.y, r: a.diameter })),
    ...discsOf(design).map((d) => ({ x: d.x, y: d.y, r: d.radius })),
    ...bodyEnds(design).map(({ at, r }) => ({ x: at[0], y: at[1], r })),
  ];
  for (const part of design.parts) {
    const arbor = design.arbors.find((a) => a.id === part.arborId);
    if (arbor && part.kind === 'escapement' && part.type === 'deadbeat')
      spots.push({
        x: arbor.x + escapementPoints(part).lever.x,
        y: arbor.y + escapementPoints(part).lever.y - part.pendulum,
        r: part.bob,
      });
    if (arbor?.lying) {
      const a = (arbor.lying.angle * Math.PI) / 180;
      for (const at of [part.at - halfHeight(part), part.at + halfHeight(part)])
        spots.push({ x: arbor.x + at * Math.cos(a), y: arbor.y + at * Math.sin(a), r: reach(part) });
    }
  }
  const shell = caseBox(design);
  if (shell) spots.push({ x: shell.left, y: shell.bottom, r: 0 }, { x: shell.right, y: shell.top, r: 0 });
  if (spots.length === 0) return null;
  return {
    left: Math.min(...spots.map((s) => s.x - s.r)),
    right: Math.max(...spots.map((s) => s.x + s.r)),
    bottom: Math.min(...spots.map((s) => s.y - s.r)),
    top: Math.max(...spots.map((s) => s.y + s.r)),
  };
}

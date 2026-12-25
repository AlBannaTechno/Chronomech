import type { MaterialId, Point } from '../design';
import { type Design, type GearPart, KITS } from '../design';
import { type Disc, discsOf, overlap, solidPlates, staffsOf, top } from '../frame';
import { tipRadius } from '../gear';
import { plateDistance } from '../outline';
import { lyingDistance, type Solid, solidsOf } from '../solids';
import { innerWheel, meshed } from './calendar';
import type { Now } from './types';

/**
 * Wheels that belong to a part and are not gears of the design: the works of a rotor, a power reserve, a moon
 * or a crown. They are not saved. They follow from the design, so they find a free place by themselves and
 * move out of the way of whatever is added or moved.
 */
export interface Cog extends Point {
  /** Its name within the part, for its angle. */
  name: string;
  /** What it is, for the lists. */
  label: string;
  /** Height of its middle, as in the design. Its place counts from the origin of the drawing. */
  at: number;
  width: number;
  teeth: number;
  module: number;
  spokes?: number;
  material?: MaterialId;
  /** Radius of the hole in it. */
  bore: number;
  /** It meshes with another one, or sits on the same pin. Left out, the part says how it stands. */
  after?: { name: string; how: 'meshes' | 'with' };
  /** Parts of the design that its teeth reach into. */
  mates?: string[];
}

/** What a cog turns on. */
export interface Pin extends Point {
  /** Name of the first cog on it. */
  name: string;
  label: string;
  radius: number;
  low: number;
  high: number;
}

/** A small roller that lies on a cog and goes around with it. */
export interface Roller {
  on: string;
  /** From the axis of the cog, its direction there, and its size. */
  from: number;
  angle: number;
  radius: number;
  half: number;
}

export interface InnerTrain {
  cogs: Cog[];
  pins: Pin[];
  rollers?: Roller[];
  /** Angles of the cogs that follow no other one, rad. `angleOf` tells how a body of the design stands. */
  lead: (now: Now, angleOf: (body: string) => number) => Record<string, number>;
}

/** The same cog as a gear, for everything that draws gears. */
export const gearOf = (c: Cog): GearPart => ({
  ...innerWheel(c.teeth, c.module, c.width, c.spokes ?? 0),
  ...(c.material ? { material: c.material } : {}),
});
export const cogRadius = (c: Pick<Cog, 'teeth' | 'module'>) => tipRadius(innerWheel(c.teeth, c.module, 1));

/** How every cog stands, so that all teeth meet a gap. */
export function anglesOf(
  train: InnerTrain,
  now: Now,
  angleOf: (body: string) => number,
): Record<string, number> {
  const known = train.lead(now, angleOf);
  const byName = new Map(train.cogs.map((c) => [c.name, c]));
  const angle = (c: Cog): number => {
    const found = known[c.name];
    if (found !== undefined) return found;
    const before = c.after && byName.get(c.after.name);
    if (!before || !c.after) return 0;
    const own = angle(before);
    const made =
      c.after.how === 'with'
        ? own
        : meshed(own, before.teeth, c.teeth, Math.atan2(c.y - before.y, c.x - before.x));
    known[c.name] = made;
    return made;
  };
  for (const c of train.cogs) angle(c);
  return known;
}

/** Points at two distances from two others: none, or one on each side. */
export function crossings(a: Point, ra: number, b: Point, rb: number): Point[] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const d = Math.hypot(dx, dy);
  if (d < 1e-9 || d > ra + rb || d < Math.abs(ra - rb)) return [];
  const along = (d * d + ra * ra - rb * rb) / (2 * d);
  const off = Math.sqrt(Math.max(0, ra * ra - along * along));
  return [1, -1].map((side) => ({
    x: a.x + (dx * along - side * dy * off) / d,
    y: a.y + (dy * along + side * dx * off) / d,
  }));
}

export interface Round extends Point {
  radius: number;
  low: number;
  high: number;
}

/** Knows what is where, to find a free place for wheels that nobody has to place by hand. */
export class Room {
  readonly air: number;
  private readonly discs: Disc[];
  private readonly staffs: ReturnType<typeof staffsOf>;
  private readonly lying: Solid[];

  constructor(readonly design: Design) {
    this.air = KITS[design.kind].gap * 0.4;
    this.discs = discsOf(design);
    this.staffs = staffsOf(design).filter((s) => !s.empty);
    this.lying = design.arbors.some((a) => a.lying) ? solidsOf(design).filter((s) => s.lying) : [];
  }

  /** Counts the wheels of a part as taken from now on. */
  take(partId: string, train: InnerTrain) {
    this.discs.push(...innerDiscs(partId, train), ...train.pins.map((p) => pinDisc(partId, p)));
  }

  /** Something else that takes room, such as a stem that lies flat. */
  block(partId: string, round: Round) {
    this.discs.push({ ...round, partId, staffId: '', gear: false });
  }

  /** Whether a wheel turns freely there. `mates` are parts that its teeth may reach into. */
  free(r: Round, mates: readonly string[] = [], air = this.air): boolean {
    return (
      this.clear(r, mates, air) &&
      !this.design.plates.some(
        (p) => overlap(r, { low: p.z, high: top(p) }) > -air * 0.9 && plateDistance(p, r) < r.radius + air,
      )
    );
  }

  /** The same for a pin, which can pass through plates. */
  clear(r: Round, mates: readonly string[] = [], air = this.air): boolean {
    const near = (x: number, y: number, radius: number) =>
      Math.hypot(x - r.x, y - r.y) < radius + r.radius + air;
    return !(
      this.discs.some((d) => {
        if (overlap(r, d) <= -air * 0.9 || !near(d.x, d.y, d.radius)) return false;
        if (d.inner !== undefined && Math.hypot(d.x - r.x, d.y - r.y) + r.radius + air <= d.inner)
          return false;
        return !mates.includes(d.partId);
      }) ||
      this.staffs.some(
        (s) =>
          Math.hypot(s.x - r.x, s.y - r.y) > 1e-3 &&
          s.from < r.high + air &&
          s.to > r.low - air &&
          near(s.x, s.y, s.diameter / 2),
      ) ||
      this.lying.some((s) => {
        const wide = Math.max(...s.wide);
        const z = s.axis.o[2];
        return z - wide < r.high && z + wide > r.low && lyingDistance(s, r.x, r.y) < r.radius + air;
      })
    );
  }

  /** Whether it stays above or below the main plate, where it can be held. */
  inside(p: Point, radius: number): boolean {
    const plates = solidPlates(this.design);
    return plates.length === 0 || plates.some((q) => q.role === 'plate' && plateDistance(q, p) < -radius);
  }

  /** A pin for some cogs that share an axis, long enough to end in the plate that is nearest. */
  pin(cogs: Cog[], radius: number): Pin {
    const [first] = cogs as [Cog];
    const low = Math.min(...cogs.map((c) => c.at - c.width / 2)) - this.air;
    const high = Math.max(...cogs.map((c) => c.at + c.width / 2)) + this.air;
    const base = { name: first.name, label: first.label, x: first.x, y: first.y, radius };
    const holds = solidPlates(this.design)
      .filter((p) => plateDistance(p, first) < -radius)
      .flatMap((p) => [
        ...(top(p) <= low + 1e-6 ? [{ low: top(p) - p.thickness * 0.6, high }] : []),
        ...(p.z >= high - 1e-6 ? [{ low, high: p.z + p.thickness * 0.6 }] : []),
      ])
      .sort((a, b) => a.high - a.low - (b.high - b.low));
    const own = holds.find((h) => this.clear({ ...first, radius, ...h }));
    return { ...base, ...(own ?? { low, high }) };
  }
}

const pinDisc = (partId: string, p: Pin): Disc => ({
  ...{ partId, staffId: `${partId}/${p.name}`, gear: false },
  ...{ x: p.x, y: p.y, radius: p.radius, low: p.low, high: p.high },
});

/** Discs of the wheels, for finding clashes and what is under the pointer. */
export const innerDiscs = (partId: string, train: InnerTrain): Disc[] =>
  train.cogs.map((c) => ({
    ...{ partId, staffId: `${partId}/${c.name}`, gear: true, x: c.x, y: c.y, radius: cogRadius(c) },
    ...{ low: c.at - c.width / 2, high: c.at + c.width / 2 },
    ...(c.mates ? { mates: c.mates } : {}),
  }));

/** Teeth in words, pair by pair: "10 to 50, 8 to 48". */
export const inWords = (pairs: [number, number][]) => pairs.map(([a, b]) => `${a} to ${b}`).join(', ');

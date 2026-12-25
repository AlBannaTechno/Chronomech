import { centreDistance, tolerance, unlike } from './contact';
import {
  type Arbor,
  arborOf,
  type Design,
  type EscapementPart,
  emptyDesign,
  type GearPart,
  type GearType,
  halfHeight,
  isGear,
  isSource,
  KITS,
  type MaterialId,
  nextId,
  nextName,
  outerRadius,
  type Part,
  type Plate,
  type Point,
  partsOn,
  reach,
  spanOn,
  wormRadius,
} from './design';
import {
  boundsOf,
  cover,
  type Disc,
  discOf,
  discsOf,
  floorOf,
  mainPlate,
  overlap,
  solidPlates,
  staffsOf,
  top,
} from './frame';
import { PINION, pitchRadius, STANDARD_PRESSURE_ANGLE } from './gear';
import { plateDistance, plateReach } from './outline';
import { linksOf, relinked, specOf } from './parts';
import { escapementPoints } from './regulator';
import { Train } from './train';

/**
 * Every way to change a design. Each function returns a new design and leaves the old one alone, which is
 * what makes undo simple.
 */
export interface Made {
  design: Design;
  /** The new thing, to be selected. */
  id: string;
}

const DEG = Math.PI / 180;
const tidy = (v: number) => Number(v.toFixed(4));
const polar = (from: Point, r: number, degrees: number): Point => ({
  x: from.x + r * Math.cos(degrees * DEG),
  y: from.y + r * Math.sin(degrees * DEG),
});
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------------------------------------------------------------- heights

/** The lowest height at which a disc turns freely. `at` is its middle. */
export function freeHeight(
  design: Design,
  spot: Point,
  radius: number,
  width: number,
  staffId?: string,
  least = floorOf(design),
): number {
  const { gap } = KITS[design.kind];
  const disc = (low: number): Disc => ({
    ...{ partId: '', staffId: staffId ?? '', x: spot.x, y: spot.y, gear: true },
    ...{ low, high: low + width, radius },
  });
  const others = discsOf(design).filter((d) => cover(disc(0), d, gap / 2) || d.staffId === staffId);
  const plates = solidPlates(design).filter((p) => plateDistance(p, spot) < radius);
  const staffs = staffsOf(design).filter(
    (s) => s.id !== staffId && apart(s, spot) > 1e-6 && apart(s, spot) < radius + s.diameter / 2,
  );
  const { pinion, wheel, profile } = KITS[design.kind];
  // A thin wheel is met by a longer pinion, which needs room above the plate as well.
  const under = profile === 'watch' && width <= wheel * 1.5 ? Math.max(0, (pinion - width) / 2) : 0;
  const start = least + gap + under;
  const steps = [start, ...others.map((d) => d.high + gap), ...plates.map((p) => top(p) + gap)]
    .filter((z) => z >= start - 1e-9)
    .sort((a, b) => a - b);
  const free = steps.find((low) => {
    const own = { low: low - gap * 0.9, high: low + width + gap * 0.9 };
    return (
      !others.some((d) => overlap(own, d) > 0) &&
      !plates.some((p) => overlap(own, { low: p.z, high: top(p) }) > 0) &&
      !staffs.some((s) => overlap(own, { low: s.from, high: s.to }) > 0)
    );
  });
  // With an arbor in the way at every height, it goes on top of the other wheels and is reported.
  return tidy((free ?? steps.at(-1) ?? start) + width / 2);
}

// ---------------------------------------------------------------- frame

export function addPlate(
  design: Design,
  shape: Plate['shape'],
  at: Point,
  role: Plate['role'] = 'plate',
): Made {
  const kit = KITS[design.kind];
  const id = nextId(design, 'p');
  const first = !design.plates.some((p) => p.role === 'plate');
  const { high } = staffsOf(design).reduce((r, s) => ({ high: Math.max(r.high, s.high) }), {
    high: floorOf(design),
  });
  const plate: Plate = {
    id,
    role,
    shape,
    name: role === 'dial' ? 'Dial' : first ? 'Main plate' : nextName(design, 'Plate'),
    x: tidy(at.x),
    y: tidy(at.y),
    z: first && role === 'plate' ? 0 : tidy(high + kit.gap),
    thickness: kit.plate.thickness,
    material: design.kind === 'machine' ? 'steel' : 'brass',
  };
  if (role === 'dial') {
    plate.thickness = design.kind === 'watch' ? 0.4 : 1;
    const { side, start } = frontOf(design);
    plate.z = tidy(side === 'down' ? start - plate.thickness : start);
  }
  // What was already there stood on the table. Now it stands on the plate.
  const base = first && role === 'plate' ? lift(design, plate.thickness) : design;
  return { design: { ...base, plates: [...base.plates, plate] }, id };
}

const lift = (design: Design, by: number): Design => ({
  ...design,
  plates: design.plates.map((p) => ({ ...p, z: tidy(p.z + by) })),
  parts: design.parts.map((p) => {
    const arbor = arborOf(design, p.arborId);
    if (arbor.lying) return p;
    const next = { ...p, at: tidy(p.at + by) };
    if (next.kind === 'escapement') next.balanceAt = tidy(next.balanceAt + by);
    return next;
  }),
  arbors: design.arbors.map((a) => (a.lying ? { ...a, lying: { ...a.lying, z: tidy(a.lying.z + by) } } : a)),
});

/** The side that is read, and where the next thing on that side can go. */
function frontOf(design: Design): { side: 'up' | 'down'; start: number } {
  const { gap } = KITS[design.kind];
  const plate = mainPlate(design);
  const discs = discsOf(design);
  if (design.kind === 'watch' && plate) {
    const low = Math.min(plate.z, ...discs.filter((d) => d.high <= plate.z).map((d) => d.low));
    return { side: 'down', start: low - gap };
  }
  const high = Math.max(floorOf(design), ...solidPlates(design).map(top), ...discs.map((d) => d.high));
  return { side: 'up', start: high + gap };
}

/** Free places for the feet of a bridge near the edge of the main plate, on the outside of what it holds. */
function feetFor(design: Design, points: Point[], z: number): Point[] {
  const plate = mainPlate(design);
  const kit = KITS[design.kind];
  if (!plate) return [];
  const middle = {
    x: points.reduce((s, p) => s + p.x, 0) / points.length,
    y: points.reduce((s, p) => s + p.y, 0) / points.length,
  };
  const discs = discsOf(design);
  const size = kit.bridge.radius * 0.7;
  const feet: Point[] = [];
  const spots: { p: Point; score: number }[] = [];
  for (let a = 0; a < 360; a += 4) {
    // Outwards from the middle of the plate until just inside its edge.
    let r = plateReach(plate);
    let p = polar(plate, r, a);
    while (r > 0 && plateDistance(plate, p) > -size) {
      r -= size / 4;
      p = polar(plate, r, a);
    }
    const free = Math.min(
      ...discs.filter((d) => d.low < z && d.high > top(plate)).map((d) => apart(d, p) - d.radius - size),
      size * 2,
    );
    if (free < 0) continue;
    spots.push({ p: { x: tidy(p.x), y: tidy(p.y) }, score: Math.min(...points.map((q) => apart(p, q))) });
  }
  spots.sort((a, b) => a.score - b.score);
  // Staffs that belong to another bridge have to stay beside this one.
  const foreign = staffsOf(design).filter((s) => s.high > z && points.every((p) => apart(p, s) > 1e-6));
  const clear = (list: Point[]) => {
    const trial = { x: 0, y: 0, shape: { type: 'bridge', points: list, radius: kit.bridge.radius } } as Plate;
    return foreign.every((s) => plateDistance(trial, s) > s.diameter);
  };
  for (const s of spots) {
    if (feet.length === 2) break;
    if (feet.every((f) => apart(f, s.p) > kit.bridge.radius * 3.2) && clear([...points, ...feet, s.p]))
      feet.push(s.p);
  }
  if (feet.length === 0 && spots[0]) feet.push(spots[0].p);
  return feet.length > 0 ? feet : [polar(middle, kit.bridge.radius * 3, 90)];
}

/**
 * A bridge over some arbors. It goes just above everything they carry, and stands on feet at the edge of
 * the main plate, unless places for the feet are given.
 */
export function addBridge(design: Design, staffIds: string[], feet?: Point[]): Made | null {
  const kit = KITS[design.kind];
  const held = staffsOf(design).filter((s) => staffIds.includes(s.id));
  if (held.length === 0) return null;
  const spots = held.map(({ x, y }) => ({ x, y }));
  const start = Math.max(...held.map((s) => s.high)) + kit.gap;
  const stand = feet && feet.length > 0 ? feet : feetFor(design, spots, start);
  const all = [...spots, ...stand];
  const [origin] = all as [Point];
  const id = nextId(design, 'p');
  const make = (z: number): Plate => ({
    ...{ id, role: 'bridge', name: nextName(design, 'Bridge'), x: origin.x, y: origin.y },
    shape: {
      type: 'bridge',
      points: all.map((p) => ({ x: tidy(p.x - origin.x), y: tidy(p.y - origin.y) })),
      radius: kit.bridge.radius,
    },
    ...{ z: tidy(z), thickness: kit.bridge.thickness, material: 'nickel' },
  });
  // Up until it clears the wheels that pass under it.
  const discs = discsOf(design);
  const blocks = (z: number) => {
    const plate = make(z);
    const own = { low: z - kit.gap * 0.9, high: top(plate) + kit.gap * 0.9 };
    return (
      discs.some((d) => overlap(own, d) > 0 && plateDistance(plate, d) < d.radius) ||
      design.plates.some((p) => overlap(own, { low: p.z, high: top(p) }) > 0 && platesMeet(plate, p))
    );
  };
  const steps = [start, ...discs.map((d) => d.high + kit.gap), ...design.plates.map((p) => top(p) + kit.gap)]
    .filter((z) => z >= start - 1e-9)
    .sort((a, b) => a - b);
  const z = steps.find((s) => !blocks(s)) ?? start;
  return { design: { ...design, plates: [...design.plates, make(z)] }, id };
}

export function platesMeet(a: Plate, b: Plate): boolean {
  const probe = (p: Plate): Point[] => {
    const { shape } = p;
    if (shape.type === 'bridge')
      return shape.points.flatMap((q, i) =>
        shape.points.slice(i).flatMap((o) =>
          [0, 0.25, 0.5, 0.75, 1].map((t) => ({
            x: p.x + q.x + (o.x - q.x) * t,
            y: p.y + q.y + (o.y - q.y) * t,
          })),
        ),
      );
    return [p];
  };
  const wide = (p: Plate) => (p.shape.type === 'bridge' ? p.shape.radius : 0);
  return (
    probe(a).some((q) => plateDistance(b, q) < wide(a)) || probe(b).some((q) => plateDistance(a, q) < wide(b))
  );
}

/** Where a bridge or plate stands on the plate below: its points that hold no arbor. */
export function pillarsOf(design: Design): (Point & { plateId: string; from: number; to: number })[] {
  const staffs = staffsOf(design);
  const base = mainPlate(design);
  return design.plates.flatMap((p) => {
    if (!base || p.id === base.id || p.role === 'dial' || p.z < top(base)) return [];
    const spots: Point[] =
      p.shape.type === 'bridge' ? p.shape.points.map((q) => ({ x: q.x + p.x, y: q.y + p.y })) : cornersOf(p);
    return spots
      .filter((q) => staffs.every((s) => apart(s, q) > s.diameter) && plateDistance(base, q) < 0)
      .map((q) => ({ ...q, plateId: p.id, from: top(base), to: p.z }));
  });
}

function cornersOf({ shape, x, y }: Plate): Point[] {
  if (shape.type === 'round') return [45, 135, 225, 315].map((a) => polar({ x, y }, shape.radius * 0.9, a));
  if (shape.type === 'bridge') return [];
  const [w, h] = [shape.width * 0.44, shape.height * 0.42];
  return [
    { x: x - w, y: y - h },
    { x: x + w, y: y - h },
    { x: x + w, y: y + h },
    { x: x - w, y: y + h },
  ];
}

// ---------------------------------------------------------------- arbors

export function addArbor(design: Design, at: Point, patch: Partial<Arbor> = {}): Made {
  const id = nextId(design, 'a');
  const arbor: Arbor = {
    ...{ id, name: nextName(design, 'Arbor'), diameter: KITS[design.kind].arbor, hold: 'pivots' },
    ...{ x: tidy(at.x), y: tidy(at.y) },
    ...patch,
  };
  return { design: { ...design, arbors: [...design.arbors, arbor] }, id };
}

/** The arbor under a point. Of those in line with each other, the first one. */
export function arborAt(design: Design, at: Point, within: number): Arbor | null {
  const near = design.arbors
    .map((arbor) => ({ arbor, distance: arborDistance(design, arbor, at) }))
    .filter((n) => n.distance < Math.max(within, n.arbor.diameter / 2))
    .sort((a, b) => a.distance - b.distance)[0];
  return near?.arbor ?? null;
}

/** Ends of a lying arbor, along itself. */
export function lyingSpan(design: Design, arbor: Arbor): { from: number; to: number } {
  const kit = KITS[design.kind];
  const parts = partsOn(design, arbor.id);
  const ends = parts.flatMap((p) => {
    const { low, high } = spanOn(p, arbor.id);
    return [low, high];
  });
  const extra = arbor.diameter * 1.5;
  return {
    from: arbor.from ?? Math.min(...ends, parts.length === 0 ? -kit.pinion * 3 : 1 / 0) - extra,
    to: arbor.to ?? Math.max(...ends, parts.length === 0 ? kit.pinion * 3 : -1 / 0) + extra,
  };
}

function arborDistance(design: Design, arbor: Arbor, at: Point): number {
  if (!arbor.lying) return apart(arbor, at);
  const { from, to } = lyingSpan(design, arbor);
  const [c, s] = [Math.cos(arbor.lying.angle * DEG), Math.sin(arbor.lying.angle * DEG)];
  const t = Math.min(to, Math.max(from, (at.x - arbor.x) * c + (at.y - arbor.y) * s));
  return Math.hypot(at.x - arbor.x - t * c, at.y - arbor.y - t * s);
}

// ---------------------------------------------------------------- gears

/** Settings of the gear tool. */
export interface GearSettings {
  type: GearType;
  teeth: number;
  module: number;
  width: number;
  material: MaterialId;
  /** Takes tooth size and shape from the gear it meets. */
  match: boolean;
}

export const gearSettings = (design: Design, type: GearType = 'spur'): GearSettings => {
  const kit = KITS[design.kind];
  const teeth = { spur: 60, helical: 40, internal: 80, bevel: 24, worm: 1 }[type];
  return {
    ...{ type, teeth, module: kit.module, match: true },
    width: type === 'worm' ? tidy(kit.module * 14) : type === 'bevel' ? kit.wheel * 1.4 : kit.wheel,
    material: defaultMaterial(design, type, teeth),
  };
};

export const defaultMaterial = (design: Design, type: GearType, teeth: number): MaterialId => {
  if (type === 'worm' || teeth <= PINION + 6) return 'steel';
  return design.kind === 'machine' ? 'bronze' : 'brass';
};
/** A pinion is made longer than the wheel it meets. */
export const defaultWidth = (design: Design, type: GearType, teeth: number, module: number) => {
  const kit = KITS[design.kind];
  if (type === 'worm') return tidy(module * 14);
  return teeth <= PINION ? kit.pinion : kit.wheel;
};

export function shapeGear(design: Design, s: GearSettings): Omit<GearPart, 'id' | 'name' | 'arborId' | 'at'> {
  const kit = KITS[design.kind];
  const plain = s.type === 'spur' ? kit.profile : 'involute';
  const wheel = s.type !== 'worm' && s.type !== 'bevel' && s.type !== 'internal' && s.teeth > 24;
  return {
    ...{ kind: 'gear', type: s.type, teeth: s.teeth, module: s.module, width: s.width, material: s.material },
    ...{ pressureAngle: STANDARD_PRESSURE_ANGLE, profile: plain, spokes: wheel ? 5 : 0 },
    ...(s.type === 'helical' ? { helix: 20 } : {}),
    ...(s.type === 'worm' ? { helix: 5, worm: 10 } : {}),
    ...(s.type === 'bevel' ? { mateTeeth: s.teeth, facing: 1 as const } : {}),
  };
}

/** Where a gear would go if it were placed now. */
export interface GearSpot extends Point {
  gear: Omit<GearPart, 'id' | 'name' | 'arborId'>;
  /** The arbor it goes on. Without one, it gets its own. */
  arborId?: string;
  lying?: { angle: number; z: number };
  /** Gears it would mesh with. */
  mates: string[];
  /** Distance and direction from the first mate. */
  from?: { x: number; y: number; distance: number; angle: number };
  clash: boolean;
}

export interface Grip {
  /** How near the pointer has to be, mm. */
  reach: number;
  /** Grid to fall back on, or zero. */
  grid: number;
}

const toGrid = (v: number, grid: number) => (grid > 0 ? Math.round(v / grid) * grid : v);

/** Turns a direction to a multiple of 15° when it is close to one. */
const settleAngle = (degrees: number, grid: number) => {
  const round = Math.round(degrees / 15) * 15;
  if (grid > 0 && Math.abs(round - degrees) < 2.5) return round;
  return grid > 0 ? Math.round(degrees) : degrees;
};

export function gearSpot(design: Design, settings: GearSettings, at: Point, grip: Grip): GearSpot {
  const base = shapeGear(design, settings);
  const near = arborAt(design, at, grip.reach * 0.7);
  if (near && settings.type !== 'worm') {
    const gear = { ...base, at: 0 };
    if (near.lying) {
      const [c, s] = [Math.cos(near.lying.angle * DEG), Math.sin(near.lying.angle * DEG)];
      gear.at = tidy((at.x - near.x) * c + (at.y - near.y) * s);
    } else gear.at = freeHeight(design, near, outerRadius({ ...gear } as GearPart), gear.width, near.id);
    return { x: near.x, y: near.y, gear, arborId: near.id, mates: [], clash: false };
  }

  const candidates: { spot: GearSpot; off: number }[] = [];
  for (const mate of design.parts.filter(isGear)) {
    const home = arborOf(design, mate.arborId);
    const gear = { ...base, at: 0 } as GearPart;
    if (settings.match) gear.module = mate.module;
    if (gear.type === 'spur') gear.profile = mate.profile;
    if (gear.type === 'helical' && mate.type === 'helical') gear.helix = -(mate.helix ?? 0);
    const heading = Math.atan2(at.y - home.y, at.x - home.x) / DEG;

    if (gear.type === 'bevel') {
      if (mate.type !== 'bevel' || home.lying) continue;
      const angle = settleAngle(heading, grip.grid);
      const far = pitchRadius(mate);
      const off = Math.abs(apart(home, at) - far);
      if (off > grip.reach + pitchRadius(gear)) continue;
      const z = mate.at + (mate.facing ?? 1) * pitchRadius(gear);
      Object.assign(gear, { at: far, facing: -1, mateTeeth: mate.teeth });
      const spot: GearSpot = {
        ...{ x: home.x, y: home.y, gear, mates: [mate.id], clash: false },
        lying: { angle: ((angle % 360) + 360) % 360, z: tidy(z) },
        from: { x: home.x, y: home.y, distance: far, angle },
      };
      candidates.push({ spot, off });
      continue;
    }
    if (gear.type === 'worm') {
      if (home.lying || (mate.type !== 'spur' && mate.type !== 'helical')) continue;
      const distance = wormRadius(gear) + pitchRadius(mate);
      const off = Math.abs(apart(home, at) - distance);
      if (off > grip.reach * 1.5) continue;
      const angle = settleAngle(heading, grip.grid);
      gear.width = tidy(gear.module * 14);
      const spot: GearSpot = {
        ...polar(home, distance, angle),
        ...{ gear, mates: [mate.id], clash: false },
        lying: { angle: (((angle + 90) % 180) + 180) % 180, z: mate.at },
        from: { x: home.x, y: home.y, distance, angle },
      };
      candidates.push({ spot, off });
      continue;
    }
    if (mate.type === 'worm' && home.lying && (gear.type === 'spur' || gear.type === 'helical')) {
      const [c, s] = [Math.cos(home.lying.angle * DEG), Math.sin(home.lying.angle * DEG)];
      const side = (at.x - home.x) * -s + (at.y - home.y) * c >= 0 ? 1 : -1;
      const distance = wormRadius(mate) + pitchRadius(gear);
      const foot = { x: home.x + mate.at * c, y: home.y + mate.at * s };
      const place = { x: foot.x - s * side * distance, y: foot.y + c * side * distance };
      if (apart(place, at) > grip.reach * 2) continue;
      gear.at = home.lying.z;
      candidates.push({
        spot: { ...place, gear, mates: [mate.id], clash: false },
        off: apart(place, at),
      });
      continue;
    }
    if (home.lying || unlike(gear, mate)) continue;
    const distance = centreDistance(gear, mate);
    const off = Math.abs(apart(home, at) - distance);
    if (distance < 1e-6 || off > grip.reach) continue;
    gear.at = mate.at;
    const angle = settleAngle(heading, grip.grid);
    const spot: GearSpot = {
      ...polar(home, distance, angle),
      ...{ gear, mates: [mate.id], clash: false },
      from: { x: home.x, y: home.y, distance, angle: ((angle % 360) + 360) % 360 },
    };
    candidates.push({ spot, off });
  }
  candidates.sort((a, b) => a.off - b.off);
  const [best, second] = candidates;
  if (best) {
    const both = second && meetBoth(design, best.spot, second.spot, at, grip.reach);
    return withClash(design, both || best.spot);
  }

  const gear = { ...base, at: 0 } as GearPart;
  const spot = { x: tidy(toGrid(at.x, grip.grid)), y: tidy(toGrid(at.y, grip.grid)) };
  if (gear.type === 'worm') {
    const z = freeHeight(design, spot, outerRadius(gear), 2 * outerRadius(gear));
    return { ...spot, gear, mates: [], clash: false, lying: { angle: 0, z } };
  }
  gear.at = freeHeight(design, spot, outerRadius(gear), gear.width);
  return { ...spot, gear, mates: [], clash: false };
}

/** The place where a gear reaches two others at once. */
function meetBoth(design: Design, a: GearSpot, b: GearSpot, at: Point, within: number): GearSpot | null {
  if (!a.from || !b.from || a.lying || b.lying) return null;
  if (Math.abs(a.gear.at - b.gear.at) > (a.gear.width + b.gear.width) / 2 || a.gear.module !== b.gear.module)
    return null;
  const spot = crossing(a.from, a.from.distance, b.from, b.from.distance, at);
  if (!spot || apart(spot, at) > within * 1.5) return null;
  const heading = Math.atan2(spot.y - a.from.y, spot.x - a.from.x) / DEG;
  const from = { ...a.from, angle: (heading + 360) % 360 };
  return withClash(design, { ...a, ...spot, mates: [...a.mates, ...b.mates], from });
}

/** Where two circles cross, on the side nearest to a point. */
export function crossing(a: Point, ra: number, b: Point, rb: number, near: Point): Point | null {
  const d = apart(a, b);
  if (d < 1e-9 || d > ra + rb || d < Math.abs(ra - rb)) return null;
  const run = (d * d + ra * ra - rb * rb) / (2 * d);
  const off = Math.sqrt(Math.max(0, ra * ra - run * run));
  const [ux, uy] = [(b.x - a.x) / d, (b.y - a.y) / d];
  const spots = [1, -1].map((s) => ({
    x: a.x + ux * run - uy * off * s,
    y: a.y + uy * run + ux * off * s,
  })) as [Point, Point];
  return apart(spots[0], near) < apart(spots[1], near) ? spots[0] : spots[1];
}

function withClash(design: Design, spot: GearSpot): GearSpot {
  if (spot.lying) return spot;
  const disc = discOf({ ...spot.gear, id: '', name: '', arborId: '' } as GearPart, spot);
  const { gap } = KITS[design.kind];
  const clash =
    discsOf(design).some(
      (d) => !spot.mates.includes(d.partId) && overlap(d, disc) > gap * 0.02 && cover(d, disc),
    ) ||
    staffsOf(design).some(
      (s) =>
        apart(s, spot) > 1e-6 &&
        !spot.mates.some((m) => design.parts.find((p) => p.id === m)?.arborId === s.id) &&
        apart(s, spot) < disc.radius + s.diameter / 2 &&
        overlap(disc, { low: s.from, high: s.to }) > gap * 0.02,
    );
  return { ...spot, clash };
}

export function gearName(design: Design, gear: Pick<GearPart, 'type' | 'teeth'>): string {
  if (gear.type === 'worm') return nextName(design, 'Worm');
  if (gear.type === 'internal') return nextName(design, 'Ring');
  if (gear.type === 'bevel') return nextName(design, 'Bevel');
  if (design.kind === 'machine') return nextName(design, 'Gear');
  return nextName(design, gear.teeth <= PINION ? 'Pinion' : 'Wheel');
}

export function placeGear(design: Design, spot: GearSpot): Made {
  let next = design;
  let { arborId } = spot;
  if (!arborId) {
    const made = addArbor(next, spot, spot.lying ? { lying: spot.lying } : {});
    next = made.design;
    arborId = made.id;
  }
  const id = nextId(next, 'g');
  const gear: GearPart = { ...spot.gear, id, arborId, name: gearName(next, spot.gear) };
  const barrel = gear.type !== 'worm' && next.parts.some((p) => p.kind === 'spring' && p.arborId === arborId);
  if (barrel) gear.spokes = 0;
  // The cone of a bevel gear depends on its mate, so the mate is cut to match.
  const parts = next.parts.map((p) =>
    gear.type === 'bevel' && spot.mates.includes(p.id) ? { ...p, mateTeeth: gear.teeth } : p,
  );
  const made = { ...next, parts: [...parts, gear] };
  return { design: barrel ? fitBarrel(made, gear) : made, id };
}

/** Keeps a barrel just inside the teeth of its wheel, so that the pinion can reach them. */
function fitBarrel(design: Design, wheel: GearPart): Design {
  const radius = tidy(pitchRadius(wheel) - 2.5 * wheel.module);
  const largest = partsOn(design, wheel.arborId)
    .filter(isGear)
    .every((g) => pitchRadius(g) <= pitchRadius(wheel));
  if (!largest || radius <= 0) return design;
  return {
    ...design,
    parts: design.parts.map((p) =>
      p.kind === 'spring' && p.arborId === wheel.arborId ? { ...p, radius } : p,
    ),
  };
}

// ---------------------------------------------------------------- other parts

type Fresh<K extends Part['kind']> = Omit<Extract<Part, { kind: K }>, 'id' | 'name' | 'arborId'>;
type AnyFresh = { [K in Part['kind']]: Fresh<K> }[Part['kind']];

export function addPart(design: Design, name: string, arborId: string, part: AnyFresh): Made {
  const id = nextId(design, 'x');
  const taken = design.parts.some((p) => p.name === name);
  const made = { ...part, id, arborId, name: taken ? nextName(design, name) : name } as Part;
  return { design: { ...design, parts: [...design.parts, made] }, id };
}

const without = (design: Design, drop: (p: Part) => boolean): Design => ({
  ...design,
  parts: design.parts.filter((p) => !drop(p)),
});
/** One arbor has one source at most. */
const undriven = (design: Design, arborId: string) =>
  without(design, (p) => isSource(p) && p.arborId === arborId);

/** Height for something bulky: outside the plates, on the end of the arbor that no other one is in line with. */
function outside(design: Design, arbor: Arbor, radius: number, half: number): number {
  const { gap } = KITS[design.kind];
  const middle = (id: string) => partsOn(design, id).reduce((s, p, _, all) => s + p.at / all.length, 0);
  const inline = design.arbors.filter((a) => a.id !== arbor.id && apart(a, arbor) < 1e-6);
  if (inline.some((a) => middle(a.id) > middle(arbor.id))) {
    const low = Math.min(floorOf(design), ...solidPlates(design).map((p) => p.z));
    return tidy(low - gap * 2 - half);
  }
  const ends = [
    floorOf(design),
    ...solidPlates(design).map(top),
    ...partsOn(design, arbor.id).map((p) => p.at + halfHeight(p)),
  ];
  return freeHeight(design, arbor, radius, half * 2, arbor.id, Math.max(...ends) + gap);
}

export function addMotor(design: Design, arborId: string): Made {
  const base = undriven(design, arborId);
  const { lying } = arborOf(base, arborId);
  const at = lying
    ? tidy(lyingSpan(base, arborOf(base, arborId)).from - 34)
    : outside(base, arborOf(base, arborId), 33, 31);
  return addPart(base, 'Motor', arborId, { kind: 'motor', at, torque: 0.55, rpm: 3000 });
}

export function addBrake(design: Design, arborId: string): Made {
  const { lying } = arborOf(design, arborId);
  const at = lying
    ? tidy(lyingSpan(design, arborOf(design, arborId)).to + 10)
    : outside(design, arborOf(design, arborId), 50, 6);
  return addPart(design, 'Load', arborId, { kind: 'brake', at, torque: 0.5 });
}

/** A mainspring in its barrel. It sits on top of the wheel on its arbor, or waits for one. */
export function addSpring(design: Design, arborId: string): Made {
  const free = undriven(design, arborId);
  // The wheel of a barrel is a solid disc, the lid of the drum.
  const base = {
    ...free,
    parts: free.parts.map((p) => (isGear(p) && p.arborId === arborId ? { ...p, spokes: 0 } : p)),
  };
  const arbor = arborOf(base, arborId);
  const wheel = partsOn(base, arborId)
    .filter(isGear)
    .sort((a, b) => b.teeth - a.teeth)[0];
  const large = design.kind !== 'watch';
  const height = large ? 14 : 1.4;
  const radius = wheel
    ? tidy(Math.max(pitchRadius(wheel) - 2.5 * wheel.module, large ? 10 : 2))
    : large
      ? 30
      : 5;
  const least = wheel ? wheel.at + wheel.width / 2 - KITS[design.kind].gap : floorOf(base);
  const at = wheel
    ? tidy(wheel.at + wheel.width / 2 + height / 2)
    : freeHeight(base, arbor, radius, height, arborId, least);
  return addPart(base, 'Mainspring', arborId, {
    ...{ kind: 'spring', at, height, radius, turns: 6, fade: 0.6, torque: large ? 0.12 : 0.006 },
  });
}

export function addWeight(design: Design, arborId: string): Made {
  const base = undriven(design, arborId);
  const [drum, height] = [18, 16];
  const at = freeHeight(base, arborOf(base, arborId), drum + 3, height, arborId);
  return addPart(base, 'Weight', arborId, { kind: 'weight', at, mass: 1.4, drum, drop: 400, height });
}

/** Escape wheel, lever and balance, turned to where there is room for them. */
export function addEscapement(design: Design, arborId: string): Made {
  const base = without(design, (p) => p.kind === 'escapement' && p.arborId === arborId);
  const kit = KITS[design.kind];
  const arbor = arborOf(base, arborId);
  const small = design.kind === 'watch';
  const width = small ? 0.25 : 2.5;
  const part: Fresh<'escapement'> = {
    ...{ kind: 'escapement', at: 0, type: small ? 'lever' : 'deadbeat', width },
    ...{ teeth: small ? 15 : 30, radius: small ? 2.1 : 24, direction: 90, balanceDirection: 90 },
    ...{ hz: 2.5, balanceRadius: small ? 4.4 : 20, balanceAt: 0, pendulum: 248.2, bob: 26 },
  };
  part.at = freeHeight(base, arbor, part.radius, width, arborId);
  if (part.type === 'lever') {
    const plate = mainPlate(base);
    const discs = discsOf(base).filter((d) => d.staffId !== arborId);
    let best = Number.NEGATIVE_INFINITY;
    for (let direction = 0; direction < 360; direction += 10)
      for (let turn = -90; turn <= 90; turn += 15) {
        const trial = { ...part, direction, balanceDirection: direction + turn } as EscapementPart;
        const { lever, balance } = escapementPoints(trial);
        const l = { x: arbor.x + lever.x, y: arbor.y + lever.y };
        const b = { x: arbor.x + balance.x, y: arbor.y + balance.y };
        // The balance hangs over the wheels, but its staff and that of the lever have to pass beside them.
        const room = (p: Point) => Math.min(kit.arbor * 2, ...discs.map((d) => apart(d, p) - d.radius));
        const edge = plate ? -plateDistance(plate, b) - part.balanceRadius : 0;
        const over = discs.reduce(
          (sum, d) => sum + Math.max(0, d.radius + part.balanceRadius - apart(d, b)),
          0,
        );
        const score =
          20 * Math.min(0, room(l)) +
          20 * Math.min(0, room(b)) +
          10 * Math.min(0, edge - kit.gap) -
          over -
          Math.abs(turn) * 0.004 * part.radius;
        if (score > best) {
          best = score;
          part.direction = direction;
          part.balanceDirection = (((direction + turn) % 360) + 360) % 360;
        }
      }
    const { balance } = escapementPoints(part as EscapementPart);
    const rim = 0.16 * part.balanceRadius;
    const spot = { x: arbor.x + balance.x, y: arbor.y + balance.y };
    part.balanceAt = freeHeight(base, spot, part.balanceRadius * 1.05, rim, undefined, part.at + width);
  }
  return addPart(base, 'Escapement', arborId, part);
}

export function addPlanetary(design: Design, arborId: string): Made {
  const kit = KITS[design.kind];
  const sun = arborOf(design, arborId);
  const out = addArbor(design, sun, { name: nextName(design, 'Carrier') });
  const shape = { sun: 18, planet: 18, planets: 3, module: kit.module };
  const radius = (shape.module * (18 + 36)) / 2 + 3.4 * shape.module;
  const at = freeHeight(design, sun, radius, kit.wheel, arborId);
  return addPart(out.design, 'Planetary', arborId, {
    ...{ kind: 'planetary', at, width: kit.wheel, outId: out.id },
    ...shape,
  });
}

/** How far a hand can reach. */
function dialRadius(design: Design): number {
  const dial = design.plates.find((p) => p.role === 'dial') ?? mainPlate(design);
  return dial ? plateReach(dial) : KITS[design.kind].plate.radius;
}

export function addHand(design: Design, arborId: string, shows: 'hour' | 'minute' | 'second'): Made {
  const { side, start } = frontOf(design);
  const size = KITS[design.kind].detail === 1 ? 10 : 1;
  const step = { hour: 0.45, minute: 0.8, second: 1.15 }[shows] * size;
  const long = { hour: 0.55, minute: 0.82, second: 0.86 }[shows];
  const base = without(design, (p) => p.kind === 'hand' && p.shows === shows);
  const label = { hour: 'Hour hand', minute: 'Minute hand', second: 'Seconds hand' }[shows];
  const dial = design.plates.find((p) => p.role === 'dial');
  const face = dial ? (side === 'down' ? dial.z : top(dial)) : start;
  return addPart(base, label, arborId, {
    ...{ kind: 'hand', shows, faces: side, length: tidy(dialRadius(design) * long) },
    at: tidy(side === 'down' ? face - step : face + step),
  });
}

/**
 * The four wheels that turn the hour hand twelve times slower than the minute hand, with both hands and
 * the dial, on the side that is read.
 */
export function addMotionWork(design: Design, arborId: string): Made {
  const kit = KITS[design.kind];
  const small = design.kind === 'watch';
  const module = small ? 0.14 : 1;
  const [thin, thick] = small ? [0.25, 0.4] : [2.5, 5];
  const centre = arborOf(design, arborId);
  const dialless = { ...design, plates: design.plates.filter((p) => p.role !== 'dial') };
  let next = without(dialless, (p) => p.kind === 'hand');
  const { side, start } = frontOf(next);
  const sign = side === 'down' ? -1 : 1;
  const first = tidy(start + (sign * thick) / 2);
  const second = tidy(start + sign * (thick + kit.gap + thick / 2));
  const wheel = (teeth: number, width: number, at: number, name: string, home: string) => {
    const s: GearSettings = {
      ...{ type: 'spur', teeth, module, width, match: false },
      material: teeth <= PINION ? 'steel' : 'brass',
    };
    const id = nextId(next, 'g');
    const gear: GearPart = { ...shapeGear(next, s), id, name, at, arborId: home };
    next = { ...next, parts: [...next.parts, gear] };
    return id;
  };
  const spot = (() => {
    const plate = mainPlate(design);
    // Beside the centre, away from arbors that come through on this side.
    const others = staffsOf(design).filter((s) => s.id !== arborId);
    let best = { angle: 0, room: Number.NEGATIVE_INFINITY };
    for (let angle = 0; angle < 360; angle += 15) {
      const p = polar(centre, module * 20, angle);
      const room = Math.min(...others.map((s) => apart(s, p)), plate ? -plateDistance(plate, p) : 1e3);
      if (room > best.room + 1e-6) best = { angle, room };
    }
    return polar(centre, module * 20, best.angle);
  })();
  const id = wheel(10, thick, first, 'Cannon pinion', arborId);
  const post = addArbor(next, spot, { name: 'Minute work', hold: 'post' });
  next = post.design;
  wheel(30, thin, first, 'Minute wheel', post.id);
  wheel(8, thick, second, 'Minute pinion', post.id);
  const pipe = addArbor(next, centre, {
    ...{ name: 'Hour pipe', hold: 'sleeve', on: arborId, diameter: centre.diameter * 1.8 },
  });
  next = pipe.design;
  wheel(32, thin, second, 'Hour wheel', pipe.id);
  const plate = mainPlate(design);
  const radius = plate ? plateReach(plate) * 0.98 : kit.plate.radius;
  next = addPlate(next, { type: 'round', radius: tidy(radius) }, centre, 'dial').design;
  next = addHand(next, pipe.id, 'hour').design;
  next = addHand(next, arborId, 'minute').design;
  return { design: next, id };
}

// ---------------------------------------------------------------- moving

/** The arbors that a selection moves: its own, those of its groups, and the sleeves that ride on them. */
export function arborsOf(design: Design, ids: string[]): Set<string> {
  const chosen = withGroups(design, ids);
  const arbors = new Set<string>();
  for (const id of chosen) {
    if (design.arbors.some((a) => a.id === id)) arbors.add(id);
    const part = design.parts.find((p) => p.id === id);
    if (part) arbors.add(part.arborId);
  }
  return inLine(design, arbors);
}

/** Adds the arbors that share an axis with these. */
export function inLine(design: Design, arbors: Set<string>): Set<string> {
  const all = new Set(arbors);
  for (let grew = true; grew; ) {
    grew = false;
    const join = (id?: string) => {
      if (id && !all.has(id)) {
        all.add(id);
        grew = true;
      }
    };
    for (const a of design.arbors) {
      if (a.on && all.has(a.on)) join(a.id);
      if (a.on && all.has(a.id)) join(a.on);
    }
    for (const p of design.parts) {
      const line = [p.arborId, ...linksOf(p)];
      if (line.some((id) => all.has(id))) for (const id of line) join(id);
    }
  }
  return all;
}

/** A selection together with everything that is grouped with it. */
export function withGroups(design: Design, ids: string[]): Set<string> {
  const chosen = new Set(ids);
  for (const id of ids) {
    const owner = design.parts.find((p) => p.id === id)?.arborId;
    for (const g of design.groups)
      if (g.id === id || g.members.includes(id) || (owner && g.members.includes(owner)))
        for (const m of g.members) chosen.add(m);
  }
  return chosen;
}

export const isLocked = (design: Design, id: string) => design.locked.includes(id);

/** What a drag of this selection takes along. With `follow`, that includes everything the arbors drive. */
export function movedBy(design: Design, ids: string[], follow: boolean) {
  const arbors = arborsOf(design, ids);
  if (follow && arbors.size > 0) {
    const train = new Train(design);
    for (const id of [...arbors]) for (const d of train.downstream(id)) arbors.add(d);
  }
  const all = inLine(design, arbors);
  const chosen = withGroups(design, ids);
  const plates = new Set(design.plates.filter((p) => chosen.has(p.id)).map((p) => p.id));
  for (const id of design.locked) {
    all.delete(id);
    plates.delete(id);
  }
  return { arbors: all, plates };
}

export function moveBy(
  design: Design,
  moved: { arbors: Set<string>; plates: Set<string> },
  dx: number,
  dy: number,
): Design {
  const shift = <T extends Point>(p: T): T => ({ ...p, x: tidy(p.x + dx), y: tidy(p.y + dy) });
  return stretch(design, {
    ...design,
    arbors: design.arbors.map((a) => (moved.arbors.has(a.id) ? shift(a) : a)),
    plates: design.plates.map((p) => (moved.plates.has(p.id) ? shift(p) : p)),
  });
}

/** Lets bridges keep holding the arbors that have moved: the arm goes along, the feet stay. */
function stretch(before: Design, after: Design): Design {
  const now = new Map(staffsOf(after).map((s) => [s.id, s]));
  const moved = staffsOf(before).filter((s) => {
    const next = now.get(s.id);
    return next && apart(s, next) > 1e-6;
  });
  if (moved.length === 0) return after;
  const plates = after.plates.map((p) => {
    const old = before.plates.find((q) => q.id === p.id);
    const { shape } = p;
    if (shape.type !== 'bridge' || !old || apart(old, p) > 1e-9 || after.locked.includes(p.id)) return p;
    const points = shape.points.map((q) => {
      const staff = moved.find((s) => apart(s, { x: p.x + q.x, y: p.y + q.y }) < 1e-3);
      const to = staff && now.get(staff.id);
      return to ? { x: tidy(to.x - p.x), y: tidy(to.y - p.y) } : q;
    });
    return { ...p, shape: { ...shape, points } };
  });
  return { ...after, plates };
}

export interface MoveSpot extends Point {
  mates: string[];
  from?: GearSpot['from'];
  /** Lines to show: in line with another arbor. */
  alignX?: number;
  alignY?: number;
}

/** Where a dragged arbor comes to rest: in mesh with its neighbours, in line with others, or on the grid. */
export function arborSpot(
  design: Design,
  arborId: string,
  moving: Set<string>,
  at: Point,
  grip: Grip,
): MoveSpot {
  const still = design.arbors.filter((a) => !moving.has(a.id) && !a.lying);
  const pulls: { home: Point; distance: number; mate: string; off: number }[] = [];
  for (const own of design.parts.filter(isGear)) {
    if (own.arborId !== arborId) continue;
    for (const mate of design.parts.filter(isGear)) {
      const home = still.find((a) => a.id === mate.arborId);
      if (!home || unlike(own, mate) || own.type === 'worm' || own.type === 'bevel') continue;
      if (Math.abs(own.at - mate.at) >= (own.width + mate.width) / 2) continue;
      const distance = centreDistance(own, mate);
      const off = Math.abs(apart(home, at) - distance);
      if (off < grip.reach) pulls.push({ home, distance, mate: mate.id, off });
    }
  }
  pulls.sort((a, b) => a.off - b.off);
  const [first, second] = pulls;
  if (first) {
    if (second) {
      const both = crossing(first.home, first.distance, second.home, second.distance, at);
      if (both && apart(both, at) < grip.reach * 1.5) return { ...both, mates: [first.mate, second.mate] };
    }
    const angle = settleAngle(Math.atan2(at.y - first.home.y, at.x - first.home.x) / DEG, grip.grid);
    const spot = polar(first.home, first.distance, angle);
    const from = { ...first.home, distance: first.distance, angle: ((angle % 360) + 360) % 360 };
    return { ...spot, mates: [first.mate], from: { ...from, x: first.home.x, y: first.home.y } };
  }
  const line = (axis: 'x' | 'y') =>
    [...still, ...design.plates.filter((p) => p.shape.type !== 'bridge')]
      .map((a) => a[axis])
      .sort((a, b) => Math.abs(a - at[axis]) - Math.abs(b - at[axis]))
      .find((v) => grip.grid > 0 && Math.abs(v - at[axis]) < grip.reach * 0.4);
  const [alignX, alignY] = [line('x'), line('y')];
  return {
    x: tidy(alignX ?? toGrid(at.x, grip.grid)),
    y: tidy(alignY ?? toGrid(at.y, grip.grid)),
    mates: [],
    alignX,
    alignY,
  };
}

// ---------------------------------------------------------------- editing

/**
 * Changes a part. Gears in mesh share their tooth size, and arbors slide to the new meshing distance in the
 * direction they already have, taking what they drive along.
 */
export function updatePart(design: Design, id: string, patch: Partial<Part>): Design {
  const part = design.parts.find((p) => p.id === id);
  if (!part) return design;
  const train = new Train(design);
  const next = { ...part, ...patch } as Part;
  if (part.kind === 'escapement' && next.kind === 'escapement' && patch.at !== undefined)
    next.balanceAt = tidy(part.balanceAt + next.at - part.at);
  const shared = new Map<string, Partial<GearPart>>();
  if (isGear(part)) {
    const change = patch as Partial<GearPart>;
    const common: Partial<GearPart> = {};
    if (change.module !== undefined) common.module = change.module;
    if (change.profile !== undefined) common.profile = change.profile;
    const group = new Set([id]);
    for (let grew = Object.keys(common).length > 0; grew; ) {
      grew = false;
      for (const c of train.contacts)
        if (!c.fault && group.has(c.a.id) !== group.has(c.b.id)) {
          group.add(c.a.id).add(c.b.id);
          grew = true;
        }
    }
    for (const g of group) shared.set(g, common);
    for (const c of train.contacts) {
      if (c.fault || (c.a.id !== id && c.b.id !== id)) continue;
      const mate = c.a.id === id ? c.b : c.a;
      const also: Partial<GearPart> = { ...shared.get(mate.id) };
      if (change.helix !== undefined && mate.type === 'helical' && part.type === 'helical')
        also.helix = -change.helix;
      if (change.teeth !== undefined && mate.type === 'bevel') also.mateTeeth = change.teeth;
      shared.set(mate.id, also);
    }
  }
  const parts = design.parts.map((p) =>
    p.id === id ? next : shared.has(p.id) ? ({ ...p, ...shared.get(p.id) } as Part) : p,
  );
  const wheel = isGear(next) && (patch as Partial<GearPart>);
  const sized = wheel && (wheel.teeth !== undefined || wheel.module !== undefined);
  const changed = { ...design, parts };
  return relayout(train, sized ? fitBarrel(changed, next as GearPart) : changed);
}

/** Puts arbors back into mesh after the size of their gears has changed. */
function relayout(before: Train, after: Design, directions = new Map<string, number>()): Design {
  const gears = new Map(after.parts.filter(isGear).map((g) => [g.id, g]));
  const moved = new Map<string, Point>();
  const lying = new Map<string, number>();
  const heights = new Map<string, number>();
  const placeOf = (id: string): Point => {
    const { x, y } = moved.get(id) ?? arborOf(before.design, id);
    return { x, y };
  };
  for (const node of before.order) {
    const link = node.drivenBy;
    if (!link) continue;
    const from = placeOf(link.from.arbor.id);
    const old = link.from.arbor;
    const { arbor } = node;
    const shifted = { x: arbor.x + from.x - old.x, y: arbor.y + from.y - old.y };
    if (!('contact' in link.via)) {
      moved.set(arbor.id, shifted);
      continue;
    }
    const { contact } = link.via;
    const a = gears.get(link.via.driver.id) ?? link.via.driver;
    const b = gears.get(link.via.driven.id) ?? link.via.driven;
    if (contact.a.type === 'bevel') {
      moved.set(arbor.id, shifted);
      const [up, flat, home] = arbor.lying ? [a, b, arbor] : [b, a, old];
      if (!home.lying) continue;
      lying.set(home.id, tidy(up.at + (up.facing ?? 1) * pitchRadius(flat)));
      const wasUp = contact.a.id === up.id ? contact.a : contact.b;
      const wasFlat = contact.a.id === up.id ? contact.b : contact.a;
      const tip = wasFlat.at + (wasFlat.facing ?? 1) * pitchRadius(wasUp);
      heights.set(flat.id, tidy(tip - (flat.facing ?? 1) * pitchRadius(up)));
      continue;
    }
    const distance = centreDistance(a, b);
    const now = Math.hypot(shifted.x - from.x, shifted.y - from.y);
    if (contact.thread) {
      // The axes pass each other. Only their distance changes, across the worm.
      const worm = old.lying ?? arbor.lying;
      if (!worm) continue;
      const across = { x: -Math.sin(worm.angle * DEG), y: Math.cos(worm.angle * DEG) };
      const d = (shifted.x - from.x) * across.x + (shifted.y - from.y) * across.y;
      const k = (Math.sign(d) || 1) * distance - d;
      moved.set(arbor.id, { x: tidy(shifted.x + across.x * k), y: tidy(shifted.y + across.y * k) });
      continue;
    }
    const wish = directions.get(arbor.id);
    if (wish !== undefined) moved.set(arbor.id, polar(from, distance, wish));
    else if (now > 1e-9)
      moved.set(arbor.id, {
        x: from.x + ((shifted.x - from.x) * distance) / now,
        y: from.y + ((shifted.y - from.y) * distance) / now,
      });
  }
  const placed = after.arbors.map((a) => {
    const z = lying.get(a.id);
    return { ...a, ...moved.get(a.id), ...(a.lying && z !== undefined ? { lying: { ...a.lying, z } } : {}) };
  });
  const byId = new Map(placed.map((a) => [a.id, a]));
  return stretch(before.design, {
    ...after,
    // A sleeve stays on the arbor it rides on, whatever turns it.
    arbors: placed.map((a) => {
      const host = a.on ? byId.get(a.on) : undefined;
      return host ? { ...a, x: host.x, y: host.y } : a;
    }),
    parts: after.parts.map((p) => (heights.has(p.id) ? { ...p, at: heights.get(p.id) as number } : p)),
  });
}

/** Swings an arbor around the one that drives it, in mesh, with everything it drives. */
export function setDirection(design: Design, arborId: string, degrees: number): Design {
  return relayout(new Train(design), design, new Map([[arborId, degrees]]));
}

/** Slides an arbor that nearly meshes to the right distance. */
export function closeGap(design: Design, a: GearPart, b: GearPart): Design {
  const [still, mover] = [arborOf(design, a.arborId), arborOf(design, b.arborId)];
  const distance = centreDistance(a, b);
  const now = apart(still, mover) || 1;
  const k = distance / now - 1;
  const moved = movedBy(design, [mover.id], true);
  moved.arbors.delete(still.id);
  return moveBy(design, moved, (mover.x - still.x) * k, (mover.y - still.y) * k);
}

export function updateArbor(design: Design, id: string, patch: Partial<Arbor>): Design {
  const before = arborOf(design, id);
  const next = { ...design, arbors: design.arbors.map((a) => (a.id === id ? { ...a, ...patch } : a)) };
  if (patch.x === undefined && patch.y === undefined) return next;
  const others = inLine(design, new Set([id]));
  others.delete(id);
  return moveBy(
    next,
    { arbors: others, plates: new Set() },
    (patch.x ?? before.x) - before.x,
    (patch.y ?? before.y) - before.y,
  );
}

export const updatePlate = (design: Design, id: string, patch: Partial<Plate>): Design => ({
  ...design,
  plates: design.plates.map((p) => (p.id === id ? { ...p, ...patch } : p)),
});

export function rename(design: Design, id: string, name: string): Design {
  const change = <T extends { id: string; name: string }>(list: T[]) =>
    list.map((p) => (p.id === id ? { ...p, name } : p));
  return {
    ...design,
    plates: change(design.plates),
    arbors: change(design.arbors),
    parts: change(design.parts),
    groups: change(design.groups),
  };
}

export function remove(design: Design, ids: string[]): Design {
  const gone = new Set(ids);
  for (const g of design.groups) if (gone.has(g.id)) for (const m of g.members) gone.add(m);
  for (const a of design.arbors) if (a.on && gone.has(a.on)) gone.add(a.id);
  const arbors = design.arbors.filter((a) => !gone.has(a.id));
  const kept = new Set(arbors.map((a) => a.id));
  const parts = design.parts.filter(
    (p) => !gone.has(p.id) && kept.has(p.arborId) && linksOf(p).every((id) => kept.has(id)),
  );
  const left = new Set([...parts, ...arbors, ...design.plates].map((p) => p.id));
  const plates = design.plates.filter((p) => !gone.has(p.id));
  return {
    ...design,
    ...{ arbors, parts, plates },
    groups: design.groups
      .map((g) => ({ ...g, members: g.members.filter((m) => !gone.has(m) && left.has(m)) }))
      .filter((g) => !gone.has(g.id) && g.members.length > 1),
    hidden: design.hidden.filter((id) => !gone.has(id)),
    locked: design.locked.filter((id) => !gone.has(id)),
  };
}

// ---------------------------------------------------------------- arranging

type Arrange = 'column' | 'row' | 'spaceX' | 'spaceY' | 'mirrorX' | 'mirrorY' | 'left' | 'right';

/** Lines up, spaces out, mirrors or turns the chosen arbors and plates. */
export function arrange(design: Design, ids: string[], how: Arrange): Design {
  const { arbors, plates } = movedBy(design, ids, false);
  const items: (Point & { id: string })[] = [
    ...design.arbors.filter((a) => arbors.has(a.id)),
    ...design.plates.filter((p) => plates.has(p.id)),
  ];
  const [lead] = items;
  if (!lead) return design;
  const middle = {
    x: (Math.min(...items.map((i) => i.x)) + Math.max(...items.map((i) => i.x))) / 2,
    y: (Math.min(...items.map((i) => i.y)) + Math.max(...items.map((i) => i.y))) / 2,
  };
  const spots = new Map<string, Point>();
  const spread = (axis: 'x' | 'y') => {
    const places = [...new Set(items.map((i) => i[axis]))].sort((a, b) => a - b);
    const [low, high] = [places[0] ?? 0, places.at(-1) ?? 0];
    for (const i of items) {
      const v = low + ((high - low) * places.indexOf(i[axis])) / Math.max(1, places.length - 1);
      spots.set(i.id, { x: i.x, y: i.y, [axis]: v });
    }
  };
  const turn = how === 'left' ? 15 : how === 'right' ? -15 : 0;
  if (how === 'spaceX') spread('x');
  else if (how === 'spaceY') spread('y');
  else
    for (const i of items) {
      const p = { x: i.x, y: i.y };
      if (how === 'column') p.x = lead.x;
      else if (how === 'row') p.y = lead.y;
      else if (how === 'mirrorX') p.x = 2 * middle.x - i.x;
      else if (how === 'mirrorY') p.y = 2 * middle.y - i.y;
      else {
        const [c, s] = [Math.cos(turn * DEG), Math.sin(turn * DEG)];
        const [dx, dy] = [i.x - middle.x, i.y - middle.y];
        p.x = middle.x + dx * c - dy * s;
        p.y = middle.y + dx * s + dy * c;
      }
      spots.set(i.id, p);
    }
  const bend = (degrees: number) => {
    if (how === 'mirrorX') return (((180 - degrees) % 360) + 360) % 360;
    if (how === 'mirrorY') return ((-degrees % 360) + 360) % 360;
    return (((degrees + turn) % 360) + 360) % 360;
  };
  const put = <T extends Point & { id: string }>(i: T): T => {
    const p = spots.get(i.id);
    return p ? { ...i, x: tidy(p.x), y: tidy(p.y) } : i;
  };
  const turned = turn !== 0 || how === 'mirrorX' || how === 'mirrorY';
  return {
    ...design,
    arbors: design.arbors.map((a) => {
      const next = put(a);
      if (!turned || !next.lying || !spots.has(a.id)) return next;
      return { ...next, lying: { ...next.lying, angle: bend(next.lying.angle) } };
    }),
    plates: design.plates.map((p) => {
      const next = put(p);
      if (!turned || !spots.has(p.id) || p.shape.type !== 'bridge') return next;
      const points = p.shape.points.map((q) => {
        const r = Math.hypot(q.x, q.y);
        const to = polar({ x: 0, y: 0 }, r, bend(Math.atan2(q.y, q.x) / DEG));
        return { x: tidy(to.x), y: tidy(to.y) };
      });
      return { ...next, shape: { ...p.shape, points } };
    }),
    parts: design.parts.map((p) =>
      turned && p.kind === 'escapement' && spots.has(p.arborId) && p.type === 'lever'
        ? { ...p, direction: bend(p.direction), balanceDirection: bend(p.balanceDirection) }
        : p,
    ),
  };
}

export function group(design: Design, ids: string[]): Made | null {
  const members = [
    ...arborsOf(design, ids),
    ...design.plates.filter((p) => withGroups(design, ids).has(p.id)).map((p) => p.id),
  ];
  if (members.length < 2) return null;
  const id = nextId(design, 'u');
  const rest = design.groups
    .map((g) => ({ ...g, members: g.members.filter((m) => !members.includes(m)) }))
    .filter((g) => g.members.length > 1);
  return {
    design: { ...design, groups: [...rest, { id, name: nextName(design, 'Group'), members }] },
    id,
  };
}

export const ungroup = (design: Design, id: string): Design => ({
  ...design,
  groups: design.groups.filter((g) => g.id !== id),
});

/** A second copy of the chosen arbors with their gears, a little to the side. */
export function duplicate(design: Design, ids: string[]): Made | null {
  const { arbors, plates } = movedBy({ ...design, locked: [] }, ids, false);
  const kit = KITS[design.kind];
  let next = design;
  const renamed = new Map<string, string>();
  const shift = { x: kit.grid * 4, y: -kit.grid * 4 };
  for (const p of design.plates) {
    if (!plates.has(p.id)) continue;
    const id = nextId(next, 'p');
    renamed.set(p.id, id);
    const copy = { ...p, id, name: nextName(next, p.role === 'bridge' ? 'Bridge' : 'Plate') };
    next = { ...next, plates: [...next.plates, { ...copy, x: p.x + shift.x, y: p.y + shift.y }] };
  }
  for (const a of design.arbors) {
    if (!arbors.has(a.id)) continue;
    const made = addArbor(
      next,
      { x: a.x + shift.x, y: a.y + shift.y },
      {
        ...{ diameter: a.diameter, hold: a.hold, lying: a.lying, from: a.from, to: a.to },
        ...(a.on ? { on: renamed.get(a.on) ?? a.on } : {}),
      },
    );
    next = made.design;
    renamed.set(a.id, made.id);
  }
  for (const p of design.parts) {
    const arborId = renamed.get(p.arborId);
    if (!arborId || specOf(p).single) continue;
    const id = nextId(next, p.kind === 'gear' ? 'g' : 'x');
    const name = p.kind === 'gear' ? gearName(next, p) : nextName(next, specOf(p).label);
    const copy = relinked({ ...p, id, name, arborId }, renamed);
    next = { ...next, parts: [...next.parts, copy] };
  }
  const first = [...renamed.values()][0];
  return first ? { design: next, id: first } : null;
}

/** Moves the whole design so that its middle is at zero. */
export function centred(design: Design): Design {
  const plate = mainPlate(design);
  const box = boundsOf(design);
  if (!box) return design;
  const at = plate ?? { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  const all = {
    arbors: new Set(design.arbors.map((a) => a.id)),
    plates: new Set(design.plates.map((p) => p.id)),
  };
  return moveBy(design, all, -at.x, -at.y);
}

/** Tooth count for this gear that comes closest to a ratio with its mate. */
export const teethFor = (mate: number, ratio: number) => Math.min(400, Math.max(6, Math.round(mate * ratio)));

export { emptyDesign, reach, tolerance };

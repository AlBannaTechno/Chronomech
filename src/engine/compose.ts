import { withoutBase } from './base';
import { withoutCase } from './case';
import { type Contact, centreDistance, contactsOf, threadSlant, tolerance, unlike } from './contact';
import {
  type Arbor,
  arborOf,
  BASE,
  CASE,
  coneAngle,
  type Design,
  type EscapementPart,
  emptyDesign,
  type GearPart,
  type GearType,
  type HandPart,
  halfHeight,
  isGear,
  isMachine,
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
  sameSpot,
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
  lyingSpan,
  mainPlate,
  overlap,
  solidPlates,
  staffsOf,
  top,
} from './frame';
import { PINION, pitchRadius, rootRadius, STANDARD_PRESSURE_ANGLE } from './gear';
import { armOf, dialFeet, isOpen, openingOf, postRadius, postsOf, SCALE } from './openframe';
import { plateDistance, plateReach } from './outline';
import { inLineWithIt, linksOf, PARTS, relinked, specOf } from './parts';
import { bulk, sizeOf, tidy } from './parts/size';
import { cageOf, escapementPoints, storesOf, tooFar, usualSwing } from './regulator';
import { cutsPlate, lyingDistance, type Solid, solidOf, solidsOf, solidsTouch } from './solids';
import { add, along, axisOf, closest, cross, dot, length, sub, unit, type Vec3 } from './space';
import { type Link, type Node, Train } from './train';

export { lyingSpan } from './frame';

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
  const others: { low: number; high: number }[] = discsOf(design).filter(
    (d) => cover(disc(0), d, gap / 2) || d.staffId === staffId,
  );
  if (design.arbors.some((a) => a.lying))
    for (const s of solidsOf(design)) {
      if (!s.lying || s.arborId === staffId || lyingDistance(s, spot.x, spot.y) > radius + gap / 2) continue;
      const r = Math.max(...s.wide);
      others.push({ low: s.axis.o[2] - r, high: s.axis.o[2] + r });
    }
  const plates = solidPlates(design).filter((p) => plateDistance(p, spot) < radius);
  const staffs = staffsOf(design).filter(
    (s) => !s.empty && s.id !== staffId && !sameSpot(s, spot) && apart(s, spot) < radius + s.diameter / 2,
  );
  const { pinion, wheel, profile } = KITS[design.kind];
  // A thin wheel is met by a longer pinion, which needs room above the plate as well.
  const under = profile === 'watch' && width <= wheel * 1.5 ? Math.max(0, (pinion - width) / 2) : 0;
  const start = least + gap + under;
  const steps = [
    start,
    ...others.map((d) => d.high + gap),
    ...plates.map((p) => top(p) + gap),
    ...staffs.map((s) => s.to + gap),
  ]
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

/** Motors, loads and what winds a watch stand on top of everything else, outside the plates. */
const outsiders = (design: Design) =>
  design.parts.filter(
    (p) => specOf(p).outside === true && p.at > floorOf(design) && !arborOf(design, p.arborId).lying,
  );

/** The hands, and the wheels that turn the hour hand from the arbor of the minute hand. */
export function motionWorkOf(design: Design): { parts: Set<string>; arbors: Set<string> } {
  const hands = design.parts.filter((p) => p.kind === 'hand');
  const parts = new Set(hands.filter((h) => h.kind === 'hand' && h.shows !== 'second').map((h) => h.id));
  const arbors = new Set<string>();
  const hour = hands.find((h) => h.kind === 'hand' && h.shows === 'hour');
  const minute = hands.find((h) => h.kind === 'hand' && h.shows === 'minute');
  const start = hour && arborOf(design, hour.arborId);
  const host = minute?.arborId ?? start?.on;
  if (!start || start.id === host || start.hold !== 'sleeve') return { parts, arbors };
  const contacts = contactsOf(design);
  arbors.add(start.id);
  // A set takes in what is added while it is walked through.
  for (const id of arbors)
    for (const c of contacts) {
      if (c.a.arborId !== id && c.b.arborId !== id) continue;
      parts.add(c.a.id).add(c.b.id);
      const next = c.a.arborId === id ? c.b.arborId : c.a.arborId;
      if (next !== host) arbors.add(next);
    }
  return { parts, arbors };
}

/** What lies in front of the front plate: the dial, the hands and their wheels, when they are read from above. */
function frontOfPlate(design: Design): Set<string> {
  if (!design.parts.some((p) => 'faces' in p && p.faces === 'up')) return new Set();
  const { parts } = motionWorkOf(design);
  for (const p of design.parts) if ('faces' in p) parts.add(p.id);
  return parts;
}

/** The design without anything that belongs outside of its plates. */
function insideOf(design: Design): Design {
  const out = new Set([...outsiders(design).map((p) => p.id), ...frontOfPlate(design)]);
  return { ...design, parts: design.parts.filter((p) => !out.has(p.id)) };
}

/** Lifts everything from some height on with what meshes with it, apart from the parts that have to stay. */
export function raise(design: Design, from: number, by: number, stay = new Set<string>()): Design {
  const high = design.parts.filter(
    (p) => !stay.has(p.id) && !arborOf(design, p.arborId).lying && p.at - halfHeight(p) >= from - 1e-6,
  );
  const lifted = meshing(
    design,
    high.map((p) => p.id),
  );
  const lies = new Set(design.parts.filter((p) => stay.has(p.id)).map((p) => p.arborId));
  const up = (z: number) => (z >= from - 1e-6 ? tidy(z + by) : z);
  return {
    ...design,
    plates: design.plates.map((p) => ({ ...p, z: up(p.z) })),
    arbors: design.arbors.map((a) => ({
      ...a,
      ...(a.lying && a.lying.z >= from && !lies.has(a.id)
        ? { lying: { ...a.lying, z: tidy(a.lying.z + by) } }
        : {}),
      ...(!a.lying && a.from !== undefined ? { from: up(a.from) } : {}),
      ...(!a.lying && a.to !== undefined ? { to: up(a.to) } : {}),
    })),
    parts: design.parts.map((p) => {
      if (stay.has(p.id) || arborOf(design, p.arborId).lying) return p;
      const next = { ...p, at: lifted.has(p.id) ? tidy(p.at + by) : p.at };
      // A cage goes up as a whole.
      const rises =
        next.kind === 'escapement' && (next.fixedTeeth ? lifted.has(p.id) : next.balanceAt >= from);
      if (next.kind === 'escapement' && rises) next.balanceAt = tidy(next.balanceAt + by);
      return next;
    }),
  };
}

/** Height for something new between the plates. What is above gives way, see `makeRoom`. */
export function insideHeight(
  design: Design,
  spot: Point,
  radius: number,
  width: number,
  staffId?: string,
  least?: number,
): number {
  const inside = insideOf(design);
  const floor = floorOf(design);
  const open = { ...inside, plates: inside.plates.filter((p) => p.role === 'dial' || p.z < floor) };
  return freeHeight(open, spot, radius, width, staffId, least);
}

/** Parts together with every gear they mesh with, which are all at one level. */
function meshing(design: Design, ids: string[]): Set<string> {
  const all = new Set(ids);
  const meshes = contactsOf(design).filter((c) => !c.fault);
  for (const id of all)
    for (const c of meshes) if (c.a.id === id || c.b.id === id) all.add(c.a.id).add(c.b.id);
  return all;
}

/** Plates above some bodies that they would cut into. `before` tells what was below them until now. */
function coversIn(design: Design, ids: string[], before?: Design): { plate: Plate; need: number }[] {
  const { gap } = KITS[design.kind];
  const floor = floorOf(design);
  const own = solidsOf(design).filter((s) => ids.includes(s.id) && !s.shaft);
  /** Whether it stood below the plate until now. Unknown when it is new. */
  const wasBelow = (id: string, plate: Plate): boolean | undefined => {
    const was = before && solidsOf(before).find((s) => s.id === id);
    const old = before?.plates.find((p) => p.id === plate.id);
    return was && !was.lying && old ? was.low + was.high < old.z + top(old) : undefined;
  };
  const below = (id: string, plate: Plate, low: number, high: number) => {
    const was = wasBelow(id, plate);
    if (was === undefined) return low <= plate.z + 1e-6 || low + high < plate.z + top(plate);
    return was;
  };
  return solidPlates(design).flatMap((plate) => {
    if (plate.z < floor) return [];
    const need = Math.max(
      ...own.map((s) => {
        const r = Math.max(...s.wide);
        const [low, high] = s.lying ? [s.axis.o[2] - r, s.axis.o[2] + r] : [s.low, s.high];
        const hit = s.lying
          ? cutsPlate(s, plate, -gap / 2)
          : plateDistance(plate, { x: s.axis.o[0], y: s.axis.o[1] }) < r &&
            high + gap * 0.9 > plate.z &&
            // However far it is moved up in one go, it takes the plate along and does not pass through.
            (low < top(plate) || wasBelow(s.id, plate));
        // Only what starts out below a plate can push it up.
        return hit && below(s.id, plate, low, high) ? high + gap - plate.z : 0;
      }),
      0,
    );
    return need > 1e-6 ? [{ plate, need }] : [];
  });
}

/** After something new is in: covers rise off it, and motors, loads, hands and the balance get out of its way. */
export function makeRoom(design: Design, ids: string[], before?: Design): Design {
  let next = design;
  for (let i = 0; i < 20; i++) {
    const [first] = coversIn(next, ids, before).sort((a, b) => a.plate.z - b.plate.z);
    if (!first) break;
    next = raise(next, first.plate.z, first.need, meshing(next, ids));
  }
  const front = frontOfPlate(next);
  if (front.size > 0 && !ids.some((id) => front.has(id))) {
    const { gap } = KITS[next.kind];
    const discs = discsOf(next);
    const faces = discs.filter((d) => front.has(d.partId) && d.low > floorOf(next));
    const low = Math.min(...faces.map((d) => d.low));
    const high = Math.max(
      ...discs
        .filter((d) => ids.includes(d.partId))
        .filter((d) => faces.some((f) => cover(d, f, gap / 2) && overlap(d, f) > -gap * 0.9))
        .map((d) => d.high + gap),
    );
    if (high > low + 1e-6) next = raise(next, low, high - low);
  }
  return settleOutside(settleBalance(next, ids));
}

/** Puts motors and loads that are in the way of something back on top. */
export function settleOutside(design: Design): Design {
  let next = design;
  // A rotor swings over everything, so it comes last and is in nobody's way.
  const late = (p: Part) => Number(p.kind === 'rotor');
  for (const p of [...design.parts].sort((a, b) => late(a) - late(b))) {
    const arbor = arborOf(next, p.arborId);
    if (!specOf(p).outside || arbor.lying) continue;
    const { settle } = specOf(p);
    if (settle) {
      const moved = settle(p, next);
      if (moved !== p) next = { ...next, parts: next.parts.map((q) => (q.id === p.id ? moved : q)) };
      continue;
    }
    const at = heightOutside(p, next);
    if (at !== p.at) next = { ...next, parts: next.parts.map((q) => (q.id === p.id ? { ...q, at } : q)) };
  }
  return next;
}

/** Lets what hangs outside the frame go along with it, such as the wheels of a locomotive. */
function followFrame(design: Design): Design {
  if (!design.parts.some((p) => specOf(p).follows?.(p))) return design;
  const parts = design.parts.map((p) => {
    const { follows, settle } = specOf(p);
    return follows?.(p) && settle && !arborOf(design, p.arborId).lying ? settle(p, design) : p;
  });
  return parts.every((p, i) => p === design.parts[i]) ? design : { ...design, parts };
}

/** Height for a part that stands outside the plates: the one it has, unless something is in its way there. */
export function heightOutside(p: Part, next: Design): number {
  const arbor = arborOf(next, p.arborId);
  const disc = discOf(p, arbor);
  const blocked =
    solidPlates(next).some(
      (q) =>
        plateDistance(q, arbor) < disc.radius &&
        disc.low < top(q) &&
        // Between the plates is no place for it, but behind the lowest one is.
        ((q.z > floorOf(next) - 1e-6 && p.at > floorOf(next)) || disc.high > q.z),
    ) ||
    discsOf(next).some(
      (d) =>
        d.partId !== p.id &&
        (p.kind === 'rotor' || next.parts.find((q) => q.id === d.partId)?.kind !== 'rotor') &&
        overlap(d, disc) > 0 &&
        (d.staffId === p.arborId || cover(d, disc)),
    );
  if (!blocked) return p.at;
  return outside(
    without(next, (q) => q.id === p.id || q.kind === 'rotor'),
    arbor,
    reach(p),
    halfHeight(p),
  );
}

// ---------------------------------------------------------------- frame

export function addPlate(
  design: Design,
  shape: Plate['shape'],
  at: Point,
  role: Plate['role'] = 'plate',
  open = false,
): Made {
  const kit = KITS[design.kind];
  const id = nextId(design, 'p');
  const first = !design.plates.some((p) => p.role === 'plate');
  const plate: Plate = {
    ...{ id, role, shape, x: tidy(at.x), y: tidy(at.y), z: 0, thickness: kit.plate.thickness },
    name: role === 'dial' ? 'Dial' : first ? 'Main plate' : nextName(design, 'Plate'),
    material: design.kind === 'large' ? 'oak' : isMachine(design) ? 'steel' : 'brass',
  };
  if (open) {
    // Bars are slimmer than a plate, and most of all those over the wheels.
    const thick = tidy(plate.thickness * (first ? 0.8 : 0.5));
    Object.assign(plate, { open, thickness: thick, name: first ? 'Main frame' : nextName(design, 'Frame') });
  }
  const put = (base: Design): Made => ({ design: { ...base, plates: [...base.plates, plate] }, id });
  if (role === 'dial') {
    plate.thickness = design.kind === 'watch' ? 0.4 : bulk(design);
    const { side, start } = frontOf(design);
    plate.z = tidy(side === 'down' ? start - plate.thickness : start);
    return put(design);
  }
  // What was already there stood on the table. Now it stands on the plate, unless it did so on one before.
  if (first) {
    const lows = [
      ...discsOf(design)
        .filter((d) => d.high > 0)
        .map((d) => d.low),
      ...solidsOf(design).flatMap((s) => (s.lying ? [s.axis.o[2] - Math.max(...s.wide)] : [])),
    ];
    const free = Math.min(...lows) >= plate.thickness - 1e-6;
    const made = put(free ? design : lift(design, plate.thickness));
    // The hands of a watch go to the other side of its plate, once there is one.
    const minute = design.parts.find((p) => p.kind === 'hand' && p.shows === 'minute' && p.faces === 'up');
    if (design.kind === 'watch' && minute && design.face !== 'over')
      return { ...made, design: addMotionWork(made.design, minute.arborId).design };
    return { ...made, design: settleOutside(made.design) };
  }
  const inside = insideOf(design);
  plate.z = tidy(overAll(inside, plate));
  const made = put(liftFront(design, plate));
  return { ...made, design: settleOutside(made.design) };
}

/** Height for a plate over everything that lies under it, or level with the main plate when nothing does. */
function overAll(design: Design, plate: Plate): number {
  const { gap } = KITS[design.kind];
  const staffs = staffsOf(design).filter((s) => plateDistance(plate, s) < 0);
  const used = staffs.some((s) => !s.empty) ? staffs.filter((s) => !s.empty) : staffs;
  const under = [
    ...used.map((s) => s.high),
    ...solidsOf(design).flatMap((s) => {
      const r = Math.max(...s.wide);
      const [x, y, z] = s.axis.o;
      if (!s.lying) return !s.shaft && plateDistance(plate, { x, y }) < r ? [s.high] : [];
      return cutsPlate(s, { ...plate, z, thickness: 0 }) ? [z + r] : [];
    }),
  ];
  const others = design.plates.filter((p) => p.role !== 'dial' && platesMeet(plate, p));
  if (under.length === 0 && others.length === 0) return 0;
  let z = Math.max(floorOf(design), ...under) + gap;
  for (const p of others.sort((a, b) => a.z - b.z))
    if (overlap({ low: z - gap * 0.9, high: z + plate.thickness }, { low: p.z, high: top(p) }) > 0)
      z = top(p) + gap;
  return z;
}

/** Hands and dial that are read from above stay in front of a new plate. */
function liftFront(design: Design, plate: Plate): Design {
  const front = frontOfPlate(design);
  if (front.size === 0) return design;
  const lows = discsOf(design).filter((d) => front.has(d.partId) && d.low > floorOf(design));
  const low = Math.min(
    ...lows.map((d) => d.low),
    ...design.plates.flatMap((p) => (p.role === 'dial' ? [p.z] : [])),
  );
  const by = top(plate) + KITS[design.kind].gap - low;
  return by > 0 ? raise(design, low, by) : design;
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
export function frontOf(design: Design): { side: 'up' | 'down'; start: number } {
  const { gap } = KITS[design.kind];
  const plate = mainPlate(design);
  const discs = discsOf(design);
  if (design.kind === 'watch' && plate && design.face !== 'over') {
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
  const foreign = staffsOf(design).filter((s) => s.high > z && points.every((p) => !sameSpot(p, s)));
  // The cage of a tourbillon is there to be seen, so nothing covers more than its edge if that can be helped.
  const cages = design.parts.flatMap((p) => {
    const cage = p.kind === 'escapement' ? cageOf(p) : null;
    return cage ? [{ ...arborOf(design, p.arborId), radius: cage.radius * 0.8 }] : [];
  });
  const clear = (list: Point[], open: boolean) => {
    const trial = { x: 0, y: 0, shape: { type: 'bridge', points: list, radius: kit.bridge.radius } } as Plate;
    return (
      foreign.every((s) => plateDistance(trial, s) > s.diameter) &&
      (!open || cages.every((c) => plateDistance(trial, c) > c.radius))
    );
  };
  for (const open of cages.length > 0 ? [true, false] : [false])
    for (const s of spots) {
      if (feet.length === 2 || (!open && cages.length > 0 && feet.length > 0)) break;
      if (
        feet.every((f) => apart(f, s.p) > kit.bridge.radius * 3.2) &&
        clear([...points, ...feet, s.p], open)
      )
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
  const inside = insideOf(design);
  const held = staffsOf(inside).filter((s) => staffIds.includes(s.id));
  if (held.length === 0) return null;
  const spots = held.map(({ x, y }) => ({ x, y }));
  const start = Math.max(...held.map((s) => s.high)) + kit.gap;
  const stand = feet && feet.length > 0 ? feet : feetFor(inside, spots, start);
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
    ...{ z: tidy(z), thickness: kit.bridge.thickness, material: design.kind === 'large' ? 'oak' : 'nickel' },
  });
  const made = { ...make(start), z: tidy(bridgeHeight(inside, make(start), start)) };
  const next = liftFront(design, made);
  return { design: settleOutside({ ...next, plates: [...next.plates, made] }), id };
}

/** Up until a bridge clears the wheels that pass under it. */
function bridgeHeight(design: Design, plate: Plate, start: number): number {
  const { gap } = KITS[design.kind];
  const discs = discsOf(design);
  const plates = design.plates.filter((p) => p.id !== plate.id);
  const blocks = (z: number) => {
    const own = { low: z - gap * 0.9, high: z + plate.thickness + gap * 0.9 };
    return (
      discs.some((d) => overlap(own, d) > 0 && plateDistance(plate, d) < d.radius) ||
      plates.some((p) => overlap(own, { low: p.z, high: top(p) }) > 0 && platesMeet(plate, p))
    );
  };
  const steps = [start, ...discs.map((d) => d.high + gap), ...plates.map((p) => top(p) + gap)]
    .filter((z) => z >= start - 1e-9)
    .sort((a, b) => a - b);
  return steps.find((z) => !blocks(z)) ?? start;
}

/** What each point of a bridge is for: the arbors it holds, and the feet it stands on. */
export function bridgePoints(design: Design, plate: Plate) {
  if (plate.shape.type !== 'bridge') return [];
  const staffs = staffsOf(design).filter((s) => s.hold !== 'sleeve');
  return plate.shape.points.map((q, index) => {
    const at = { x: plate.x + q.x, y: plate.y + q.y };
    return { index, ...at, staff: staffs.find((s) => sameSpot(s, at)) };
  });
}

/** Gives a bridge other points, and lifts it when it has to clear more than before. */
function reshape(design: Design, plate: Plate, spots: Point[]): Design {
  if (plate.shape.type !== 'bridge' || spots.length === 0) return design;
  const points = spots.map((p) => ({ x: tidy(p.x - plate.x), y: tidy(p.y - plate.y) }));
  const next: Plate = { ...plate, shape: { ...plate.shape, points } };
  const inside = insideOf(design);
  const held = staffsOf(inside).filter((s) => spots.some((p) => sameSpot(p, s)));
  const start = Math.max(plate.z, ...held.map((s) => s.high + KITS[design.kind].gap));
  next.z = tidy(bridgeHeight(inside, next, start));
  return { ...design, plates: design.plates.map((p) => (p.id === plate.id ? next : p)) };
}

/** Lets a bridge hold one more arbor, or one less. */
export function toggleHeld(design: Design, plateId: string, staffId: string): Design {
  const plate = design.plates.find((p) => p.id === plateId);
  const staff = staffsOf(design).find((s) => s.id === staffId);
  if (!plate || !staff) return design;
  const now = bridgePoints(design, plate);
  const rest = now.filter((p) => !sameSpot(p, staff));
  return reshape(design, plate, rest.length < now.length ? rest : [staff, ...now]);
}

export function moveFoot(design: Design, plateId: string, index: number, at: Point): Design {
  const plate = design.plates.find((p) => p.id === plateId);
  if (!plate) return design;
  return reshape(
    design,
    plate,
    bridgePoints(design, plate).map((p) => (p.index === index ? at : p)),
  );
}

export function removeFoot(design: Design, plateId: string, index: number): Design {
  const plate = design.plates.find((p) => p.id === plateId);
  if (!plate) return design;
  return reshape(
    design,
    plate,
    bridgePoints(design, plate).filter((p) => p.index !== index),
  );
}

/** A bridge for a single arbor needs one foot when it is a slim arm, and a second one when it is solid. */
export function slimmed(design: Design, plateId: string, slim: boolean): Design {
  const plate = design.plates.find((p) => p.id === plateId);
  const points = plate ? bridgePoints(design, plate) : [];
  const [held, feet] = [points.filter((p) => p.staff), points.filter((p) => !p.staff)];
  const [arbor] = held;
  if (!plate || !arbor || held.length > 1) return design;
  const swap = (next: Plate) => ({
    ...design,
    plates: design.plates.map((p) => (p === plate ? next : p)),
  });
  const { shape } = plate;
  if (shape.type !== 'bridge') return design;
  const [near, ...others] = feet.sort((a, b) => apart(a, arbor) - apart(b, arbor));
  if (slim)
    return near && others.length > 0
      ? swap({
          ...plate,
          shape: { ...shape, points: shape.points.filter((_, i) => i === arbor.index || i === near.index) },
          solid: shape.points,
        })
      : design;
  const { solid, ...rest } = plate;
  // Somebody may have moved it since. Then a new foot is found for it.
  if (solid && shape.points.every((p) => solid.some((q) => apart(p, q) < 1e-6)))
    return swap({ ...rest, shape: { ...shape, points: solid } });
  const plain = solid ? swap(rest) : design;
  return feet.length === 1 ? addFoot(plain, plateId) : plain;
}

/** One more foot, where there is room at the edge of the main plate. */
export function addFoot(design: Design, plateId: string): Design {
  const plate = design.plates.find((p) => p.id === plateId);
  if (!plate) return design;
  const now = bridgePoints(design, plate);
  const size = KITS[design.kind].bridge.radius;
  const free = feetFor(design, now, plate.z).find((f) => now.every((p) => apart(p, f) > size * 2));
  const spot = free ?? { x: tidy(plate.x + size * 4), y: plate.y };
  return reshape(design, plate, [...now, spot]);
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
export interface Pillar extends Point {
  plateId: string;
  /** The plate it stands on. */
  on: string;
  from: number;
  to: number;
  /** Radius. */
  r: number;
}

export function pillarsOf(design: Design): Pillar[] {
  const staffs = staffsOf(design);
  const base = mainPlate(design);
  const under = design.plates.flatMap((p): Pillar[] => {
    if (!base || p.id === base.id || p.role === 'dial' || p.z < top(base)) return [];
    const spots: Point[] =
      p.shape.type === 'bridge'
        ? p.shape.points.map((q) => ({ x: q.x + p.x, y: q.y + p.y }))
        : isOpen(p)
          ? postsOf(design, p)
          : cornersOf(p);
    const r = postRadius(design, p);
    return spots
      .filter((q) => staffs.every((s) => apart(s, q) > s.diameter) && plateDistance(base, q) < 0)
      .map((q) => ({ ...q, plateId: p.id, on: base.id, from: top(base), to: p.z, r }));
  });
  return [...under, ...dialFeet(design)];
}

/** Where the pillars of a solid plate stand. */
export function cornersOf({ shape, x, y }: Plate): Point[] {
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

/**
 * Arbors under a point, the nearest first. An upright one goes before a lying one that passes over it, unless
 * the point is plainly on the lying one.
 */
export function arborsAt(design: Design, at: Point, within: number): Arbor[] {
  const near = design.arbors
    .map((arbor) => ({ arbor, distance: arborDistance(design, arbor, at) }))
    .filter((n) => n.distance < Math.max(within, n.arbor.diameter / 2));
  const upright = Math.min(...near.filter((n) => !n.arbor.lying).map((n) => n.distance));
  const rank = (n: (typeof near)[number]) =>
    n.arbor.lying && !(upright > within * 0.6 && n.distance < upright / 2)
      ? n.distance + within * 9
      : n.distance;
  return near.sort((a, b) => rank(a) - rank(b)).map((n) => n.arbor);
}

export const arborAt = (design: Design, at: Point, within: number): Arbor | null =>
  arborsAt(design, at, within)[0] ?? null;

/** Turns an upright arbor on its side, with everything on it, or stands it up again. */
export function layArbor(design: Design, id: string, lie: boolean): Design {
  const arbor = arborOf(design, id);
  if ((arbor.lying !== undefined) === lie) return design;
  const parts = partsOn(design, id);
  const middle = parts.length === 0 ? 0 : parts.reduce((sum, p) => sum + p.at / parts.length, 0);
  const { lying, from: _from, to: _to, inLine: _inLine, ...rest } = arbor;
  const radius = Math.max(arbor.diameter / 2, ...parts.map(reach));
  const least = floorOf(design) + KITS[design.kind].gap;
  const z = lying ? lying.z : tidy(Math.max(middle, least + radius));
  const low = Math.min(...parts.map((p) => p.at - middle - halfHeight(p)));
  const stand = parts.length === 0 ? 0 : tidy(Math.max(z, least - low) - middle);
  const next: Arbor = lie ? { ...rest, hold: 'pivots', lying: { angle: 0, z } } : rest;
  return fitted({
    ...design,
    arbors: design.arbors.map((a) => (a.id === id ? next : a)),
    parts: design.parts.map((p) =>
      p.arborId === id ? { ...p, at: tidy(lie ? p.at - middle : p.at + stand) } : p,
    ),
  });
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
    width:
      type === 'worm'
        ? tidy(kit.module * 14)
        : type === 'bevel'
          ? Number((kit.wheel * 1.4).toPrecision(1))
          : kit.wheel,
    material: defaultMaterial(design, type, teeth),
  };
};

export const defaultMaterial = (design: Design, type: GearType, teeth: number): MaterialId => {
  if (type === 'worm' || teeth <= PINION + 6) return 'steel';
  if (design.kind === 'large') return 'iron';
  return isMachine(design) ? 'bronze' : 'brass';
};
/** A pinion is made longer than the wheel it meets. */
export const defaultWidth = (design: Design, type: GearType, teeth: number, module: number) => {
  const kit = KITS[design.kind];
  if (type === 'worm') return tidy(module * 14);
  return teeth <= PINION ? kit.pinion : kit.wheel;
};

export function shapeGear(design: Design, s: GearSettings): Omit<GearPart, 'id' | 'name' | 'arborId' | 'at'> {
  const kit = KITS[design.kind];
  // Millwrights and clockmakers gave small pinions rounder teeth, which work with fewer of them.
  const few = design.kind === 'large' && s.teeth < 17;
  const plain = s.type === 'spur' ? (few ? 'watch' : kit.profile) : 'involute';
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
  /** Its own arbor stands in line with this one. */
  inLine?: string;
  lying?: { angle: number; z: number };
  /** Gears it would mesh with. */
  mates: string[];
  /** What has to change on those gears so that they can. */
  cuts: Record<string, Partial<GearPart>>;
  /** Distance and direction from the first mate. */
  from?: { x: number; y: number; distance: number; angle: number };
  clash: boolean;
}

export interface Grip {
  /** How near the pointer has to be, mm. */
  reach: number;
  /** Grid to fall back on, or zero. */
  grid: number;
  /** Leaves out the search for gears to mesh with. */
  free?: boolean;
}

/** Asks for a new arbor in line with the one under the pointer. */
export const NEW_ARBOR = 'new';

const toGrid = (v: number, grid: number) => (grid > 0 ? Math.round(v / grid) * grid : v);
const full = (degrees: number) => tidy(((degrees % 360) + 360) % 360);

/** Turns a direction to a multiple of 15° when it is close to one. */
const settleAngle = (degrees: number, grid: number) => {
  const round = Math.round(degrees / 15) * 15;
  if (grid > 0 && Math.abs(round - degrees) < 2.5) return round;
  return grid > 0 ? Math.round(degrees) : degrees;
};

/** Direction of a lying arbor, and the direction across it to the left. */
const waysOf = (lying: { angle: number }) => {
  const [c, s] = [Math.cos(lying.angle * DEG), Math.sin(lying.angle * DEG)];
  return { along: { x: c, y: s }, across: { x: -s, y: c } };
};
const go = (from: Point, way: Point, by: number): Point => ({
  x: from.x + way.x * by,
  y: from.y + way.y * by,
});

/** Cuts a new gear so that it runs with another one, and the other one too when nothing else needs its teeth. */
function cutFor(fresh: GearPart, mate: GearPart, match: boolean, alone: boolean) {
  const gear = { ...fresh };
  const cut: Partial<GearPart> = {};
  if (match) gear.module = mate.module;
  if (gear.type === 'spur' && mate.type !== 'helical' && mate.type !== 'worm') {
    if (alone && mate.type === 'spur' && gear.profile === 'watch') cut.profile = 'watch';
    else gear.profile = mate.profile;
  }
  if (gear.type === 'helical' && mate.type === 'helical') gear.helix = -(mate.helix ?? 0);
  if (gear.type === 'internal' && (mate.type === 'helical' || mate.type === 'spur')) {
    if (mate.helix) gear.helix = mate.helix;
    if (mate.profile === 'watch' && alone) cut.profile = 'involute';
  }
  if (gear.type === 'helical' && mate.type === 'internal') {
    if (alone) cut.helix = gear.helix;
    else gear.helix = mate.helix ?? 0;
  }
  if (gear.type === 'helical' && mate.type === 'worm') gear.helix = tidy(threadSlant(mate));
  if (gear.type === 'worm') {
    gear.width = tidy(gear.module * 14);
    if (mate.type === 'helical') {
      gear.helix = (Math.sign(mate.helix ?? 1) || 1) * Math.abs(gear.helix ?? 5);
      if (alone) cut.helix = tidy(threadSlant(gear));
    }
  }
  if (gear.type === 'bevel' && mate.type === 'bevel') {
    gear.mateTeeth = mate.teeth;
    cut.mateTeeth = gear.teeth;
  }
  return unlike(gear, { ...mate, ...cut }) ? null : { gear, cut };
}

/** The height or place on an arbor at which a gear meets one that is already there on another arbor. */
function fitOn(
  design: Design,
  arbor: Arbor,
  gear: GearPart,
  mate: GearPart,
  at: Point,
): Partial<GearPart> | null {
  const home = arborOf(design, mate.arborId);
  const [own, other] = [axisOf(arbor), axisOf(home)];
  const near = closest(own, other);
  if (!near) {
    if (gear.type === 'bevel' || gear.type === 'worm' || mate.type === 'worm' || mate.type === 'bevel')
      return null;
    const shift = sub(along(other, mate.at), own.o);
    const run = dot(shift, own.d);
    const distance = length(add(shift, own.d, -run));
    const off = Math.abs(distance - centreDistance(gear, mate));
    return distance > 1e-6 && off <= tolerance(gear.module) ? { at: tidy(run) } : null;
  }
  if (gear.type === 'bevel' && mate.type === 'bevel') {
    const tip = mate.at + (mate.facing ?? 1) * pitchRadius(gear);
    if (near.distance > tolerance(gear.module) || Math.abs(near.onB - tip) > tolerance(gear.module) * 2)
      return null;
    const r = pitchRadius(mate);
    const side = arbor.lying
      ? Math.sign((at.x - arbor.x) * own.d[0] + (at.y - arbor.y) * own.d[1] - near.onA) || 1
      : 1;
    return { at: tidy(near.onA + side * r), facing: side > 0 ? -1 : 1 };
  }
  if ((gear.type === 'worm') === (mate.type === 'worm') || gear.type === 'bevel' || mate.type === 'bevel')
    return null;
  if (gear.type === 'internal' || mate.type === 'internal') return null;
  const distance = pitchOf(gear) + pitchOf(mate);
  if (Math.abs(near.distance - distance) > tolerance(gear.module)) return null;
  if (Math.abs(near.onB - mate.at) > mate.width / 2) return null;
  return { at: tidy(near.onA) };
}
const pitchOf = (g: GearPart) => (g.type === 'worm' ? wormRadius(g) : pitchRadius(g));

export function gearSpot(
  design: Design,
  settings: GearSettings,
  at: Point,
  grip: Grip,
  /** The arbor it has to go on, or `NEW_ARBOR`. */
  want?: string,
): GearSpot {
  const fresh = { ...shapeGear(design, settings), id: '', name: '', arborId: '', at: 0 } as GearPart;
  const contacts = design.parts.length > 0 ? contactsOf(design) : [];
  const alone = (g: GearPart) => !contacts.some((c) => c.a.id === g.id || c.b.id === g.id);
  const near = want && want !== NEW_ARBOR ? arborOf(design, want) : arborAt(design, at, grip.reach * 0.7);
  const mates = design.parts.filter(isGear);
  if (near && want !== NEW_ARBOR) {
    const own = { ...fresh, arborId: near.id };
    const spots = mates.flatMap((mate): GearSpot[] => {
      const cut = mate.arborId === near.id ? null : cutFor(own, mate, settings.match, alone(mate));
      const place = cut && fitOn(design, near, cut.gear, mate, at);
      if (!cut || !place) return [];
      const gear = { ...cut.gear, ...place };
      const spot = { x: near.x, y: near.y, gear, arborId: near.id };
      return [withClash(design, { ...spot, mates: [mate.id], cuts: { [mate.id]: cut.cut }, clash: false })];
    });
    const fits = spots.find((s) => !s.clash);
    if (fits && !grip.free) return fits;
    const gear = { ...own };
    if (near.lying) {
      const { along: way } = waysOf(near.lying);
      gear.at = tidy((at.x - near.x) * way.x + (at.y - near.y) * way.y);
      if (want && Math.hypot(at.x - near.x, at.y - near.y) < 1e-6) gear.at = endOf(design, near, gear.width);
    } else {
      const bare = partsOn(design, near.id).some(isGear)
        ? design
        : without(design, (p) => p.kind === 'spring' && p.arborId === near.id);
      gear.at = insideHeight(bare, near, outerRadius(gear), gear.width, near.id);
    }
    return { x: near.x, y: near.y, gear, arborId: near.id, mates: [], cuts: {}, clash: false };
  }

  const inLine = want === NEW_ARBOR && near && !near.lying ? near : null;
  const place = inLine ? { x: inLine.x, y: inLine.y } : at;
  const candidates: Candidate[] = grip.free
    ? []
    : mates.flatMap((mate) => {
        const cut = cutFor(fresh, mate, settings.match, alone(mate));
        if (!cut) return [];
        const found = besides(design, cut.gear, mate, place, grip);
        return found ? [{ ...found, spot: { ...found.spot, cuts: { [mate.id]: cut.cut } } }] : [];
      });
  candidates.sort((a, b) => a.off - b.off);
  if (inLine) {
    const exact = candidates.find((c) => sameSpot(c.spot, inLine) && !c.spot.lying);
    const gear = { ...fresh };
    gear.at = insideHeight(design, inLine, outerRadius(gear), gear.width);
    const alone: GearSpot = { ...place, gear, mates: [], cuts: {}, clash: false };
    return withClash(design, { ...(exact?.spot ?? alone), ...place, inLine: inLine.id });
  }
  const [best] = candidates;
  if (best) {
    const [one, two] = candidates.filter((c) => c.centre < grip.reach);
    const both = one && two && meetBoth(design, one.spot, two.spot, at, grip.reach);
    return both || withClash(design, best.spot);
  }

  const gear = { ...fresh };
  const spot = { x: tidy(toGrid(at.x, grip.grid)), y: tidy(toGrid(at.y, grip.grid)) };
  const none = { mates: [], cuts: {}, clash: false };
  if (gear.type === 'worm') {
    const free = insideHeight(design, spot, outerRadius(gear), 2 * outerRadius(gear));
    // High enough for the motor that will turn it.
    const least = isMachine(design) ? floorOf(design) + 33 * sizeOf(design) + KITS[design.kind].gap : 0;
    return { ...spot, gear, ...none, lying: { angle: 0, z: Math.max(free, least) } };
  }
  gear.at = insideHeight(design, spot, outerRadius(gear), gear.width);
  return withClash(design, { ...spot, gear, ...none });
}

/** A gear that could be put on an arbor so that it runs with one on another arbor. */
export interface Partner {
  mate: GearPart;
  spot: GearSpot;
}

/**
 * The gears on the arbors beside one that a new gear on it could run with, each with the teeth that the distance
 * asks for. Left out is what meets a gear there already, has no room, or would lock the train.
 */
export function partnersOf(design: Design, arborId: string): Partner[] {
  const arbor = arborOf(design, arborId);
  const own = axisOf(arbor);
  const contacts = contactsOf(design);
  const paired = (mate: GearPart) =>
    contacts.some((c) => (c.a.id === mate.id ? c.b : c.b.id === mate.id ? c.a : null)?.arborId === arborId);
  const locked = new Train(design).conflicts.length;
  const found: Partner[] = [];
  for (const mate of design.parts.filter(isGear)) {
    if (mate.arborId === arborId || (mate.type !== 'spur' && mate.type !== 'helical') || paired(mate))
      continue;
    const home = axisOf(arborOf(design, mate.arborId));
    if (closest(own, home)) continue;
    const shift = sub(along(home, mate.at), own.o);
    const run = dot(shift, own.d);
    const room = length(add(shift, own.d, -run)) - pitchRadius(mate);
    const teeth = Math.round((room * mate.teeth) / pitchRadius(mate));
    if (teeth < 8 || teeth > 400) continue;
    const settings: GearSettings = {
      ...{ type: mate.type, teeth, module: mate.module, width: mate.width, match: true },
      material: defaultMaterial(design, mate.type, teeth),
    };
    const fresh = { ...shapeGear(design, settings), id: '', name: '', arborId, at: 0 } as GearPart;
    const alone = !contacts.some((c) => c.a.id === mate.id || c.b.id === mate.id);
    const cut = cutFor(fresh, mate, true, alone);
    const place = cut && fitOn(design, arbor, cut.gear, mate, arbor);
    if (!cut || !place) continue;
    const spot = withClash(design, {
      ...{ x: arbor.x, y: arbor.y, arborId, gear: { ...cut.gear, ...place } },
      ...{ mates: [mate.id], cuts: { [mate.id]: cut.cut }, clash: false },
    });
    if (spot.clash || new Train(placeGear(design, spot).design).conflicts.length > locked) continue;
    found.push({ mate, spot });
  }
  return found;
}

/** Places along its arbor where a gear runs with one on an arbor beside it. None once it meets one. */
export function meshPlaces(design: Design, gear: GearPart): number[] {
  if (contactsOf(design).some((c) => !c.fault && (c.a.id === gear.id || c.b.id === gear.id))) return [];
  const arbor = arborOf(design, gear.arborId);
  return design.parts.filter(isGear).flatMap((mate) => {
    if (mate.arborId === gear.arborId || unlike(gear, mate)) return [];
    const parallel = closest(axisOf(arbor), axisOf(arborOf(design, mate.arborId))) === null;
    return (parallel ? fitOn(design, arbor, gear, mate, arbor)?.at : undefined) ?? [];
  });
}

/** Whether a lying arbor reaches to something on it. A motor or a load can stand just off its end. */
const touches = (design: Design, arbor: Arbor, span: { low: number; high: number }) => {
  const { from, to } = lyingSpan(design, arbor);
  return span.high > from && span.low < to;
};

/** Room at the ends of an arbor: it reaches at least around what it carries, and not into the next in its line. */
function endsOf(design: Design, arbor: Arbor) {
  if (!arbor.lying) {
    const staffs = staffsOf(design);
    const own = staffs.find((s) => s.id === arbor.id);
    if (!own) return null;
    const line = staffs.filter((s) => s.id !== arbor.id && s.hold !== 'sleeve' && sameSpot(s, arbor));
    const free = own.hold === 'sleeve' ? [] : line;
    const { low, high, from, to } = own;
    return {
      ...{ low, high, from, to },
      least: Math.max(...free.filter((s) => s.high <= low + 1e-6).map((s) => s.to)),
      most: Math.min(...free.filter((s) => s.low >= high - 1e-6).map((s) => s.from)),
    };
  }
  const { from, to } = lyingSpan(design, arbor);
  const spans = partsOn(design, arbor.id)
    .map((p) => ({ p, ...spanOn(p, arbor.id) }))
    .filter((s) => !specOf(s.p).outside || touches(design, arbor, s));
  const middle = (from + to) / 2;
  const low = Math.min(...spans.map((s) => s.low), spans.length === 0 ? middle - arbor.diameter / 2 : 1 / 0);
  const high = Math.max(
    ...spans.map((s) => s.high),
    spans.length === 0 ? middle + arbor.diameter / 2 : -1 / 0,
  );
  const next = design.arbors
    .filter((a) => a.id !== arbor.id && a.hold !== 'sleeve' && sameSpot(a, arbor))
    .filter((a) => a.lying?.angle === arbor.lying?.angle && a.lying?.z === arbor.lying?.z)
    .map((a) => lyingSpan(design, a));
  const [least, most] = [
    Math.max(...next.filter((s) => s.to <= low + 1e-6).map((s) => s.to)),
    Math.min(...next.filter((s) => s.from >= high - 1e-6).map((s) => s.from)),
  ];
  return { low, high, from, to, least, most };
}

/** An arbor without a length of its own at one end, or at both. */
const freed = (design: Design, id: string, ...ends: ('from' | 'to')[]): Design => ({
  ...design,
  arbors: design.arbors.map((a) => {
    if (a.id !== id) return a;
    const next = { ...a };
    for (const end of ends) delete next[end];
    return next;
  }),
});

/**
 * Puts one end of an arbor somewhere. It never ends inside of what it carries, nor in the next arbor of its line.
 * Within `near` of where it would end by itself, it does that again.
 */
export function stretchTo(design: Design, id: string, end: 'from' | 'to', at: number, near = 0): Design {
  const arbor = arborOf(design, id);
  const loose = freed(design, id, end);
  const usual = endsOf(loose, arborOf(loose, id));
  const room = endsOf(design, arbor);
  if (!usual || !room) return design;
  if (Math.abs(usual[end] - at) <= near) return loose;
  const { low, high, least, most } = room;
  const to = end === 'from' ? Math.min(low, Math.max(least, at)) : Math.max(high, Math.min(most, at));
  return updateArbor(design, id, { [end]: tidy(to) });
}

/** Where an arbor begins and ends, along itself. */
export function spanOf(design: Design, id: string): { from: number; to: number } | null {
  const ends = endsOf(design, arborOf(design, id));
  return ends && { from: ends.from, to: ends.to };
}

/** Lying arbors with a length of their own grow with what was put or moved past their ends. */
export function reachAround(before: Design, after: Design): Design {
  if (before.parts === after.parts) return after;
  const arbors = after.arbors.map((a) => {
    if (!a.lying || (a.from === undefined && a.to === undefined)) return a;
    const spans = (d: Design) => partsOn(d, a.id).map((p) => ({ p, ...spanOn(p, a.id) }));
    const old = spans(before);
    const was = before.arbors.find((o) => o.id === a.id);
    const moved = spans(after).filter(({ p, low, high }) => {
      const then = old.find((o) => o.p.id === p.id);
      if (then && then.low === low && then.high === high) return false;
      // A motor or a load can be joined to the end from outside. It stays like that.
      return !specOf(p).outside || (then !== undefined && was !== undefined && touches(before, was, then));
    });
    const [low, high] = [Math.min(...moved.map((s) => s.low)), Math.max(...moved.map((s) => s.high))];
    const extra = a.diameter * 1.5;
    return {
      ...a,
      ...(a.from !== undefined && low < a.from ? { from: tidy(low - extra) } : {}),
      ...(a.to !== undefined && high > a.to ? { to: tidy(high + extra) } : {}),
    };
  });
  const same = arbors.every((a, i) => a.from === after.arbors[i]?.from && a.to === after.arbors[i]?.to);
  return same ? after : { ...after, arbors };
}

/** The far end of what a lying arbor carries, for a gear that is put on it by name. */
function endOf(design: Design, arbor: Arbor, width: number): number {
  const parts = partsOn(design, arbor.id);
  if (parts.length === 0) return 0;
  return tidy(Math.max(...parts.map((p) => p.at + halfHeight(p))) + KITS[design.kind].gap + width / 2);
}

interface Candidate {
  spot: GearSpot;
  /** How well the pointer fits it, and how far the pointer is from the new axis. */
  off: number;
  centre: number;
}

/** A gear beside another one, on an arbor of its own, in the direction of the pointer. */
function besides(design: Design, fresh: GearPart, mate: GearPart, at: Point, grip: Grip): Candidate | null {
  const home = arborOf(design, mate.arborId);
  const gear = { ...fresh };
  const rim = outerRadius(mate);
  /** The rim of the mate counts, the new axis, and everything in between. */
  const pull = (d: number, inner: number, outer: number) => {
    if (d < Math.min(inner, outer) - grip.reach || d > Math.max(inner, outer) + grip.reach) return null;
    return Math.min(Math.abs(d - outer), Math.abs(d - inner) + grip.reach * 0.3);
  };
  const make = (place: Point, off: number | null, more: Partial<GearSpot> = {}): Candidate | null =>
    off === null
      ? null
      : {
          spot: { ...place, gear, mates: [mate.id], cuts: {}, clash: false, ...more },
          ...{ off, centre: apart(place, at) },
        };
  const worms = (gear.type === 'worm') !== (mate.type === 'worm');

  if (!home.lying) {
    const angle = settleAngle(Math.atan2(at.y - home.y, at.x - home.x) / DEG, grip.grid);
    const d = apart(home, at);
    const from = (distance: number) => ({ from: { x: home.x, y: home.y, distance, angle: full(angle) } });
    if (gear.type === 'bevel') {
      const far = pitchRadius(mate);
      if (Math.abs(d - far) > grip.reach + pitchRadius(gear)) return null;
      const z = tidy(mate.at + (mate.facing ?? 1) * pitchRadius(gear));
      Object.assign(gear, { at: tidy(far), facing: -1 });
      return make({ x: home.x, y: home.y }, Math.abs(d - far), {
        lying: { angle: full(angle), z },
        ...from(far),
      });
    }
    if (worms) {
      const distance =
        wormRadius(gear.type === 'worm' ? gear : mate) + pitchRadius(gear.type === 'worm' ? mate : gear);
      const lying = { angle: full(tidy(angle) + 90) % 180, z: mate.at };
      return make(polar(home, distance, angle), pull(d, rim, distance), { lying, ...from(distance) });
    }
    const distance = centreDistance(gear, mate);
    if (distance < 1e-6) return null;
    gear.at = mate.at;
    return make(polar(home, distance, angle), pull(d, rim, distance), from(distance));
  }

  const { along: way, across } = waysOf(home.lying);
  const run = (at.x - home.x) * way.x + (at.y - home.y) * way.y;
  const aside = (at.x - home.x) * across.x + (at.y - home.y) * across.y;
  const side = aside >= 0 ? 1 : -1;
  if (gear.type === 'bevel') {
    const tip = go(home, way, mate.at + (mate.facing ?? 1) * pitchRadius(gear));
    const off = apart(tip, at);
    if (off > grip.reach + Math.max(pitchRadius(gear), pitchRadius(mate))) return null;
    if (Math.abs(aside) > pitchRadius(mate) * 0.6) {
      Object.assign(gear, { at: tidy(pitchRadius(mate)), facing: -1 });
      const lying = { angle: full(home.lying.angle + 90 * side), z: home.lying.z };
      return make(tip, off, { lying });
    }
    // Up when there is room, else down.
    const up = { ...gear, at: tidy(home.lying.z + pitchRadius(mate)), facing: -1 as const };
    const down = { ...gear, at: tidy(home.lying.z - pitchRadius(mate)), facing: 1 as const };
    const free = (g: GearPart) =>
      !withClash(design, { ...tip, gear: g, mates: [mate.id], cuts: {}, clash: false }).clash;
    Object.assign(gear, free(up) || !free(down) ? up : down);
    return make({ x: tidy(tip.x), y: tidy(tip.y) }, off);
  }
  if (gear.type === 'internal' || Math.abs(run - mate.at) > mate.width / 2 + grip.reach * 2) return null;
  const foot = go(home, way, mate.at);
  if (worms) {
    const distance = pitchOf(gear) + pitchOf(mate);
    gear.at = home.lying.z;
    return make(go(foot, across, side * distance), pull(Math.abs(aside), rim, distance));
  }
  // Two arbors that lie side by side.
  const distance = centreDistance(gear, mate);
  const lying = { angle: home.lying.angle, z: home.lying.z };
  return make(go(foot, across, side * distance), pull(Math.abs(aside), rim, distance), { lying });
}

/** The place where a gear reaches two others at once. */
function meetBoth(design: Design, a: GearSpot, b: GearSpot, at: Point, within: number): GearSpot | null {
  if (!a.from || !b.from || a.lying || b.lying) return null;
  if (Math.abs(a.gear.at - b.gear.at) > (a.gear.width + b.gear.width) / 2 || a.gear.module !== b.gear.module)
    return null;
  if (a.gear.helix !== b.gear.helix) return null;
  const spot = crossing(a.from, a.from.distance, b.from, b.from.distance, at);
  if (!spot || apart(spot, at) > within * 1.5) return null;
  const heading = Math.atan2(spot.y - a.from.y, spot.x - a.from.x) / DEG;
  const from = { ...a.from, angle: (heading + 360) % 360 };
  const cuts = { ...a.cuts, ...b.cuts };
  return withClash(design, { ...a, ...spot, mates: [...a.mates, ...b.mates], from, cuts });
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

/** A new arbor that lies flat goes up with what it meets when its gear is too large for the plate below. */
const risen = (spot: GearSpot) => spot.lying !== undefined && spot.arborId === undefined;

/** Marks a place where the gear would run into something that cannot give way. */
function withClash(design: Design, spot: GearSpot): GearSpot {
  const { gap } = KITS[design.kind];
  const home: Arbor = spot.arborId
    ? arborOf(design, spot.arborId)
    : { id: '', name: '', diameter: 0, hold: 'pivots', ...{ x: spot.x, y: spot.y, lying: spot.lying } };
  const body = solidOf({ ...spot.gear, id: '', name: '', arborId: home.id } as GearPart, home);
  const inside = insideOf(design);
  const passes = [
    ...spot.mates,
    ...design.parts.filter((p) => spot.mates.includes(p.id)).map((p) => p.arborId),
    // Arbors in one line share the height between the plates, so the other one becomes shorter.
    ...(spot.inLine ? design.arbors.filter((a) => !a.lying && sameSpot(a, spot)).map((a) => a.id) : []),
  ];
  const base = mainPlate(design);
  const clash =
    solidsOf(inside).some(
      (s) =>
        !passes.includes(s.id) && !(s.shaft && s.arborId === home.id) && meet(s, body, gap * 0.02, spot.gear),
    ) ||
    (base !== undefined &&
      (body.lying
        ? !risen(spot) && cutsPlate(body, base, gap * 0.02)
        : plateDistance(base, spot) < body.wide[0] &&
          overlap(body, { low: base.z, high: top(base) }) > gap * 0.02));
  return { ...spot, clash };
}

/** Whether two bodies are in each other's way. Those that stand side by side are measured exactly. */
export function meet(
  a: Solid,
  b: Solid,
  slack: number,
  gear?: Pick<GearPart, 'type' | 'teeth' | 'module'>,
): boolean {
  if (a.lying || b.lying) return solidsTouch(a, b, slack);
  if (overlap(a, b) <= slack) return false;
  const d = Math.hypot(a.axis.o[0] - b.axis.o[0], a.axis.o[1] - b.axis.o[1]);
  if (gear?.type === 'internal' && d + a.wide[0] <= (gear.module * gear.teeth) / 2 - gear.module)
    return false;
  if (a.inner !== undefined && d + b.wide[0] <= a.inner) return false;
  return d < a.wide[0] + b.wide[0] - slack;
}

export function gearName(design: Design, gear: Pick<GearPart, 'type' | 'teeth'>): string {
  if (gear.type === 'worm') return nextName(design, 'Worm');
  if (gear.type === 'internal') return nextName(design, 'Ring');
  if (gear.type === 'bevel') return nextName(design, 'Bevel');
  if (isMachine(design)) return nextName(design, 'Gear');
  return nextName(design, gear.teeth <= PINION ? 'Pinion' : 'Wheel');
}

export function placeGear(design: Design, spot: GearSpot): Made {
  let next = design;
  let { arborId } = spot;
  if (!arborId) {
    const made = addArbor(next, spot, {
      ...(spot.lying ? { lying: spot.lying } : {}),
      ...(spot.inLine ? { inLine: spot.inLine } : {}),
    });
    next = made.design;
    arborId = made.id;
  }
  const id = nextId(next, 'g');
  const gear: GearPart = { ...spot.gear, id, arborId, name: gearName(next, spot.gear) };
  // An arbor of the usual thickness is turned down for a gear that is too small for it.
  const most = gear.type === 'worm' || gear.type === 'internal' ? 1 / 0 : rootRadius(gear) * 1.7;
  const slim = (a: Arbor) =>
    a.id === arborId && a.diameter === KITS[design.kind].arbor && a.diameter > most
      ? { ...a, diameter: Number(most.toPrecision(2)) }
      : a;
  next = { ...next, arbors: next.arbors.map(slim) };
  const barrel = gear.type !== 'worm' && next.parts.some((p) => p.kind === 'spring' && p.arborId === arborId);
  if (barrel) gear.spokes = 0;
  const parts = next.parts.map((p) => (spot.cuts[p.id] ? ({ ...p, ...spot.cuts[p.id] } as Part) : p));
  const made = { ...next, parts: [...parts, gear] };
  const placed = makeRoom(barrel ? seatBarrel(fitBarrel(made, gear), gear) : made, [id]);
  return { design: risen(spot) ? offTheFloor(placed, id) : placed, id };
}

/** The first wheel on the arbor of a mainspring goes under the drum. */
function seatBarrel(design: Design, wheel: GearPart): Design {
  if (partsOn(design, wheel.arborId).filter(isGear).length > 1) return design;
  const parts = design.parts.map((p) =>
    p.kind === 'spring' && p.arborId === wheel.arborId
      ? { ...p, at: tidy(wheel.at + wheel.width / 2 + p.height / 2) }
      : p,
  );
  return { ...design, parts };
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
export const undriven = (design: Design, arborId: string) =>
  without(design, (p) => isSource(p) && p.arborId === arborId);

/** Every arbor that turns together with this one, whatever drives it. */
export function linkedTo(design: Design, arborId: string): Set<string> {
  const found = new Set([arborId]);
  const joints = [
    ...contactsOf(design)
      .filter((c) => !c.fault)
      .map((c) => [c.a.arborId, c.b.arborId] as const),
    ...design.parts.flatMap((p) => linksOf(p).map((id) => [p.arborId, id] as const)),
  ];
  // A set takes in what is added while it is walked through.
  for (const id of found) for (const [a, b] of joints) if (a === id || b === id) found.add(a).add(b);
  return found;
}

/** Height for something bulky on the back of a watch whose dial lies over the wheels. */
export function behind(design: Design, spot: Point, radius: number, half: number): number {
  const { gap } = KITS[design.kind];
  const floor = mainPlate(design)?.z ?? 0;
  const lows = discsOf(design)
    .filter((d) => d.high <= floor + 1e-6 && apart(d, spot) < d.radius + radius)
    .map((d) => d.low);
  return tidy(Math.min(floor, ...lows) - gap - half);
}

/** Height for something bulky: outside the plates, on the end of the arbor that no other one is in line with. */
export function outside(design: Design, arbor: Arbor, radius: number, half: number): number {
  const { gap } = KITS[design.kind];
  // A part that joins two arbors has its own at the lower end and the other at the upper one.
  const middle = (id: string) =>
    partsOn(design, id).reduce(
      (s, p, _, all) =>
        s + (p.at + (inLineWithIt(p).length === 0 ? 0 : p.arborId === id ? -1 : 1)) / all.length,
      0,
    );
  const inline = design.arbors.filter(
    (a) => a.id !== arbor.id && !a.lying && a.hold !== 'sleeve' && sameSpot(a, arbor),
  );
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
  const size = bulk(design);
  // As strong as its weight allows, and slower the larger it is.
  const part: Fresh<'motor'> = { kind: 'motor', at: 0, torque: 0.55, rpm: 3000 };
  if (size !== 1) Object.assign(part, { size, torque: 600, rpm: 1450 });
  return addOutside(base, 'Motor', arborId, part, -1);
}

export function addBrake(design: Design, arborId: string): Made {
  const size = bulk(design);
  const base = without(design, (p) => p.kind === 'brake' && p.arborId === arborId);
  const part: Fresh<'brake'> = { kind: 'brake', at: 0, torque: 0.5 };
  if (size !== 1) Object.assign(part, { size, torque: 200 });
  return addOutside(base, 'Load', arborId, part, 1);
}

/**
 * Something bulky at the end of an arbor, outside the plates. On a lying one it goes to the end that `way`
 * points to.
 */
export function addOutside(design: Design, name: string, arborId: string, part: AnyFresh, way: 1 | -1): Made {
  const arbor = arborOf(design, arborId);
  const trial = { ...part, id: '', name, arborId } as Part;
  const [radius, half] = [reach(trial), halfHeight(trial)];
  const { from, to } = lyingSpan(design, arbor);
  const end = way > 0 ? to + half + 4 : from - half - 3;
  const at = arbor.lying ? tidy(end) : outside(design, arbor, radius, half);
  const made = addPart(design, name, arborId, { ...part, at });
  return { ...made, design: offTheFloor(slideOut(made.design, made.id, way), made.id) };
}

/**
 * A wheel that is too large to turn above the plate, such as a water wheel. On a lying arbor it goes past the
 * nearest edge of the plates, and on an upright one on top of everything.
 */
export function addBeyond(design: Design, name: string, arborId: string, part: AnyFresh): Made {
  const arbor = arborOf(design, arborId);
  const trial = { ...part, id: '', name, arborId } as Part;
  if (!arbor.lying) return addOutside(design, name, arborId, part, 1);
  const { gap } = KITS[design.kind];
  const { from, to } = lyingSpan(design, arbor);
  const others = solidsOf(design).filter((s) => s.arborId !== arborId);
  const free = (at: number) => {
    const body = solidOf({ ...trial, at }, arbor);
    return (
      !solidPlates(design).some((p) => cutsPlate(body, p, -gap)) && !others.some((s) => meet(s, body, -gap))
    );
  };
  const half = halfHeight(trial);
  const ends = ([-1, 1] as const).map((way) => {
    const start = (way > 0 ? to : from) + way * (half + gap);
    let steps = 0;
    while (steps < 400 && !free(start + way * steps * gap)) steps++;
    return { steps, at: start + way * steps * gap };
  }) as [{ steps: number; at: number }, { steps: number; at: number }];
  const best = ends[1].steps < ends[0].steps ? ends[1] : ends[0];
  return addPart(design, name, arborId, { ...part, at: tidy(best.at) });
}

/** The upper face of the highest plate that lies under a spot in space, for something that stands on it. */
export function seatUnder(design: Design, at: Point, z: number): number | null {
  const under = solidPlates(design).filter((p) => top(p) <= z + 1e-6 && plateDistance(p, at) < 0);
  return under.length === 0 ? null : Math.max(...under.map(top));
}

/** Moves a part along its lying arbor, away from the rest, until nothing beside the arbor is in its way. */
function slideOut(design: Design, partId: string, way: 1 | -1): Design {
  const part = design.parts.find((p) => p.id === partId);
  const arbor = part && arborOf(design, part.arborId);
  if (!part || !arbor?.lying) return design;
  const others = solidsOf(design).filter((s) => s.arborId !== arbor.id);
  const step = KITS[design.kind].gap;
  for (let i = 0; i < 80; i++) {
    const at = tidy(part.at + way * step * i);
    const body = solidOf({ ...part, at }, arbor);
    if (others.some((s) => meet(s, body, -step / 2))) continue;
    return { ...design, parts: design.parts.map((p) => (p.id === partId ? { ...p, at } : p)) };
  }
  return design;
}

/** Lifts a lying arbor, and the gears it meshes with, until what it carries clears the main plate. */
function offTheFloor(design: Design, partId: string): Design {
  const part = design.parts.find((p) => p.id === partId);
  const base = mainPlate(design);
  const arbor = part && arborOf(design, part.arborId);
  if (!part || !base || !arbor?.lying || !cutsPlate(solidOf(part, arbor), base)) return design;
  const by = tidy(top(base) + KITS[design.kind].gap + reach(part) - arbor.lying.z);
  let next = liftTogether(design, { arborId: arbor.id }, by);
  // What is above on the same arbors goes up as well, if a gear would be pushed into it.
  const moved = new Set(next.parts.filter((p, i) => p !== design.parts[i]).map((p) => p.id));
  const discs = discsOf(next);
  const [own, others] = [discs.filter((d) => moved.has(d.partId)), discs.filter((d) => !moved.has(d.partId))];
  const lows = discsOf(design).filter((d) => moved.has(d.partId));
  if (own.some((a) => others.some((b) => overlap(a, b) > 1e-6 && (a.staffId === b.staffId || cover(a, b)))))
    next = raise(design, Math.min(arbor.lying.z, ...lows.map((d) => d.low)), by);
  return makeRoom(
    next,
    next.parts.filter((p) => arborOf(next, p.arborId).lying).map((p) => p.id),
  );
}

/** A mainspring in its barrel. It sits on top of the wheel on its arbor, or waits for one. */
export function addSpring(design: Design, arborId: string): Made {
  const free = undriven(design, arborId);
  // The wheel of a barrel is a solid disc, the lid of the drum.
  const base = {
    ...free,
    parts: free.parts.map((p) => (isGear(p) && p.arborId === arborId ? { ...p, spokes: 0 } : p)),
    // The arbor of a barrel takes the whole pull of the spring, which would bend one of the usual thickness.
    arbors: free.arbors.map((a) =>
      a.id === arborId && design.kind === 'watch' && a.diameter === KITS.watch.arbor
        ? { ...a, diameter: 0.8 }
        : a,
    ),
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
  const at = wheel
    ? tidy(wheel.at + wheel.width / 2 + height / 2)
    : insideHeight(base, arbor, radius, height, arborId);
  const made = addPart(base, 'Mainspring', arborId, {
    ...{ kind: 'spring', at, height, radius, turns: 6, fade: 0.6, torque: large ? 0.12 : 0.006 },
  });
  // It has to sit on its wheel, so wheels that are in the way go up.
  const own = solidsOf(made.design).find((s) => s.id === made.id) as Solid;
  const hits = solidsOf(made.design).filter(
    (s) => !s.shaft && s.arborId !== arborId && s.high > own.low && solidsTouch(s, own),
  );
  if (!wheel || hits.length === 0) return { ...made, design: makeRoom(made.design, [made.id]) };
  const from = Math.min(...hits.map((s) => s.low));
  const by = own.high + KITS[design.kind].gap - from;
  const raised = raise(made.design, from, by, meshing(made.design, [made.id, wheel.id]));
  return { ...made, design: makeRoom(raised, [made.id]) };
}

export function addWeight(design: Design, arborId: string): Made {
  const base = undriven(design, arborId);
  const size = bulk(design);
  const [drum, height] = [18 * size, 16 * size];
  const at = insideHeight(base, arborOf(base, arborId), drum + 3 * size, height, arborId);
  const part: Fresh<'weight'> = { kind: 'weight', at, mass: 1.4, drum, drop: 400, height };
  if (size !== 1) Object.assign(part, { size, mass: 150, drop: 8000 });
  const made = addPart(base, 'Weight', arborId, part);
  return { ...made, design: makeRoom(made.design, [made.id]) };
}

/** Escape wheel, lever and balance, turned to where there is room for them. */
export function addEscapement(design: Design, arborId: string): Made {
  const train = linkedTo(design, arborId);
  const caged = design.parts.some((p) => p.kind === 'escapement' && p.arborId === arborId && p.fixedTeeth);
  const base = {
    ...without(design, (p) => p.kind === 'escapement' && train.has(p.arborId)),
    // Without its cage the arbor goes up to a bridge again.
    arbors: design.arbors.map((a) => (caged && a.id === arborId ? { ...a, hold: 'pivots' as const } : a)),
  };
  const small = design.kind === 'watch';
  const size = bulk(design);
  const width = small ? 0.25 : 2.5 * size;
  const part: Fresh<'escapement'> = {
    ...{ kind: 'escapement', at: 0, type: small ? 'lever' : 'deadbeat', width },
    ...{ teeth: small ? 15 : 30, radius: small ? 2.1 : 24 * size, direction: 90, balanceDirection: 90 },
    ...{ hz: 2.5, balanceRadius: small ? 4.4 : 20, balanceAt: 0, pendulum: 248.2, bob: 26 },
  };
  // A tower clock beats once a second.
  if (size !== 1) Object.assign(part, { pendulum: 992.9, bob: 160 });
  part.at = insideHeight(base, arborOf(base, arborId), part.radius, width, arborId);
  const made = addPart(base, 'Escapement', arborId, { ...part, ...seatOf(base, arborId, part) });
  return { ...made, design: makeRoom(made.design, [made.id]) };
}

/**
 * A tourbillon: the whole escapement in a cage that its arbor carries around once a minute. It stands on the
 * main plate alone, so that nothing hides it.
 */
export function addTourbillon(design: Design, arborId: string): Made {
  const train = linkedTo(design, arborId);
  const base = without(design, (p) => p.kind === 'escapement' && train.has(p.arborId));
  const u = design.kind === 'watch' ? 1 : 10;
  const part: Fresh<'escapement'> = {
    ...{ kind: 'escapement', at: 0, type: 'lever', width: 0.25 * u, teeth: 20, radius: 0.9 * u },
    ...{ direction: 0, balanceDirection: 50, hz: 4, balanceRadius: 2.7 * u, balanceAt: 0.75 * u },
    ...{ pendulum: 248.2, bob: 26, fixedTeeth: 96, rollTeeth: 8 },
  };
  const { low, high, radius } = cageOf(part as EscapementPart) as NonNullable<ReturnType<typeof cageOf>>;
  const middle = insideHeight(base, arborOf(base, arborId), radius, high - low, arborId);
  const at = tidy(middle - (high + low) / 2);
  const post = {
    ...base,
    arbors: base.arbors.map((a) =>
      a.id === arborId && a.hold === 'pivots' && !a.lying ? { ...a, hold: 'post' as const } : a,
    ),
  };
  const made = addPart(post, 'Tourbillon', arborId, { ...part, at, balanceAt: tidy(at + 0.75 * u) });
  return { ...made, design: softened(makeRoom(made.design, [made.id]), made.id) };
}

/** Takes torque out of the mainsprings until the small balance of a cage no longer swings too far. */
function softened(design: Design, id: string): Design {
  let next = design;
  for (let i = 0; i < 40; i++) {
    const train = new Train(next);
    const e = next.parts.find((p) => p.id === id) as EscapementPart;
    const springs = storesOf(train, e.arborId).filter((s) => s.kind === 'spring');
    if (springs.length === 0 || !tooFar(e, usualSwing(train, e))) return next;
    const ids = new Set(springs.map((s) => s.id));
    const parts = next.parts.map((p) =>
      p.kind === 'spring' && ids.has(p.id) ? { ...p, torque: Number((p.torque * 0.8).toPrecision(2)) } : p,
    );
    next = { ...next, parts };
  }
  return next;
}

/** Where the lever and the balance have most room. */
function seatOf(design: Design, arborId: string, part: Fresh<'escapement'>): Partial<EscapementPart> {
  if (part.type !== 'lever') return {};
  const kit = KITS[design.kind];
  const arbor = arborOf(design, arborId);
  const plate = mainPlate(design);
  const discs = discsOf(design).filter((d) => d.staffId !== arborId);
  let best = { score: Number.NEGATIVE_INFINITY, direction: 90, balanceDirection: 90 };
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
      if (score > best.score) best = { score, direction, balanceDirection: full(direction + turn) };
    }
  const { direction, balanceDirection } = best;
  const { balance } = escapementPoints({ ...part, direction, balanceDirection } as EscapementPart);
  const rim = 0.16 * part.balanceRadius;
  const spot = { x: arbor.x + balance.x, y: arbor.y + balance.y };
  const above = part.at + part.width;
  const balanceAt = insideHeight(design, spot, part.balanceRadius * 1.05, rim, undefined, above);
  return { direction, balanceDirection, balanceAt };
}

/** Turns a lever and its balance elsewhere when something new stands in their way. */
function settleBalance(design: Design, ids: string[]): Design {
  let next = design;
  for (const e of design.parts) {
    if (e.kind !== 'escapement' || e.type !== 'lever' || e.fixedTeeth || ids.includes(e.id)) continue;
    const bodies = solidsOf(next);
    const own = bodies.filter((s) => s.id === e.id && s.arborId !== e.arborId);
    const fresh = bodies.filter((s) => ids.includes(s.id));
    if (!own.some((a) => fresh.some((b) => meet(a, b, KITS[next.kind].gap * 0.02)))) continue;
    const seat = seatOf(
      without(next, (p) => p.id === e.id),
      e.arborId,
      e,
    );
    next = { ...next, parts: next.parts.map((p) => (p.id === e.id ? { ...e, ...seat } : p)) };
  }
  return next;
}

export function addPlanetary(design: Design, arborId: string): Made {
  const kit = KITS[design.kind];
  const sun = arborOf(design, arborId);
  const out = addArbor(design, sun, { name: nextName(design, 'Carrier') });
  const shape = { sun: 18, planet: 18, planets: 3, module: kit.module };
  const radius = (shape.module * (18 + 36)) / 2 + 3.4 * shape.module;
  const at = insideHeight(design, sun, radius, kit.wheel, arborId);
  const made = addPart(out.design, 'Planetary', arborId, {
    ...{ kind: 'planetary', at, width: kit.wheel, outId: out.id },
    ...shape,
  });
  return { ...made, design: makeRoom(made.design, [made.id]) };
}

/** How far a hand can reach. */
function dialRadius(design: Design): number {
  const dial = design.plates.find((p) => p.role === 'dial') ?? mainPlate(design);
  return dial ? plateReach(dial) : KITS[design.kind].plate.radius;
}

export function addHand(design: Design, arborId: string, shows: HandPart['shows']): Made {
  const { side, start } = frontOf(design);
  const size = design.kind === 'watch' ? 1 : 10 * bulk(design);
  const step = { day: 0.25, hour: 0.45, minute: 0.8, second: 1.15 }[shows] * size;
  const long = { day: 0.7, hour: 0.55, minute: 0.82, second: 0.86 }[shows];
  const base = without(design, (p) => p.kind === 'hand' && p.shows === shows);
  const label = { day: '24-hour hand', hour: 'Hour hand', minute: 'Minute hand', second: 'Seconds hand' }[
    shows
  ];
  const dial = design.plates.find((p) => p.role === 'dial');
  const face = dial ? (side === 'down' ? dial.z : top(dial)) : start;
  // Off the middle of the dial it has to be shorter, so that it stays on it.
  const off = dial ? apart(dial, arborOf(design, arborId)) : 0;
  const reach = dialRadius(design);
  const room = (reach - off) * long;
  // Its ring of marks leaves the middle free for the other hands.
  const small = Math.min(
    Math.max(off - 0.17 * reach, 0.25 * reach) / SCALE.outer,
    dial && isOpen(dial) ? smallHand(design, dial, off) : Number.POSITIVE_INFINITY,
  );
  return addPart(base, label, arborId, {
    ...{ kind: 'hand', shows, faces: side, length: tidy(off > 0.1 * reach ? Math.min(room, small) : room) },
    at: tidy(side === 'down' ? face - step : face + step),
  });
}

/** Length of a hand off the middle whose own scale stays within the opening of a dial. */
const smallHand = (design: Design, dial: Plate, off: number) =>
  Math.max((openingOf(design, dial) - off) * 0.55, armOf(design, dial) * 0.5) / SCALE.outer;

/** Hands off the middle become shorter, where the ring of an open dial leaves them less room. */
export function fitHands(design: Design): Design {
  const dial = design.plates.find((p) => p.role === 'dial');
  if (!dial || !isOpen(dial)) return design;
  const parts = design.parts.map((p) => {
    const off = p.kind === 'hand' ? apart(dial, arborOf(design, p.arborId)) : 0;
    if (p.kind !== 'hand' || off < 1e-3) return p;
    return { ...p, length: tidy(Math.min(p.length, smallHand(design, dial, off))) };
  });
  return { ...design, parts };
}

/** Puts the dial and the hands of a watch over its wheels, or back behind the main plate. */
export function faceAs(design: Design, face: 'over' | 'behind'): Design {
  if ((design.face ?? 'behind') === face) return design;
  const { face: _face, ...rest } = design;
  // A rotor swings on the other side, so it makes room first and comes back last.
  const rotor = design.parts.find((p) => p.kind === 'rotor');
  let next = without(face === 'over' ? { ...rest, face } : rest, (p) => p.id === rotor?.id);
  const minute = design.parts.find((p) => p.kind === 'hand' && p.shows === 'minute');
  const others = design.parts.filter((p) => p.kind === 'hand' && p.id !== minute?.id);
  if (minute) next = addMotionWork(next, minute.arborId).design;
  else
    for (const h of others) {
      if (h.kind !== 'hand') continue;
      next = addHand(next, h.arborId, h.shows).design;
    }
  const again = rotor && PARTS.rotor.add?.(next, rotor.arborId);
  if (rotor && again) {
    const { id: _id, at: _at, arborId: _arborId, ...same } = rotor;
    next = updatePart(again.design, again.id, same);
  }
  return settleOutside(next);
}

/**
 * The four wheels that turn the hour hand twelve times slower than the minute hand, with both hands and
 * the dial, on the side that is read.
 */
export function addMotionWork(design: Design, arborId: string): Made {
  const kit = KITS[design.kind];
  const small = design.kind === 'watch';
  const size = bulk(design);
  const module = small ? 0.14 : size;
  const [thin, thick] = small ? [0.25, 0.4] : [2.5 * size, 5 * size];
  const centre = arborOf(design, arborId);
  // Wheels, hands and dial from an earlier time make way.
  const old = motionWorkOf(design);
  const seconds = design.parts.find((p) => p.kind === 'hand' && p.shows === 'second');
  const was = design.plates.find((p) => p.role === 'dial');
  // What hangs behind the dial is moved by the hour pipe, so it comes back once that is there again.
  const shown = design.parts.filter((p) => p.kind !== 'hand' && 'faces' in p && old.arbors.has(p.arborId));
  const kept = without(design, (p) => p.kind === 'hand' || old.parts.has(p.id) || shown.includes(p));
  let next: Design = {
    ...kept,
    plates: kept.plates.filter((p) => p.role !== 'dial'),
    arbors: kept.arbors.filter((a) => !old.arbors.has(a.id) || kept.parts.some((p) => p.arborId === a.id)),
  };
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
    if (size !== 1) gear.profile = 'watch';
    next = { ...next, parts: [...next.parts, gear] };
    return id;
  };
  const spot = (() => {
    const plate = mainPlate(next);
    // Beside the centre, away from arbors that come through on this side.
    const others = staffsOf(next).filter((s) => s.id !== arborId);
    // Over the wheels it stands on a bridge, or where nothing turns under it.
    const over = next.face === 'over' ? solidPlates(next).filter((p) => p.id !== plate?.id) : [];
    const turns = next.face === 'over' ? discsOf(next) : [];
    const blocked = (p: Point) =>
      !over.some((q) => plateDistance(q, p) < 0) && turns.some((d) => apart(d, p) < d.radius + kit.arbor);
    let best = { angle: 0, room: Number.NEGATIVE_INFINITY };
    for (let angle = 0; angle < 360; angle += 15) {
      const p = polar(centre, module * 20, angle);
      const room = Math.min(...others.map((s) => apart(s, p)), plate ? -plateDistance(plate, p) : 1e3);
      const free = room - (blocked(p) ? 1e3 : 0);
      if (free > best.room + 1e-6) best = { angle, room: free };
    }
    return polar(centre, module * 20, best.angle);
  })();
  const id = wheel(10, thick, first, 'Cannon pinion', arborId);
  const post = addArbor(next, spot, {
    ...{ name: 'Minute work', hold: 'post' },
    ...(size === 1 ? {} : { diameter: 40 }),
  });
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
  const dial = addPlate(next, { type: 'round', radius: tidy(radius) }, centre, 'dial');
  next = dial.design;
  if (was) {
    const { name, material, open, arm, marks } = was;
    const own = { name, material, ...(open && { open }), ...(arm && { arm }), ...(marks && { marks }) };
    next = updatePlate(next, dial.id, own);
  }
  next = addHand(next, pipe.id, 'hour').design;
  next = addHand(next, arborId, 'minute').design;
  if (seconds) next = addHand(next, seconds.arborId, 'second').design;
  for (const p of shown) {
    const again = PARTS[p.kind].add?.(next, pipe.id);
    if (!again) continue;
    const { id: _id, at: _at, arborId: _arborId, ...same } = p;
    next = updatePart(again.design, again.id, same);
  }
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
      for (const host of [a.on, a.inLine]) {
        if (host && all.has(host)) join(a.id);
        if (host && all.has(a.id)) join(host);
      }
    }
    for (const p of design.parts) {
      const line = [p.arborId, ...inLineWithIt(p)];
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
  let arbors = arborsOf(design, ids);
  if (follow && arbors.size > 0) arbors = followers(design, arbors);
  const all = follow ? arbors : inLine(design, arbors);
  const chosen = withGroups(design, ids);
  const plates = new Set(design.plates.filter((p) => chosen.has(p.id)).map((p) => p.id));
  for (const id of design.locked) {
    all.delete(id);
    plates.delete(id);
  }
  return { arbors: all, plates };
}

/** The arbors, what they drive, and what crosses them. An arbor that has to stay in line with one outside stays. */
function followers(design: Design, start: Set<string>): Set<string> {
  const train = new Train(design);
  const all = new Set(start);
  const pinned = (id: string) => {
    const { inLine: host } = arborOf(design, id);
    return (
      (host !== undefined && !all.has(host)) || design.arbors.some((a) => a.inLine === id && !all.has(a.id))
    );
  };
  const lies = (id: string) => arborOf(design, id).lying !== undefined;
  // A set takes in what is added while it is walked through.
  for (const id of all) {
    const driven = train.ratio(id) !== 0;
    for (const c of train.contacts) {
      if (c.fault || (c.a.arborId !== id && c.b.arborId !== id)) continue;
      const other = c.a.arborId === id ? c.b.arborId : c.a.arborId;
      if (all.has(other)) continue;
      const after = train.nodes.get(other)?.drivenBy?.from.arbor.id === id;
      // A bevel or worm partner lies across it, so it can only come along.
      if ((after || !driven || lies(id) !== lies(other)) && !pinned(other)) all.add(other);
    }
    for (const other of inLineOnly(design, id)) all.add(other);
  }
  return all;
}
const inLineOnly = (design: Design, id: string) => {
  const line = design.arbors.filter((a) => a.on === id || arborOf(design, id).on === a.id).map((a) => a.id);
  for (const p of design.parts) {
    const others = inLineWithIt(p);
    if (p.arborId === id) line.push(...others);
    else if (others.includes(id)) line.push(p.arborId);
  }
  return line;
};

/** Parts between two arbors take the size and place that these leave them. */
const fitted = (design: Design): Design => {
  if (!design.parts.some((p) => specOf(p).fit)) return design;
  const parts = design.parts.map((p) => {
    const next = specOf(p).fit?.(p, design);
    const same = !next || Object.entries(next).every(([k, v]) => p[k as keyof Part] === v);
    return same ? p : next;
  });
  return parts.every((p, i) => p === design.parts[i]) ? design : { ...design, parts };
};

export function moveBy(
  design: Design,
  moved: { arbors: Set<string>; plates: Set<string> },
  dx: number,
  dy: number,
): Design {
  if (dx === 0 && dy === 0) return design;
  const shift = <T extends Point>(p: T): T => ({ ...p, x: tidy(p.x + dx), y: tidy(p.y + dy) });
  const next = {
    ...design,
    arbors: design.arbors.map((a) => (moved.arbors.has(a.id) ? shift(a) : a)),
    plates: design.plates.map((p) => (moved.plates.has(p.id) ? shift(p) : p)),
  };
  return stretch(design, fitted(next));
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
 * direction they already have, taking what they drive along. With `follow`, a new height takes the gears in
 * mesh along as well.
 */
export function updatePart(design: Design, id: string, patch: Partial<Part>, follow = false): Design {
  const next = followFrame(grown(design, changePart(design, id, patch, follow), id, patch));
  if (!next.parts.some((p, i) => rises(p, design.parts[i]))) return next;
  const lifted = next.parts
    .filter((p) => design.parts.some((q) => q.id === p.id && q !== p))
    .map((p) => p.id);
  return makeRoom(next, lifted, design);
}

/** Whether a part takes another place along its arbor, so that a plate could be in its way. */
const rises = (p: Part, before?: Part) =>
  before !== undefined && p !== before && (p.at !== before.at || halfHeight(p) > halfHeight(before) + 1e-9);

/** A part with more steps grows upwards from where it stands. A gear stays at the level of its mate. */
function grown(design: Design, next: Design, id: string, patch: Partial<Part>): Design {
  const [old, part] = [design, next].map((d) => d.parts.find((p) => p.id === id));
  if (!old || !part || isGear(part) || 'at' in patch || 'width' in patch) return next;
  const by = tidy(halfHeight(part) - halfHeight(old));
  if (by < 1e-9 || arborOf(next, part.arborId).lying) return next;
  return { ...next, parts: next.parts.map((p) => (p === part ? { ...p, at: tidy(p.at + by) } : p)) };
}

function changePart(design: Design, id: string, patch: Partial<Part>, follow: boolean): Design {
  const part = design.parts.find((p) => p.id === id);
  if (!part) return design;
  if (follow && patch.at !== undefined && isGear(part)) {
    const { at, ...rest } = patch;
    const lifted = arborOf(design, part.arborId).lying
      ? slideTogether(design, id, at - part.at)
      : liftTogether(design, { partId: id }, at - part.at);
    return Object.keys(rest).length > 0 ? changePart(lifted, id, rest, false) : lifted;
  }
  const train = new Train(design);
  const next = { ...part, ...patch } as Part;
  if (part.kind === 'escapement' && next.kind === 'escapement' && patch.at !== undefined)
    next.balanceAt = tidy(part.balanceAt + next.at - part.at);
  const shared = new Map<string, Partial<GearPart>>();
  const meshes = train.contacts.filter((c) => !c.fault);
  if (isGear(part) && isGear(next)) {
    const change = patch as Partial<GearPart>;
    const common: Partial<GearPart> = {};
    if (change.module !== undefined) common.module = change.module;
    if (change.profile !== undefined) common.profile = change.profile;
    const group = new Set([id]);
    if (Object.keys(common).length > 0)
      for (const g of group)
        for (const c of meshes) if (c.a.id === g || c.b.id === g) group.add(c.a.id).add(c.b.id);
    for (const g of group) shared.set(g, common);
    // The point of its cone stays where it is, so the gear goes to the other side of it.
    if (change.facing !== undefined && part.type === 'bevel' && change.facing !== (part.facing ?? 1)) {
      const reachOfCone = pitchRadius(part) / Math.tan(coneAngle(part));
      next.at = tidy(part.at + 2 * (part.facing ?? 1) * reachOfCone);
    }
    for (const c of meshes) {
      if (c.a.id !== id && c.b.id !== id) continue;
      const mate = c.a.id === id ? c.b : c.a;
      const also: Partial<GearPart> = { ...shared.get(mate.id) };
      if (change.helix !== undefined && mate.type === 'helical' && part.type === 'helical')
        also.helix = -change.helix;
      if (change.helix !== undefined && [mate.type, part.type].includes('internal'))
        also.helix = change.helix;
      if (part.type === 'worm' && mate.type === 'helical') also.helix = tidy(threadSlant(next));
      if (change.teeth !== undefined && mate.type === 'bevel') also.mateTeeth = change.teeth;
      shared.set(mate.id, also);
    }
  }
  const parts = design.parts.map((p) =>
    p.id === id ? next : shared.has(p.id) ? ({ ...p, ...shared.get(p.id) } as Part) : p,
  );
  const changed = { ...design, parts };
  const sizes = ['teeth', 'module', 'worm', 'mateTeeth', 'sun', 'planet'];
  if (!Object.keys(patch).some((k) => sizes.includes(k))) return changed;
  if (!isGear(next)) return relayout(train, changed);
  const resized = fitBarrel(changed, next);
  return inMesh(design, meshes, relayout(train, resized), resized, id);
}

/**
 * A gear that gets other teeth moves the arbor it drives. Where that arbor has a second pair on the same two
 * shafts, or stands between two that stay, that would tear the other pair apart. There the mate gives the teeth
 * that this one takes, as in a real gearbox, or the arbor in the middle goes to where it meets both again.
 */
function inMesh(before: Design, meshes: Contact[], usual: Design, resized: Design, id: string): Design {
  const pair = (c: Contact) => [c.a.id, c.b.id].sort().join(' ');
  const lost = (after: Design) => {
    const now = new Set(contactsOf(after).flatMap((c) => (c.fault ? [] : [pair(c)])));
    return meshes.filter((c) => !now.has(pair(c))).length;
  };
  let [best, least] = [usual, lost(usual)];
  if (least === 0) return usual;
  const gear = (design: Design, gearId: string) => design.parts.find((p) => p.id === gearId) as GearPart;
  const more = gear(resized, id).teeth - gear(before, id).teeth;
  const mates = meshes.flatMap((c) => (c.a.id === id ? [c.b] : c.b.id === id ? [c.a] : []));
  const teeth = new Map(
    mates.map((m) => [m.id, m.teeth + ([m.type, gear(before, id).type].includes('internal') ? more : -more)]),
  );
  const free = (arborId: string) => !before.locked.includes(arborId);
  const shared = () =>
    more !== 0 && [...teeth.values()].every((n) => n >= 6)
      ? fitted({
          ...resized,
          parts: resized.parts.map((p) => (teeth.has(p.id) ? ({ ...p, teeth: teeth.get(p.id) } as Part) : p)),
        })
      : null;
  const homes = [...mates.map((m) => m.arborId), gear(before, id).arborId].filter(free);
  for (const attempt of [shared, ...homes.map((home) => () => between(resized, meshes, home))]) {
    const next = attempt();
    const left = next ? lost(next) : least;
    if (next && left < least) [best, least] = [next, left];
    if (least === 0) break;
  }
  return best;
}

/** Puts an arbor to where it meets the one or two that it runs with. Null when it does not reach them. */
function between(design: Design, meshes: Contact[], arborId: string): Design | null {
  const home = arborOf(design, arborId);
  const own = axisOf(home);
  const gears = new Map(design.parts.filter(isGear).map((g) => [g.id, g]));
  const places: (Point & { r: number })[] = [];
  let by: Vec3 | null = null;
  for (const { a, b, thread } of meshes) {
    const [mine, mate] = (a.arborId === arborId ? [a, b] : [b, a]).map((g) => gears.get(g.id));
    if (!mine || !mate || mine.arborId !== arborId) continue;
    const other = axisOf(arborOf(design, mate.arborId));
    const off = sub(other.o, own.o);
    const r = centreDistance(mine, mate);
    if (thread) {
      // The axes pass each other, so there is only one line to go along.
      if (by) return null;
      const across = unit(cross(own.d, other.d));
      const now = dot(off, across);
      by = add([0, 0, 0], across, now - (Math.sign(now) || 1) * r);
      continue;
    }
    if (Math.abs(dot(own.d, other.d)) < 0.999) return null;
    const place = { x: dot(off, own.u), y: dot(off, own.v), r };
    if (!places.some((p) => apart(p, place) < 1e-3)) places.push(place);
  }
  const [first, last] = places;
  if (first && !by) {
    const home = { x: 0, y: 0 };
    const now = apart(first, home) || 1;
    const spot = last
      ? crossing(first, first.r, last, last.r, home)
      : { x: first.x * (1 - first.r / now), y: first.y * (1 - first.r / now) };
    if (!spot || places.length > 2) return null;
    by = add(add([0, 0, 0], own.u, spot.x), own.v, spot.y);
  } else if (!by || first) return null;
  const [x, y, z] = by;
  const moved = {
    ...design,
    arbors: design.arbors.map((a) => {
      if (a !== home && (a.lying || home.lying || !sameSpot(a, home))) return a;
      const lying = a.lying && { ...a.lying, z: tidy(a.lying.z + z) };
      return { ...a, x: tidy(a.x + x), y: tidy(a.y + y), ...(lying ? { lying } : {}) };
    }),
  };
  return stretch(design, fitted(moved));
}

/** Slides a gear along the arbor that lies under it, with every gear it meshes with on arbors beside that. */
function slideTogether(design: Design, id: string, by: number): Design {
  const meshes = contactsOf(design).filter((c) => !c.fault);
  const way = (g: GearPart) => axisOf(arborOf(design, g.arborId)).d;
  const shifts = new Map([[id, by]]);
  // The map takes in what is added while it is walked through.
  for (const [own, shift] of shifts)
    for (const { a, b } of meshes) {
      if (a.id !== own && b.id !== own) continue;
      const [gear, mate] = a.id === own ? [a, b] : [b, a];
      const same = dot(way(gear), way(mate));
      // What crosses it keeps its place, because its own arbor decides about that.
      if (Math.abs(same) > 0.999 && !shifts.has(mate.id)) shifts.set(mate.id, shift * Math.sign(same));
    }
  const parts = design.parts.map((p) => {
    const shift = shifts.get(p.id);
    return shift === undefined ? p : { ...p, at: tidy(p.at + shift) };
  });
  return fitted({ ...design, parts });
}

/** Lifts a gear, or all that is on a lying arbor, together with every gear it meshes with. */
function liftTogether(design: Design, start: { partId?: string; arborId?: string }, by: number): Design {
  const meshes = contactsOf(design).filter((c) => !c.fault);
  const parts = new Set(start.partId ? [start.partId] : []);
  const arbors = new Set(start.arborId ? [start.arborId] : []);
  for (let grew = true; grew; ) {
    const before = parts.size + arbors.size;
    for (const c of meshes)
      for (const [own, mate] of [
        [c.a, c.b],
        [c.b, c.a],
      ] as const) {
        if (!parts.has(own.id) && !arbors.has(own.arborId)) continue;
        if (arborOf(design, mate.arborId).lying) arbors.add(mate.arborId);
        else parts.add(mate.id);
      }
    grew = parts.size + arbors.size > before;
  }
  // The drum of a mainspring is part of its wheel.
  const drums = design.parts.filter(
    (p) => p.kind === 'spring' && design.parts.some((g) => isGear(g) && parts.has(g.id) && holds(g, p)),
  );
  for (const p of drums) parts.add(p.id);
  return {
    ...design,
    parts: design.parts.map((p) => (parts.has(p.id) ? { ...p, at: tidy(p.at + by) } : p)),
    arbors: design.arbors.map((a) =>
      a.lying && arbors.has(a.id) ? { ...a, lying: { ...a.lying, z: tidy(a.lying.z + by) } } : a,
    ),
  };
}
const holds = (wheel: GearPart, spring: Part) =>
  wheel.arborId === spring.arborId &&
  Math.abs(Math.abs(spring.at - wheel.at) - wheel.width / 2 - halfHeight(spring)) < 1e-3;

/** Brings a gear to the height of one it should mesh with. */
export function closeHeight(design: Design, still: GearPart, mover: GearPart): Design {
  return liftTogether(design, { partId: mover.id }, still.at - mover.at);
}

/** Gives a gear the teeth it needs to run with another one. Null when the two kinds never do. */
export function matchTeeth(design: Design, still: GearPart, mover: GearPart): Design | null {
  const busy = contactsOf(design).some(
    (c) =>
      !c.fault && (c.a.id === still.id || c.b.id === still.id) && c.a.id !== mover.id && c.b.id !== mover.id,
  );
  const fit = cutFor(mover, still, true, !busy);
  if (!fit) return null;
  const { module, profile, helix, mateTeeth } = fit.gear;
  const cut = updatePart(design, still.id, fit.cut);
  return updatePart(cut, mover.id, { module, profile, helix, mateTeeth });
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
  /** Distance that an arbor keeps from the one that drives it, when they stand side by side. */
  const spacing = (link: Link | null) => {
    if (!link || !('contact' in link.via) || link.via.contact.thread || link.via.contact.a.type === 'bevel')
      return null;
    const a = gears.get(link.via.driver.id) ?? link.via.driver;
    const b = gears.get(link.via.driven.id) ?? link.via.driven;
    return centreDistance(a, b);
  };
  /** Takes an arbor back into line by turning the one before it, if the distances allow that. */
  const line = (node: Node, link: Link) => {
    const { inLine: hostId } = arborOf(after, node.arbor.id);
    if (!hostId || !after.arbors.some((a) => a.id === hostId)) return false;
    const target = placeOf(hostId);
    const between = link.from;
    const [near, far] = [spacing(between.drivenBy), spacing(link)];
    if (far === null) return false;
    const middle = placeOf(between.arbor.id);
    if (Math.abs(apart(middle, target) - far) > 1e-3) {
      if (near === null || !between.drivenBy) return false;
      const root = placeOf(between.drivenBy.from.arbor.id);
      const spot = crossing(root, near, target, far, middle);
      if (!spot) return false;
      moved.set(between.arbor.id, spot);
    }
    moved.set(node.arbor.id, target);
    return true;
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
      if (old.lying && arbor.lying) {
        // Both lie, and their axes cross where they did. Each cone still has its point there.
        for (const [gear, mate] of [
          [a, b],
          [b, a],
        ] as const) {
          const [was, other] = contact.a.id === gear.id ? [contact.a, contact.b] : [contact.b, contact.a];
          const by = (was.facing ?? 1) * (pitchRadius(other) - pitchRadius(mate));
          if (Math.abs(by) > 1e-9) heights.set(gear.id, tidy(gear.at + by));
        }
        continue;
      }
      const [flat, home] = arbor.lying ? [b, arbor] : [a, old];
      const up = flat === a ? b : a;
      if (!home.lying) continue;
      const was = (g: GearPart) => (contact.a.id === g.id ? contact.a : contact.b);
      const tipWas = was(flat).at + (was(flat).facing ?? 1) * pitchRadius(was(up));
      if (home === arbor) {
        lying.set(home.id, tidy(up.at + (up.facing ?? 1) * pitchRadius(flat)));
        heights.set(flat.id, tidy(tipWas - (flat.facing ?? 1) * pitchRadius(up)));
        continue;
      }
      // The lying one drives: the upright one goes to the new point of its cone, and up or down with it.
      const tip = (heights.get(flat.id) ?? flat.at) + (flat.facing ?? 1) * pitchRadius(up);
      const { along: way } = waysOf(home.lying);
      moved.set(arbor.id, go(shifted, way, tip - tipWas));
      const z = lying.get(home.id) ?? home.lying.z;
      heights.set(up.id, tidy(z - (up.facing ?? 1) * pitchRadius(flat)));
      continue;
    }
    const distance = centreDistance(a, b);
    if (contact.thread) {
      // The axes pass each other. Only their distance changes, across the worm.
      const flat = old.lying ?? arbor.lying;
      if (!flat) continue;
      const { across } = waysOf(flat);
      const d = (shifted.x - from.x) * across.x + (shifted.y - from.y) * across.y;
      moved.set(arbor.id, go(shifted, across, (Math.sign(d) || 1) * distance - d));
      continue;
    }
    if (old.lying && arbor.lying) {
      // Two that lie side by side may be at two heights. Only the distance between them counts.
      const { o, d } = axisOf(arbor);
      const off = sub(o, axisOf(old).o);
      const beside = sub(off, along({ o: [0, 0, 0], u: d, v: d, d }, dot(off, d)));
      const now = length(beside);
      if (now < 1e-9) continue;
      const by = distance / now - 1;
      moved.set(arbor.id, { x: shifted.x + beside[0] * by, y: shifted.y + beside[1] * by });
      const lift = (lying.get(old.id) ?? old.lying.z) - old.lying.z;
      const z = arbor.lying.z + lift + beside[2] * by;
      if (Math.abs(z - arbor.lying.z) > 1e-6) lying.set(arbor.id, tidy(z));
      continue;
    }
    if (line(node, link)) continue;
    const wish = directions.get(arbor.id);
    const now = apart(shifted, from);
    if (wish !== undefined) moved.set(arbor.id, polar(from, distance, wish));
    else if (now > 1e-9)
      moved.set(arbor.id, go(from, { x: shifted.x - from.x, y: shifted.y - from.y }, distance / now));
  }
  // Pipes on one rod stay around it, even when the gears that turn them then no longer meet.
  for (const pipe of after.arbors) {
    const was = arborOf(before.design, pipe.id);
    if (pipe.hold !== 'sleeve' || pipe.lying || pipe.inLine) continue;
    const rod = before.design.arbors.find((a) => a.hold !== 'sleeve' && !a.lying && sameSpot(a, was));
    if (rod) moved.set(pipe.id, placeOf(rod.id));
  }
  const placed = after.arbors.map((a) => {
    const [spot, z] = [moved.get(a.id), lying.get(a.id)];
    return {
      ...a,
      ...(spot ? { x: tidy(spot.x), y: tidy(spot.y) } : {}),
      ...(a.lying && z !== undefined ? { lying: { ...a.lying, z } } : {}),
    };
  });
  const byId = new Map(placed.map((a) => [a.id, a]));
  return stretch(
    before.design,
    fitted({
      ...after,
      // A sleeve stays on the arbor it rides on, whatever turns it.
      arbors: placed.map((a) => {
        const host = a.on ? byId.get(a.on) : undefined;
        return host ? { ...a, x: host.x, y: host.y } : a;
      }),
      parts: after.parts.map((p) => (heights.has(p.id) ? { ...p, at: heights.get(p.id) as number } : p)),
    }),
  );
}

/** Arbors that were meant to stay in line and no longer do, with the pair of gears that decides about it. */
export function outOfLine(design: Design): { arbor: Arbor; host: Arbor; off: number }[] {
  return design.arbors.flatMap((arbor) => {
    const host = design.arbors.find((a) => a.id === arbor.inLine);
    const off = host ? apart(host, arbor) : 0;
    return host && off > 1e-3 ? [{ arbor, host, off }] : [];
  });
}

/** Brings an arbor back into line with its partner, by giving the pair that drives it other tooth counts. */
export function bringInLine(design: Design, arborId: string): Design {
  const train = new Train(design);
  const { inLine: hostId } = arborOf(design, arborId);
  const link = train.nodes.get(arborId)?.drivenBy;
  if (!hostId) return design;
  const host = arborOf(design, hostId);
  if (!link || !('contact' in link.via)) return updateArbor(design, arborId, { x: host.x, y: host.y });
  const { driver, driven } = link.via;
  const room = apart(link.from.arbor, host);
  const sum = Math.round((2 * room) / driver.module);
  const teeth = Math.min(
    sum - 6,
    Math.max(6, Math.round((sum * driver.teeth) / (driver.teeth + driven.teeth))),
  );
  if (sum < 12 || driver.type === 'internal' || driven.type === 'internal') return design;
  const change = new Map([
    [driver.id, teeth],
    [driven.id, sum - teeth],
  ]);
  const parts = design.parts.map((p) => (change.has(p.id) ? ({ ...p, teeth: change.get(p.id) } as Part) : p));
  return relayout(train, { ...design, parts });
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

/** Changes an arbor. With `follow`, a new place takes along what the arbor drives. */
export function updateArbor(design: Design, id: string, patch: Partial<Arbor>, follow = false): Design {
  const before = arborOf(design, id);
  const { x = before.x, y = before.y, ...rest } = patch;
  const next = { ...design, arbors: design.arbors.map((a) => (a.id === id ? { ...a, ...rest } : a)) };
  if (x === before.x && y === before.y) return fitted(next);
  return moveBy(next, movedBy({ ...design, locked: [] }, [id], follow), x - before.x, y - before.y);
}

/** Puts a part on another arbor, at the height it has if that is free. */
export function moveToArbor(design: Design, partId: string, arborId: string): Design {
  const part = design.parts.find((p) => p.id === partId);
  if (!part || part.arborId === arborId) return design;
  const [from, to] = [arborOf(design, part.arborId), arborOf(design, arborId)];
  const rest = without(design, (p) => p.id === partId);
  let at = part.at;
  if (to.lying) at = from.lying ? part.at : endOf(rest, to, halfHeight(part) * 2);
  else if (from.lying) at = insideHeight(rest, to, reach(part), halfHeight(part) * 2, arborId);
  const next = {
    ...design,
    parts: design.parts.map((p) => (p.id === partId ? { ...p, arborId, at } : p)),
    // An arbor that it joins to its own goes along.
    arbors: design.arbors.map((a) =>
      inLineWithIt(part).includes(a.id) && partsOn(design, a.id).length === 1
        ? { ...a, x: to.x, y: to.y }
        : a,
    ),
  };
  const taken = partsOn(next, arborId).some(
    (p) => p.id !== partId && Math.abs(p.at - at) < halfHeight(p) + halfHeight(part) - 1e-6,
  );
  if (!taken || to.lying) return fitted(next);
  const free = insideHeight(rest, to, reach(part), halfHeight(part) * 2, arborId);
  const parts = next.parts.map((p) => (p.id === partId ? { ...p, at: free } : p));
  return makeRoom(fitted({ ...next, parts }), [partId]);
}

export const updatePlate = (design: Design, id: string, patch: Partial<Plate>): Design =>
  followFrame({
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
    ...(id === BASE && design.base ? { base: { ...design.base, name } } : {}),
    ...(id === CASE && design.case ? { case: { ...design.case, name } } : {}),
  };
}

export function remove(all: Design, ids: string[]): Design {
  const gone = new Set(ids);
  const rest = gone.has(BASE) ? withoutBase(all) : all;
  const design = gone.has(CASE) ? withoutCase(rest) : rest;
  for (const g of design.groups) if (gone.has(g.id)) for (const m of g.members) gone.add(m);
  for (const a of design.arbors) if (a.on && gone.has(a.on)) gone.add(a.id);
  // An arbor that came with a part goes with it, unless somebody gave it a name.
  for (const a of design.arbors) {
    const own = partsOn(design, a.id);
    if (own.length > 0 && own.every((p) => gone.has(p.id)) && /^(Arbor|Carrier) \d+$/.test(a.name))
      gone.add(a.id);
  }
  const arbors = design.arbors
    .filter((a) => !gone.has(a.id))
    .map(({ inLine, ...a }) => (inLine && !gone.has(inLine) ? { ...a, inLine } : a));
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
  // A middle that turning and mirroring leave where it is, so that they can be undone by doing them again.
  const middle = {
    x: items.reduce((sum, i) => sum + i.x, 0) / items.length,
    y: items.reduce((sum, i) => sum + i.y, 0) / items.length,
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
  const bend = (degrees: number) =>
    full(how === 'mirrorX' ? 180 - degrees : how === 'mirrorY' ? -degrees : degrees + turn);
  const put = <T extends Point & { id: string }>(i: T): T => {
    const p = spots.get(i.id);
    return p ? { ...i, x: tidy(p.x), y: tidy(p.y) } : i;
  };
  const slanted = contactsOf(design).filter((c) => c.a.helix || c.b.helix);
  const mirrored =
    (how === 'mirrorX' || how === 'mirrorY') &&
    slanted.every((c) => spots.has(c.a.arborId) === spots.has(c.b.arborId));
  const turned = turn !== 0 || how === 'mirrorX' || how === 'mirrorY';
  return fitted({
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
    parts: design.parts.map((p) => {
      if (!turned || !spots.has(p.arborId)) return p;
      if (p.kind === 'escapement' && p.type === 'lever')
        return { ...p, direction: bend(p.direction), balanceDirection: bend(p.balanceDirection) };
      // In a mirror a right-handed thread is a left-handed one.
      if (p.kind === 'rack' || p.kind === 'slider' || p.kind === 'cam')
        return arborOf(design, p.arborId).lying ? p : { ...p, angle: bend(p.angle) };
      return mirrored && isGear(p) && p.helix ? { ...p, helix: -p.helix } : p;
    }),
  });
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

/** A second copy of the chosen arbors with all they carry, a little to the side. Returns everything new. */
export function duplicate(design: Design, ids: string[]): { design: Design; ids: string[] } | null {
  const { arbors, plates } = movedBy({ ...design, locked: [] }, ids, false);
  const kit = KITS[design.kind];
  const box = boundsOf(design);
  let next = design;
  const renamed = new Map<string, string>();
  // A copy with its plates goes beside the first one. Without them it stays close.
  const beside = plates.size > 0 && box;
  const shift = beside
    ? { x: tidy(box.right - box.left + kit.grid * 4), y: 0 }
    : { x: kit.grid * 4, y: -kit.grid * 4 };
  const again = (name: string) => {
    const word = name.replace(/ \d+$/, '');
    let n = 2;
    while ([...next.plates, ...next.arbors, ...next.parts].some((p) => p.name === `${word} ${n}`)) n++;
    return `${word} ${n}`;
  };
  for (const p of design.plates) {
    if (!plates.has(p.id)) continue;
    const id = nextId(next, 'p');
    renamed.set(p.id, id);
    const copy = { ...p, id, name: again(p.name), x: tidy(p.x + shift.x), y: tidy(p.y + shift.y) };
    next = { ...next, plates: [...next.plates, copy] };
  }
  for (const a of design.arbors) {
    if (!arbors.has(a.id)) continue;
    const id = nextId(next, 'a');
    renamed.set(a.id, id);
    const copy = { ...a, id, name: again(a.name), x: tidy(a.x + shift.x), y: tidy(a.y + shift.y) };
    next = { ...next, arbors: [...next.arbors, copy] };
  }
  next = {
    ...next,
    arbors: next.arbors.map((a) => {
      if (![...renamed.values()].includes(a.id)) return a;
      const host = (id?: string) => (id ? (renamed.get(id) ?? id) : undefined);
      const { on, inLine: line, ...rest } = a;
      return { ...rest, ...(on ? { on: host(on) } : {}), ...(line ? { inLine: host(line) } : {}) } as Arbor;
    }),
  };
  for (const p of design.parts) {
    const arborId = renamed.get(p.arborId);
    if (!arborId || specOf(p).single) continue;
    const id = nextId(next, isGear(p) ? 'g' : 'x');
    const copy = relinked({ ...p, id, name: again(p.name), arborId }, renamed);
    next = { ...next, parts: [...next.parts, copy] };
  }
  return renamed.size > 0 ? { design: next, ids: [...renamed.values()] } : null;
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

import { addArbor, addPlate, lyingSpan, makeRoom, pillarsOf, reachAround, settleOutside } from './compose';
import {
  type Arbor,
  type Design,
  isGear,
  KITS,
  type Plate,
  type Point,
  partsOn,
  reach,
  sameSpot,
} from './design';
import { blocksOf, mainPlate, type Staff, solidPlates, staffsOf, top } from './frame';
import { wallsOf } from './housing';
import { plateDistance } from './outline';
import { cutsPlate, solidsOf } from './solids';
import { along, axisOf } from './space';

/**
 * What holds what. Every arbor has to turn in something, and that has to stand on the main plate, which lies on
 * the table. Whatever does not would fall down, so it cannot turn or drive anything.
 */
export interface Support {
  /** Arbors that nothing holds, also those that carry nothing yet. */
  arbors: Set<string>;
  /** Plates and bridges that stand on nothing. */
  plates: Plate[];
}

const known = new WeakMap<Design, Support>();

export function supportOf(design: Design): Support {
  const found = known.get(design);
  if (found) return found;
  const plates = floating(design);
  const base = mainPlate(design);
  const staffs = staffsOf(design);
  const isHeld = (s: Staff) => s.bearings.some((b) => !plates.some((p) => p.id === b.id));
  const arbors = new Set<string>();
  for (const s of staffs) {
    // Arbors in line hold each other's ends, and a pipe rides on the rod inside it.
    if (base && staffs.some((o) => o.hold !== 'sleeve' && (o === s || sameSpot(o, s)) && isHeld(o))) continue;
    const own = design.arbors.some((a) => a.id === s.id) ? s.id : arborWith(design, s.owner);
    if (own) arbors.add(own);
  }
  for (const a of design.arbors) if (a.lying && !(base && lies(design, a, base))) arbors.add(a.id);
  const made = { arbors, plates };
  known.set(design, made);
  return made;
}

/** The lever and the balance belong to an escapement. Without them, its arbor is of no use. */
const arborWith = (design: Design, partId: string) => design.parts.find((p) => p.id === partId)?.arborId;

/** A lying arbor stands on two blocks, which need the plate under them. */
export function lies(design: Design, arbor: Arbor, base: Plate): boolean {
  const { from, to } = lyingSpan(design, arbor);
  const spots = [0, 0.25, 0.5, 0.75, 1].filter((t) => {
    const [x, y] = along(axisOf(arbor), from + (to - from) * t);
    return plateDistance(base, { x, y }) < 0;
  });
  return spots.length >= 2;
}

/** How many of the two blocks under a lying arbor stand beside the plate. */
const blocksOff = (design: Design, arbor: Arbor, base: Plate) =>
  blocksOf(design, arbor).filter((at) => {
    const [x, y] = along(axisOf(arbor), at);
    return plateDistance(base, { x, y }) > 0;
  }).length;

/** Plates above the main one that no pillar and no wall carries. */
function floating(design: Design): Plate[] {
  const base = mainPlate(design);
  const above = solidPlates(design).filter((p) => p !== base && (!base || p.z > top(base) - 1e-6));
  if (above.length === 0) return [];
  const pillars = pillarsOf(design);
  const lid = wallsOf(design)?.lid?.id;
  return above.filter((p) => p.id !== lid && !pillars.some((q) => q.plateId === p.id));
}

// ---------------------------------------------------------------- putting something under it

interface Spot extends Point {
  r: number;
}

/** The ground that some arbors need under them, with the gears that they carry. */
function groundFor(design: Design, ids: Set<string>): Spot[] {
  const { bridge } = KITS[design.kind];
  const least = bridge.radius;
  const lying = design.arbors
    .filter((a) => a.lying && ids.has(a.id))
    .flatMap((a) =>
      blocksOf(design, a).map((at) => {
        const [x, y] = along(axisOf(a), at);
        return { x, y, r: least + a.diameter };
      }),
    );
  const upright = staffsOf(design)
    .filter((s) => ids.has(s.id) || ids.has(arborWith(design, s.owner) ?? ''))
    .map((s) => {
      const gears = partsOn(design, s.id).filter(isGear).map(reach);
      return { x: s.x, y: s.y, r: Math.max(least, ...gears.map((r) => r + least / 2)) };
    });
  return [...upright, ...lying];
}

/** The same plate, made just large enough to reach under some places. Its other edges stay where they are. */
function widened(plate: Plate, spots: Spot[], grid: number): Plate {
  const { shape } = plate;
  const up = (v: number) => Number((Math.ceil(v / grid - 1e-6) * grid).toFixed(3));
  if (shape.type === 'round') {
    const radius = Math.max(...spots.map((s) => Math.hypot(s.x - plate.x, s.y - plate.y) + s.r));
    return radius <= shape.radius ? plate : { ...plate, shape: { type: 'round', radius: up(radius) } };
  }
  if (shape.type !== 'rect') return plate;
  const side = (axis: 'x' | 'y', size: number) => {
    const low = plate[axis] - size / 2;
    const high = plate[axis] + size / 2;
    // Whole steps of the grid, counted from the edge as it is now.
    const from = low - up(Math.max(0, ...spots.map((s) => low - (s[axis] - s.r))));
    const to = high + up(Math.max(0, ...spots.map((s) => s[axis] + s.r - high)));
    return { middle: Number(((from + to) / 2).toFixed(3)), size: Number((to - from).toFixed(3)) };
  };
  const [x, y] = [side('x', shape.width), side('y', shape.height)];
  if (x.size === shape.width && y.size === shape.height) return plate;
  return { ...plate, x: x.middle, y: y.middle, shape: { type: 'rect', width: x.size, height: y.size } };
}

/** Whether a plate lies right over another one of the same size, as the two plates of a clock do. */
export function twins(a: Plate, b: Plate): boolean {
  if (b.role !== 'plate' || Math.hypot(a.x - b.x, a.y - b.y) > 1e-3) return false;
  const size = ({ shape }: Plate) =>
    shape.type === 'round' ? [shape.radius] : shape.type === 'rect' ? [shape.width, shape.height] : [];
  const [one, two] = [size(a), size(b)];
  return (
    one.length > 0 && one.length === two.length && one.every((v, i) => Math.abs(v - (two[i] ?? 0)) < 1e-3)
  );
}

/** The first plate of a design, in its usual size and under everything there is. */
function laid(design: Design): Design {
  const kit = KITS[design.kind];
  const spots = groundFor(design, new Set(design.arbors.map((a) => a.id)));
  const [first] = spots;
  if (!first) return design;
  const { radius } = kit.plate;
  const [left, right] = [Math.min(...spots.map((s) => s.x - s.r)), Math.max(...spots.map((s) => s.x + s.r))];
  const [low, high] = [Math.min(...spots.map((s) => s.y - s.r)), Math.max(...spots.map((s) => s.y + s.r))];
  const shape: Plate['shape'] =
    design.kind === 'watch'
      ? { type: 'round', radius }
      : { type: 'rect', width: radius * 2, height: radius * 1.2 };
  const whole = (v: number) => Number((Math.round(v / kit.grid) * kit.grid).toFixed(3));
  // In the middle of the sheet, if that will do.
  const central = { x: 0, y: 0, shape } as Plate;
  const middle =
    widened(central, spots, kit.grid) === central
      ? central
      : spots.length === 1
        ? first
        : { x: whole((left + right) / 2), y: whole((low + high) / 2) };
  const made = addPlate(design, shape, middle);
  const plates = made.design.plates.map((p) => (p.id === made.id ? widened(p, spots, kit.grid) : p));
  return offThePlate({ ...made.design, plates }, made.id);
}

/** A design with something to stand on at a point, where the first part is about to be placed. */
export function withFloor(design: Design, at: Point): Design {
  if (mainPlate(design)) return design;
  const { design: next, id } = addArbor(design, at);
  const made = laid(next);
  return { ...made, arbors: made.arbors.filter((a) => a.id !== id) };
}

/** What hung lower than a new plate goes up with everything else, until it can turn above it. */
function offThePlate(design: Design, plateId: string): Design {
  const plate = design.plates.find((p) => p.id === plateId);
  if (!plate) return design;
  const by = Math.max(
    0,
    ...solidsOf(design)
      .filter((s) => s.lying && !s.shaft && cutsPlate(s, plate))
      .map((s) => top(plate) + KITS[design.kind].gap + Math.max(...s.wide) - s.axis.o[2]),
  );
  if (by === 0) return design;
  const up = (v: number) => Number((v + by).toFixed(4));
  const upright = new Set(design.arbors.filter((a) => !a.lying).map((a) => a.id));
  return {
    ...design,
    plates: design.plates.map((p) => (p.id === plateId ? p : { ...p, z: up(p.z) })),
    arbors: design.arbors.map((a) => (a.lying ? { ...a, lying: { ...a.lying, z: up(a.lying.z) } } : a)),
    parts: design.parts.map((p) => {
      if (!upright.has(p.arborId)) return p;
      return p.kind === 'escapement'
        ? { ...p, at: up(p.at), balanceAt: up(p.balanceAt) }
        : { ...p, at: up(p.at) };
    }),
  };
}

/** Lays the main plate, or makes it reach far enough, so that it holds some arbors. */
export function putUnder(design: Design, ids: Set<string>): Design {
  const base = mainPlate(design);
  if (!base) return laid(design);
  const spots = groundFor(design, ids);
  if (spots.length === 0) return design;
  const { grid } = KITS[design.kind];
  const wide = widened(base, spots, grid);
  if (wide === base) return design;
  const { x, y, shape } = wide;
  // The plates of a pair stay as large as each other, or a housing would lose its lid.
  const pair = design.plates.filter((p) => p !== base && twins(base, p) && !design.locked.includes(p.id));
  const plates = design.plates.map((p) => (p === base || pair.includes(p) ? { ...p, x, y, shape } : p));
  const next = settleOutside({ ...design, plates });
  if (pair.length === 0) return next;
  const own = design.parts.filter((p) => ids.has(p.arborId)).map((p) => p.id);
  return own.length > 0 ? makeRoom(next, own) : next;
}

/**
 * Takes over a change, and sees to it that nothing which is new or was moved is left in the air: the main plate
 * comes with the first part, and grows with the design. Something that lost its plate stays as it is, because
 * then the plate was what somebody wanted to change.
 */
export function grounded(before: Design, changed: Design): Design {
  if (before === changed || (before.arbors === changed.arbors && before.parts === changed.parts))
    return changed;
  const after = reachAround(before, changed);
  const base = mainPlate(after);
  if (base && after.locked.includes(base.id)) return after;
  const { arbors } = supportOf(after);
  const old = new Map(staffsOf(before).map((s) => [s.id, s]));
  const reached = new Set<string>();
  for (const s of staffsOf(after)) {
    const was = old.get(s.id);
    if (was && sameSpot(was, s)) continue;
    const own = after.arbors.some((a) => a.id === s.id) ? s.id : arborWith(after, s.owner);
    const stoodOn = (o?: Staff) => o?.bearings.some((b) => b.id === base?.id) === true;
    // One that a bridge still holds would have lost the plate at its other end.
    if (own && (arbors.has(own) || (stoodOn(was) && !stoodOn(s)))) reached.add(own);
  }
  const lay = new Map(before.arbors.map((a) => [a.id, a]));
  for (const a of after.arbors) {
    const was = lay.get(a.id);
    if (!a.lying) continue;
    if (arbors.has(a.id) && !(was && sameSpot(was, a) && was.lying === a.lying)) reached.add(a.id);
    // One that was stretched takes its block along, which must not stand beside the plate.
    const longer = was && (was.from !== a.from || was.to !== a.to);
    if (
      was?.lying &&
      longer &&
      base &&
      blocksOff(after, a, base) > blocksOff(before, was, mainPlate(before) ?? base)
    )
      reached.add(a.id);
  }
  return reached.size === 0 ? after : putUnder(after, reached);
}

/** Puts something under all that hangs in the air. Null when that is not enough. */
export function holdAll(design: Design): Design | null {
  let next = design;
  // A plate that reaches further can carry a pillar, and with that what turns in the plate above.
  for (let i = 0; i < 3; i++) {
    const { arbors, plates } = supportOf(next);
    if (arbors.size + plates.length === 0) break;
    if (arbors.size > 0) next = putUnder(next, arbors);
    const base = mainPlate(next);
    if (!base || plates.length === 0) continue;
    const { grid, bridge } = KITS[next.kind];
    const spots = plates.flatMap((p) => corners(p).map((c) => ({ ...c, r: bridge.radius })));
    const wide = widened(base, spots, grid);
    next = { ...next, plates: next.plates.map((p) => (p === base ? wide : p)) };
  }
  return supportOf(next).arbors.size < supportOf(design).arbors.size ||
    supportOf(next).plates.length < supportOf(design).plates.length
    ? next
    : null;
}

function corners({ x, y, shape }: Plate): Point[] {
  if (shape.type === 'bridge') return shape.points.map((p) => ({ x: x + p.x, y: y + p.y }));
  const [w, h] = shape.type === 'round' ? [shape.radius, shape.radius] : [shape.width / 2, shape.height / 2];
  return [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: x + i * w, y: y + j * h })));
}

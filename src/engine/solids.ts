import {
  type Arbor,
  coneAngle,
  type Design,
  halfHeight,
  isGear,
  type Part,
  type Plate,
  reach,
} from './design';
import { discsOf, lyingSpan, staffsOf, top } from './frame';
import { plateDistance } from './outline';
import { specOf } from './parts';
import { type Axis, add, along, axisOf, cross, dot, length, sub, unit, type Vec3 } from './space';

/** A round body in space: a cylinder, or a cone cut off at both ends. Clashes in any direction are found with it. */
export interface Solid {
  /** The part, or the arbor when it is a shaft. */
  id: string;
  arborId: string;
  shaft: boolean;
  /** Its axis lies in the plane of the plates. */
  lying: boolean;
  axis: Axis;
  low: number;
  high: number;
  /** Radius at the low and at the high end. */
  wide: [number, number];
  /** Set for a ring: what fits inside. */
  inner?: number;
}

export function solidOf(part: Part, arbor: Arbor): Solid {
  const axis = axisOf(arbor);
  const base = { id: part.id, arborId: arbor.id, shaft: false, lying: arbor.lying !== undefined, axis };
  const r = reach(part);
  if (isGear(part) && part.type === 'bevel') {
    const facing = part.facing ?? 1;
    const cone = coneAngle(part);
    const tip = part.at + facing * part.width * Math.cos(cone);
    const small = Math.max(0, r - part.width * Math.sin(cone));
    const wide: [number, number] = facing > 0 ? [r, small] : [small, r];
    return { ...base, low: Math.min(part.at, tip), high: Math.max(part.at, tip), wide };
  }
  const half = halfHeight(part);
  return { ...base, low: part.at - half, high: part.at + half, wide: [r, r] };
}

const UP: Omit<Axis, 'o'> = { u: [1, 0, 0], v: [0, 1, 0], d: [0, 0, 1] };

/** Everything round in a design, shafts included. Hands are thin and are looked at on their own. */
export function solidsOf(design: Design): Solid[] {
  const list: Solid[] = [];
  const upright = new Set<string>();
  for (const part of design.parts) {
    const arbor = design.arbors.find((a) => a.id === part.arborId);
    if (!arbor || part.kind === 'hand') continue;
    if (arbor.lying)
      for (const { arborId, at, half: own, radius } of specOf(part).others?.(part) ?? []) {
        const other = design.arbors.find((a) => a.id === arborId);
        if (!other?.lying) continue;
        list.push({
          ...{ id: part.id, arborId, shaft: false, lying: true, axis: axisOf(other) },
          ...{ low: at - own, high: at + own, wide: [radius, radius] },
        });
      }
    if (arbor.lying || (isGear(part) && part.type === 'bevel')) list.push(solidOf(part, arbor));
    else upright.add(part.id);
    list.push(...(specOf(part).still?.(part, arbor, design) ?? []));
  }
  for (const d of discsOf(design)) {
    if (!upright.has(d.partId)) continue;
    const axis: Axis = { o: [d.x, d.y, 0], ...UP };
    list.push({
      ...{ id: d.partId, arborId: d.staffId, shaft: false, lying: false, axis },
      ...{ low: d.low, high: d.high, wide: [d.radius, d.radius] },
      ...(d.inner === undefined ? {} : { inner: d.inner }),
    });
  }
  for (const s of staffsOf(design)) {
    if (s.empty) continue;
    const axis: Axis = { o: [s.x, s.y, 0], ...UP };
    const r = s.diameter / 2;
    list.push({
      ...{ id: s.owner, arborId: s.id, shaft: true, lying: false, axis, low: s.from, high: s.to },
      wide: [r, r],
    });
  }
  for (const a of design.arbors) {
    if (!a.lying || !design.parts.some((p) => p.arborId === a.id)) continue;
    const { from, to } = lyingSpan(design, a);
    const r = a.diameter / 2;
    list.push({
      ...{ id: a.id, arborId: a.id, shaft: true, lying: true, axis: axisOf(a), low: from, high: to },
      wide: [r, r],
    });
  }
  return list;
}

/** The point of a body that lies farthest in a direction. */
function farthest(s: Solid, d: Vec3): Vec3 {
  const run = dot(d, s.axis.d);
  const across = sub(d, add([0, 0, 0], s.axis.d, run));
  const flat = length(across);
  const out = flat > 1e-12 ? unit(across) : ([0, 0, 0] as Vec3);
  const [a, b] = [s.low * run + s.wide[0] * flat, s.high * run + s.wide[1] * flat];
  return a > b ? add(along(s.axis, s.low), out, s.wide[0]) : add(along(s.axis, s.high), out, s.wide[1]);
}

const shrunk = (s: Solid, by: number): Solid => ({
  ...s,
  low: Math.min(s.low + by, (s.low + s.high) / 2),
  high: Math.max(s.high - by, (s.low + s.high) / 2),
  wide: [Math.max(0, s.wide[0] - by), Math.max(0, s.wide[1] - by)],
});

/** Whether two bodies share space, by the method of Gilbert, Johnson and Keerthi. `slack` is forgiven. */
export function solidsTouch(first: Solid, second: Solid, slack = 0): boolean {
  const [a, b] = [shrunk(first, slack / 2), shrunk(second, slack / 2)];
  const reachTo = (d: Vec3) => sub(farthest(a, d), farthest(b, [-d[0], -d[1], -d[2]]));
  let towards: Vec3 = sub(along(b.axis, (b.low + b.high) / 2), along(a.axis, (a.low + a.high) / 2));
  if (length(towards) < 1e-9) return true;
  let corners: Vec3[] = [reachTo(towards)];
  towards = sub([0, 0, 0], corners[0] as Vec3);
  for (let i = 0; i < 48; i++) {
    if (length(towards) < 1e-12) return true;
    const next = reachTo(towards);
    if (dot(next, towards) < 0) return false;
    corners.unshift(next);
    const found = nearest(corners);
    if (!found) return true;
    [corners, towards] = found;
  }
  return true;
}

const flip = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];
/** Keeps the corners that face the origin, newest first, and the way to it. Null when it lies inside. */
function nearest(corners: Vec3[]): [Vec3[], Vec3] | null {
  const [a, b, c, d] = corners as [Vec3, Vec3, Vec3 | undefined, Vec3 | undefined];
  const home = flip(a);
  const ab = sub(b, a);
  if (!c) {
    if (dot(ab, home) > 0) return [[a, b], cross(cross(ab, home), ab)];
    return [[a], home];
  }
  const ac = sub(c, a);
  const abc = cross(ab, ac);
  if (!d) {
    if (dot(cross(abc, ac), home) > 0) {
      if (dot(ac, home) > 0) return [[a, c], cross(cross(ac, home), ac)];
      return nearest([a, b]);
    }
    if (dot(cross(ab, abc), home) > 0) return nearest([a, b]);
    if (dot(abc, home) > 0) return [[a, b, c], abc];
    return [[a, c, b], flip(abc)];
  }
  const ad = sub(d, a);
  if (dot(abc, home) > 0) return nearest([a, b, c]);
  if (dot(cross(ac, ad), home) > 0) return nearest([a, c, d]);
  if (dot(cross(ad, ab), home) > 0) return nearest([a, d, b]);
  return null;
}

/** Whether a lying body cuts into a plate. */
export function cutsPlate(s: Solid, plate: Plate, slack = 0): boolean {
  const z = s.axis.o[2];
  const off = Math.max(0, plate.z - z, z - top(plate));
  for (let i = 0; i <= 8; i++) {
    const r = s.wide[0] + ((s.wide[1] - s.wide[0]) * i) / 8 - slack;
    if (r <= off) continue;
    const half = Math.sqrt(r * r - off * off);
    const p = along(s.axis, s.low + ((s.high - s.low) * i) / 8);
    for (const k of [-1, -0.5, 0, 0.5, 1]) {
      const at = { x: p[0] - s.axis.d[1] * half * k, y: p[1] + s.axis.d[0] * half * k };
      if (plateDistance(plate, at) < -slack) return true;
    }
  }
  return false;
}

/** Distance from a point, seen from above, to a lying body. */
export function lyingDistance(s: Solid, x: number, y: number): number {
  const [dx, dy] = [x - s.axis.o[0], y - s.axis.o[1]];
  const run = dx * s.axis.d[0] + dy * s.axis.d[1];
  const side = Math.abs(dy * s.axis.d[0] - dx * s.axis.d[1]) - Math.max(...s.wide);
  const past = Math.max(s.low - run, run - s.high);
  return Math.hypot(Math.max(side, 0), Math.max(past, 0)) + Math.min(Math.max(side, past), 0);
}

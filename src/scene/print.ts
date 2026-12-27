import { ShapeUtils, Vector2 } from 'three/webgpu';
import { boardOutline, standOf } from '../engine/base';
import { caseOf, hasCrown, shapesOf } from '../engine/case';
import { lyingSpan, pillarsOf } from '../engine/compose';
import {
  type Design,
  type GearPart,
  type Plate,
  ringOfPlanetary,
  sameSpot,
  wormRadius,
} from '../engine/design';
import { escapeWheelOutline, wheelAngle } from '../engine/escapement';
import { boreOf } from '../engine/face';
import { bodyOf, coneOf } from '../engine/files/body';
import { holesOf, planetPin, planetsOf } from '../engine/files/plan';
import { bodiesOf, isBought } from '../engine/files/shape';
import { mainPlate, type Staff, staffsOf } from '../engine/frame';
import { pitchRadius, STANDARD_PRESSURE_ANGLE, type Vec2 } from '../engine/gear';
import { wallsOf } from '../engine/housing';
import { innerTrains } from '../engine/inner';
import { hoopsOf, isOpen, type Outline, outlineOf } from '../engine/openframe';
import { circle, plateOutline } from '../engine/outline';
import { anglesOf, gearOf } from '../engine/parts/inner';
import { AT_START } from '../engine/parts/types';
import { cageOf, escapementSpec, senseOf } from '../engine/regulator';
import { along, axisOf } from '../engine/space';
import { hand, type Train } from '../engine/train';

/**
 * Closed solids for 3D printing, in real millimetres. Unlike the bodies on screen, which may overlap, every
 * edge here belongs to exactly two triangles.
 */
type Vec3 = [number, number, number];
type Ring = Vec3[];

const TAU = Math.PI * 2;
const STEPS = 96;

const turning = (loop: Vec2[], ccw: boolean): Vec2[] =>
  ShapeUtils.area(loop.map(([x, y]) => new Vector2(x, y))) > 0 === ccw ? loop : [...loop].reverse();
const at = (loop: Vec2[], z: number): Ring => loop.map(([x, y]) => [x, y, z]);

/** Triangles, three corners each. */
export class Solid {
  readonly corners: Vec3[] = [];

  private face(a: Vec3, b: Vec3, c: Vec3) {
    this.corners.push(a, b, c);
  }

  /** Wall between two loops with the same points. Outer loops run anticlockwise, holes clockwise. */
  wall(lower: Ring, upper: Ring) {
    lower.forEach((a, i) => {
      const j = (i + 1) % lower.length;
      const [b, c, d] = [lower[j], upper[j], upper[i]] as [Vec3, Vec3, Vec3];
      this.face(a, b, c);
      this.face(a, c, d);
    });
  }

  /** Flat face with holes. The loops run the same way as for the walls. */
  cap(outer: Ring, holes: Ring[], up: boolean) {
    const flat = (loop: Ring) => loop.map(([x, y]) => new Vector2(x, y));
    const loops = [outer, ...holes];
    const all = loops.flat();
    const add = ([i, j, k]: number[]) => {
      const [a, b, c] = [i, j, k].map((n) => all[n as number]) as [Vec3, Vec3, Vec3];
      if (up) this.face(a, b, c);
      else this.face(a, c, b);
    };
    // Edges that still need a triangle on their left, by where they start: first the whole outline.
    const open = new Map<number, Set<number>>();
    const toggle = (from: number, to: number) => {
      if (open.get(from)?.delete(to)) return;
      open.set(to, (open.get(to) ?? new Set()).add(from));
    };
    let first = 0;
    for (const loop of loops) {
      for (const i of loop.keys()) toggle(first + ((i + 1) % loop.length), first + i);
      first += loop.length;
    }
    const triangles = ShapeUtils.triangulateShape(flat(outer), holes.map(flat)) as [number, number, number][];
    // All run the same way round, but a very thin one does not show which.
    const turned = triangles.reduce((sum, t) => {
      const [a, b, c] = t.map((n) => all[n]) as [Vec3, Vec3, Vec3];
      return sum + (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    }, 0);
    for (const [i, j, k] of triangles) {
      const t: [number, number, number] = turned > 0 ? [i, j, k] : [i, k, j];
      add(t);
      toggle(t[0], t[1]);
      toggle(t[1], t[2]);
      toggle(t[2], t[0]);
    }
    // Triangles without area, where points lie on one line, are left out above. The walls do need them.
    for (const [start, ends] of open)
      while (ends.size > 0) {
        const path = [start];
        for (let from = start; ; ) {
          const [to] = open.get(from) ?? [];
          if (to === undefined) break;
          open.get(from)?.delete(to);
          if (to === start) break;
          path.push(to);
          from = to;
        }
        for (let n = 2; n < path.length; n++) add([start, path[n - 1] as number, path[n] as number]);
      }
  }

  /** Straight body with holes through it. */
  prism(outer: Vec2[], holes: Vec2[][], z0: number, z1: number) {
    const edge = turning(outer, true);
    const inner = holes.map((h) => turning(h, false));
    for (const loop of [edge, ...inner]) this.wall(at(loop, z0), at(loop, z1));
    for (const [z, up] of [
      [z0, false],
      [z1, true],
    ] as const)
      this.cap(
        at(edge, z),
        inner.map((h) => at(h, z)),
        up,
      );
    return this;
  }

  /** Adds another solid, moved to its place. */
  add(other: Solid, place: (p: Vec3) => Vec3) {
    for (const corner of other.corners) this.corners.push(place(corner));
    return this;
  }
}

/** Slanted teeth turn a little further with every step up. */
function slanted(gear: GearPart, teeth: Vec2[]): Ring[] {
  const turn = (gear.width * Math.tan(((gear.helix ?? 0) * Math.PI) / 180)) / pitchRadius(gear);
  const steps = turn === 0 ? 1 : Math.max(4, Math.ceil(Math.abs(turn) / 0.05));
  return Array.from({ length: steps + 1 }, (_, i): Ring => {
    const t = i / steps - 0.5;
    const [c, s] = [Math.cos(t * turn), Math.sin(t * turn)];
    return teeth.map(([x, y]) => [x * c - y * s, x * s + y * c, t * gear.width]);
  });
}

/** A gear as one body, its middle at zero and its arbor along z. */
export function gearSolid(gear: GearPart, arborRadius: number): Solid {
  const solid = new Solid();
  const body = bodyOf(gear, arborRadius);
  const { half, web, rim, hub, bore } = body;
  const hole = turning(circle(bore || 1, STEPS), false);
  if (gear.type === 'internal') {
    const [inside] = body.windows;
    if (!gear.helix || !inside) return solid.prism(body.teeth, body.windows, -half, half);
    const outer = turning(body.teeth, true);
    const rings = slanted(gear, turning(inside, false));
    solid.wall(at(outer, -half), at(outer, half));
    for (const [i, upper] of rings.entries()) if (i > 0) solid.wall(rings[i - 1] as Ring, upper);
    solid.cap(at(outer, -half), [rings[0] as Ring], false);
    solid.cap(at(outer, half), [rings.at(-1) as Ring], true);
    return solid;
  }
  if (gear.type === 'worm') return wormSolid(solid, gear, hole);
  const teeth = turning(body.teeth, true);

  if (gear.type === 'bevel') {
    const { height, small, back, deep } = coneOf(gear);
    const boss = circle(back, STEPS);
    const far = teeth.map(([x, y]): Vec2 => [x * small, y * small]);
    solid.wall(at(teeth, 0), at(far, height));
    solid.cap(at(far, height), [at(hole, height)], true);
    solid.cap(at(teeth, 0), [at(turning(boss, false), 0)], false);
    solid.wall(at(boss, -deep), at(boss, 0));
    solid.cap(at(boss, -deep), [at(hole, -deep)], false);
    solid.wall(at(hole, -deep), at(hole, height));
    if (gear.facing !== -1) return solid;
    // Turned over, not mirrored, so that its faces still look outwards.
    return new Solid().add(solid, ([x, y, z]) => [x, -y, -z]);
  }

  const levels = slanted(gear, teeth);
  const steps = levels.length - 1;
  for (const [i, upper] of levels.entries()) if (i > 0) solid.wall(levels[i - 1] as Ring, upper);
  const [low, high] = [levels[0] as Ring, levels[steps] as Ring];
  solid.wall(at(hole, -half), at(hole, half));
  if (rim === 0) {
    solid.cap(low, [at(hole, -half)], false);
    solid.cap(high, [at(hole, half)], true);
    return solid;
  }
  const [inside, middle] = [circle(rim, STEPS), circle(hub, STEPS)];
  const [insideHole, middleHole] = [turning(inside, false), turning(middle, false)];
  const windows = body.windows.map((w) => turning(w, false));
  for (const w of windows) solid.wall(at(w, -web), at(w, web));
  for (const [side, teethRing] of [
    [1, high],
    [-1, low],
  ] as const) {
    const up = side === 1;
    const [z, step] = [side * half, side * web];
    solid.cap(teethRing, [at(insideHole, z)], up);
    solid.cap(at(inside, step), [at(middleHole, step), ...windows.map((w) => at(w, step))], up);
    solid.cap(at(middle, z), [at(hole, z)], up);
    solid.wall(at(insideHole, Math.min(z, step)), at(insideHole, Math.max(z, step)));
    solid.wall(at(middle, Math.min(z, step)), at(middle, Math.max(z, step)));
  }
  return solid;
}

/** A screw with a hole through it. The thread dies away at both ends. */
function wormSolid(solid: Solid, gear: GearPart, hole: Vec2[]): Solid {
  const [radius, m] = [wormRadius(gear), gear.module];
  const lead = Math.PI * m;
  const up = Math.max(40, Math.round((gear.width / lead) * 22));
  const levels = Array.from({ length: up + 1 }, (_, k): Ring => {
    const z = (k / up - 0.5) * gear.width;
    const end = Math.min(1, (gear.width / 2 - Math.abs(z)) / (0.6 * m) + 0.2);
    return Array.from({ length: STEPS }, (_, i): Vec3 => {
      const a = (i / STEPS) * TAU;
      const t = z / lead - (hand(gear) * gear.teeth * a) / TAU;
      const rise = Math.min(1, Math.max(0, (0.38 - Math.abs(t - Math.round(t))) / 0.26));
      const r = radius - 1.2 * m + 2.2 * m * rise * Math.max(0, end);
      return [r * Math.cos(a), r * Math.sin(a), z];
    });
  });
  for (const [i, upper] of levels.entries()) if (i > 0) solid.wall(levels[i - 1] as Ring, upper);
  const half = gear.width / 2;
  solid.cap(levels[0] as Ring, [at(hole, -half)], false);
  solid.cap(levels[up] as Ring, [at(hole, half)], true);
  solid.wall(at(hole, -half), at(hole, half));
  return solid;
}

/** A plate or bridge with its bearing holes, its underside at zero. */
export const plateSolid = (
  plate: Plate,
  staffs: Staff[],
  { outer, holes }: Outline = { outer: plateOutline(plate), holes: [] },
): Solid =>
  new Solid().prism(
    outer,
    [
      ...holesOf(plate, staffs).map((h) => circle(h.r, 48).map(([x, y]): Vec2 => [x + h.x, y + h.y])),
      ...holes,
    ],
    0,
    plate.thickness,
  );

/** All plates, arbors and gears in their places. Heights are those of the design. */
export function designSolid(design: Design, train: Train): Solid {
  const all = new Solid();
  const staffs = staffsOf(design);
  for (const p of design.plates)
    all.add(plateSolid(p, staffs, outlineOf(design, p)), ([x, y, z]) => [x + p.x, y + p.y, z + p.z]);
  // Posts and rods are a part of an open frame, which would fall apart without them.
  const open = new Set(design.plates.filter(isOpen).map((p) => p.id));
  const posts = [
    ...pillarsOf(design).filter((p) => open.has(p.plateId)),
    ...hoopsOf(design).flatMap(({ rods, rod: r, from, to }) => rods.map((p) => ({ ...p, r, from, to }))),
  ];
  for (const p of posts)
    all.add(new Solid().prism(circle(p.r, 48), [], p.from, p.to), ([x, y, z]) => [x + p.x, y + p.y, z]);
  const stand = standOf(design);
  if (stand) {
    const { base, left, right, bottom, top, back, front, legs, leg, foot, z: deep, board } = stand;
    const slab: Vec2[] = [
      [left, bottom],
      [right, bottom],
      [right, top],
      [left, top],
    ];
    if (base.round)
      all.add(new Solid().prism(circle((right - left) / 2, STEPS), [], bottom, top), ([x, y, z]) => [
        (left + right) / 2 + x,
        z,
        (back + front) / 2 - y,
      ]);
    else all.prism(slab, [], back, front);
    if (board) {
      all.prism(boardOutline(board, top), [], board.back, board.front);
      const to = mainPlate(design)?.z ?? 0;
      for (const p of board.posts)
        all.add(new Solid().prism(circle(board.post, 48), [], board.front, to), ([x, y, z]) => [
          x + p.x,
          y + p.y,
          z,
        ]);
    }
    for (const l of legs)
      for (const [r, high] of [
        [leg, l.y - top],
        [foot.radius, foot.height],
      ] as const)
        all.add(new Solid().prism(circle(r, 48), [], 0, high), ([x, y, z]) => [l.x + x, top + z, deep - y]);
  }
  const shell = caseOf(design);
  if (shell) {
    const { low, high, middle } = shell;
    // The strap is of leather, so it is left out. What sits on the ring is a third as thick.
    for (const { loops } of shapesOf(shell, hasCrown(design)).filter((s) => s.what === 'metal')) {
      const [edge = [], ...holes] = loops;
      const ring = holes.length > 0 && edge.length > 64;
      const half = ((high - low) / 2) * (ring ? 1 : 1 / 3);
      all.prism(edge, holes, middle - half, middle + half);
    }
  }
  const walls = wallsOf(design);
  if (walls) {
    const { plate, outer, inner, low, high } = walls;
    all.add(new Solid().prism(outer, [inner], low, high), ([x, y, z]) => [x + plate.x, y + plate.y, z]);
  }
  for (const arbor of design.arbors) {
    const staff = staffs.find((s) => s.id === arbor.id);
    const span = arbor.lying ? lyingSpan(design, arbor) : staff;
    if (!span || span.to <= span.from) continue;
    const host = arbor.on ? design.arbors.find((a) => a.id === arbor.on) : undefined;
    const holes = host && host.diameter < arbor.diameter ? [circle(host.diameter / 2, 48)] : [];
    // Two arbors in line turn on their own, so they do not grow together where one ends at the other.
    const next = !arbor.lying && staffs.some((s) => sameSpot(s, arbor) && Math.abs(s.from - span.to) < 1e-6);
    const end = next ? span.to - Math.min(arbor.diameter * 0.02, (span.to - span.from) / 4) : span.to;
    place(arbor.id, 0, 0, new Solid().prism(circle(arbor.diameter / 2, 48), holes, span.from, end));
  }
  for (const part of design.parts) {
    const turn = train.nodes.get(part.arborId)?.phase ?? 0;
    const bore = boreOf(design, part.arborId);
    if (part.kind === 'gear') place(part.arborId, part.at, turn, gearSolid(part, bore));
    else if (part.kind === 'escapement') {
      const spec = escapementSpec(part);
      const way = train.ratio(part.arborId) * senseOf(design, train) < 0 ? -1 : 1;
      const wheel = new Solid().prism(
        escapeWheelOutline(spec, way),
        [circle(Math.min(bore, part.radius * 0.6), 48)],
        -part.width / 2,
        part.width / 2,
      );
      place(part.arborId, part.at, wheelAngle(spec, 0, way), wheel, cageOf(part)?.wheel);
    } else if (part.kind === 'planetary') {
      const { sun, ring, planets, orbit, out } = planetsOf(train, part);
      const pin = planetPin(part);
      const wheel = (teeth: number, type: GearPart['type'], hole: number) =>
        gearSolid(
          {
            ...{ kind: 'gear', id: '', name: '', arborId: '', at: 0, spokes: 0, material: 'steel' },
            ...{
              type,
              teeth,
              module: part.module,
              width: part.width,
              pressureAngle: STANDARD_PRESSURE_ANGLE,
            },
          },
          hole,
        );
      place(part.arborId, part.at, sun, wheel(part.sun, 'spur', bore));
      place(part.arborId, part.at, ring, wheel(ringOfPlanetary(part), 'internal', 0));
      for (const p of planets) {
        place(part.arborId, part.at, p.turn, wheel(part.planet, 'spur', pin), p);
        const axle = new Solid().prism(circle(pin, 48), [], -part.width / 2, part.width * 0.6);
        place(part.arborId, part.at, 0, axle, p);
      }
      const carrier = new Solid().prism(
        circle(orbit + pin * 2.4, STEPS),
        [circle(boreOf(design, part.outId), 48)],
        part.width * 0.6,
        part.width * 0.85,
      );
      place(part.arborId, part.at, out, carrier);
    } else if (!isBought(part)) {
      // It can reach another arbor, so it stands as drawn.
      for (const { outline, holes, low, high } of bodiesOf(design, part))
        place(part.arborId, 0, 0, new Solid().prism(outline, holes, low, high));
    }
  }
  for (const inner of innerTrains(design).values()) {
    const turns = anglesOf(inner, AT_START, (body) => train.nodes.get(body)?.phase ?? 0);
    for (const c of inner.cogs) {
      const [cos, sin] = [Math.cos(turns[c.name] ?? 0), Math.sin(turns[c.name] ?? 0)];
      const turn = ([x, y, z]: Vec3): Vec3 => [c.x + x * cos - y * sin, c.y + x * sin + y * cos, c.at + z];
      all.add(gearSolid(gearOf(c), c.bore), turn);
    }
    for (const p of inner.pins)
      all.add(new Solid().prism(circle(p.radius, 48), [], p.low, p.high), ([x, y, z]) => [
        x + p.x,
        y + p.y,
        z,
      ]);
  }
  return all;

  /** Puts a solid on an arbor, at a distance along it and turned around it. */
  function place(arborId: string, far: number, turn: number, solid: Solid, shift = { x: 0, y: 0 }) {
    const arbor = design.arbors.find((a) => a.id === arborId);
    if (!arbor) return;
    const axis = axisOf(arbor);
    const o = along(axis, far);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    all.add(solid, ([px, py, pz]) => {
      const [x, y] = [px * c - py * s + shift.x, px * s + py * c + shift.y];
      return [0, 1, 2].map(
        (i) =>
          (o[i] as number) +
          (axis.u[i] as number) * x +
          (axis.v[i] as number) * y +
          (axis.d[i] as number) * pz,
      ) as Vec3;
    });
  }
}

/** Binary STL, one unit for each millimetre. */
export function toStl({ corners }: Solid, title: string): Uint8Array<ArrayBuffer> {
  const count = corners.length / 3;
  const bytes = new Uint8Array(84 + count * 50);
  const view = new DataView(bytes.buffer);
  const head = `Chronomech, mm: ${title}`.replace(/[^\x20-\x7e]/g, '?').slice(0, 79);
  bytes.set(new TextEncoder().encode(head));
  view.setUint32(80, count, true);
  for (let i = 0; i < count; i++) {
    const [a, b, c] = corners.slice(i * 3, i * 3 + 3) as [Vec3, Vec3, Vec3];
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const size = Math.hypot(...normal) || 1;
    const numbers = [...normal.map((v) => v / size), ...a, ...b, ...c];
    for (const [k, v] of numbers.entries()) view.setFloat32(84 + i * 50 + k * 4, v, true);
  }
  return bytes;
}

/** Density of a printed copy says little, but its volume tells how much material it takes, mm³. */
export const volumeOfSolid = ({ corners }: Solid) => {
  let sum = 0;
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = corners.slice(i, i + 3) as [Vec3, Vec3, Vec3];
    sum +=
      a[0] * (b[1] * c[2] - b[2] * c[1]) +
      a[1] * (b[2] * c[0] - b[0] * c[2]) +
      a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return sum / 6;
};

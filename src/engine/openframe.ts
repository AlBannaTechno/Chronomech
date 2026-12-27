import { boardPosts } from './base';
import { caseOf } from './case';
import { cornersOf, type Pillar, pillarsOf } from './compose';
import { type Design, KITS, type PlanetaryPart, type Plate, type Point, reach, sameSpot } from './design';
import { blocksOf, discsOf, mainPlate, solidPlates, staffsOf, top } from './frame';
import type { Vec2 } from './gear';
import { innerOf } from './inner';
import { type Bit, distanceTo, merged } from './merge';
import { circle, plateDistance, plateOutline, plateReach, windowsOf } from './outline';
import { specOf } from './parts';
import { offCentre } from './parts/hand';
import { escapementPoints } from './regulator';
import { solidsOf } from './solids';
import { along, axisOf } from './space';

/**
 * A plate that is built as an open frame: bars run from one bearing to the next, and to the posts. It holds the
 * same arbors as a solid plate of the same shape, so one can be turned into the other at any time. Nobody draws
 * the bars. They follow from what the frame has to hold. A bridge is turned into slim arms in the same way, and
 * a dial into a ring.
 */
export const isOpen = (plate: Plate) => plate.open === true;

/** Width of its bars, or of the ring of a dial, mm. */
export function armOf(design: Design, plate: Plate): number {
  const tidy = (v: number) => Number(v.toPrecision(2));
  if (plate.arm !== undefined) return plate.arm;
  if (plate.role === 'dial') return tidy(plateReach(plate) * 0.18);
  if (plate.shape.type === 'bridge') return tidy(plate.shape.radius * 0.6);
  // One that lies on top carries less, and hides less when it is slim.
  const main = plate.id === mainPlate(design)?.id;
  return tidy(KITS[design.kind].bridge.radius * (main ? 0.6 : 0.34));
}

/** Radius of the posts that carry a plate, mm. */
export const postRadius = (design: Design, plate: Plate) =>
  KITS[design.kind].bridge.radius * (!isOpen(plate) ? 0.5 : plate.role === 'bridge' ? 0.28 : 0.16);

export interface Outline {
  /** Counted from the plate's own x and y. */
  outer: Vec2[];
  holes: Vec2[][];
}

/** The edge of a plate as it is made, and the openings in it. Holes for arbors are not among them. */
export function outlineOf(design: Design, plate: Plate): Outline {
  return isOpen(plate)
    ? barsOf(design, plate)
    : { outer: plateOutline(plate), holes: windowsOf(design, plate) };
}

// ---------------------------------------------------------------- dials

/** How a dial shows the hours. */
export const marksOf = (design: Design, dial: Plate) =>
  dial.marks ?? (design.kind === 'watch' ? 'bars' : 'roman');

/** The opening of a dial, mm. Zero for one that is closed. */
export const openingOf = (design: Design, dial: Plate) =>
  isOpen(dial) ? Math.max(0, plateReach(dial) - armOf(design, dial)) : 0;

/** Room that the scale of a small hand takes, as a share of its length, and where the middle of it is left open. */
export const SCALE = { outer: 1.16, inner: 0.62 };

/** Rings of their own that small hands have in the opening of a dial, each with a strut to the large ring. */
function smallRings(design: Design, dial: Plate): Bit[] {
  const [reach, arm] = [plateReach(dial), armOf(design, dial)];
  return design.parts.flatMap((p): Bit[] => {
    const arbor = design.arbors.find((a) => a.id === p.arborId);
    if (p.kind !== 'hand' || !arbor || !offCentre(design, p)) return [];
    const at = { x: arbor.x - dial.x, y: arbor.y - dial.y };
    const off = Math.hypot(at.x, at.y);
    const [r, inner] = [p.length * SCALE.outer * 1.02, p.length * SCALE.inner * 0.98];
    const out = (d: number) => ({ x: (at.x / off) * d, y: (at.y / off) * d });
    const from = out(off + (r + inner) / 2);
    return [
      { type: 'ring', at, r, inner },
      { type: 'bar', a: from, b: out(reach - arm / 2), r: (r - inner) * 0.3 },
    ];
  });
}

/** Thin feet under an open dial, down to the plate behind it. In a case it needs none, because that holds it. */
export function dialFeet(design: Design): Pillar[] {
  return design.plates.flatMap((dial) => {
    if (dial.role !== 'dial' || !isOpen(dial) || caseOf(design)?.holds === dial.id) return [];
    const r = KITS[design.kind].bridge.radius * 0.14;
    const middle = plateReach(dial) - armOf(design, dial) / 2;
    const under = solidPlates(design)
      .filter((p) => p.role === 'plate')
      .sort((a, b) => Math.abs(a.z - dial.z) - Math.abs(b.z - dial.z));
    const discs = discsOf(design);
    const foot = (degrees: number): Pillar | null => {
      const a = (degrees * Math.PI) / 180;
      // As far out as the plate goes, but still under the ring.
      for (const out of [middle, middle - armOf(design, dial) * 0.3]) {
        const at = { x: dial.x + out * Math.cos(a), y: dial.y + out * Math.sin(a) };
        const plate = under.find((p) => plateDistance(p, at) < -r);
        if (!plate) continue;
        const [from, to] = plate.z < dial.z ? [top(plate), dial.z] : [top(dial), plate.z];
        const hit = discs.some(
          (d) => d.high > from && d.low < to && Math.hypot(d.x - at.x, d.y - at.y) < d.radius + r,
        );
        if (!hit) return { ...at, plateId: dial.id, on: plate.id, from, to, r };
      }
      return null;
    };
    return [90, 210, 330].flatMap((way) => {
      for (const turn of [15, -15, 0, 30, -30, 45, -45, 55, -55]) {
        const found = foot(way + turn);
        if (found) return [found];
      }
      return [];
    });
  });
}

// ---------------------------------------------------------------- posts

const posts = new WeakMap<Design, Map<string, Point[]>>();

/** Where the posts under an open frame stand: three of them, each on the first clear spot outwards. */
export function postsOf(design: Design, plate: Plate): Point[] {
  const known = posts.get(design) ?? new Map<string, Point[]>();
  posts.set(design, known);
  const found = known.get(plate.id) ?? findPosts(design, plate);
  known.set(plate.id, found);
  return found;
}

function findPosts(design: Design, plate: Plate): Point[] {
  const base = mainPlate(design);
  const kit = KITS[design.kind];
  const r = postRadius(design, plate);
  const air = r + kit.gap * 0.75;
  const low = base ? top(base) : 0;
  const between = (s: { low: number; high: number }) => s.high > low && s.low < plate.z;
  const around = [
    ...discsOf(design).filter(between),
    ...staffsOf(design).map((s) => ({ x: s.x, y: s.y, radius: s.diameter / 2 })),
  ].filter((d) => plateDistance(plate, d) < d.radius);
  if (!base || around.length === 0) return cornersOf(plate);
  const flat = solidsOf(design).filter((s) => {
    const wide = Math.max(...s.wide);
    return s.lying && between({ low: s.axis.o[2] - wide, high: s.axis.o[2] + wide });
  });
  const others = design.plates.filter((p) => p.id !== plate.id && p.id !== base.id && between(slab(p)));
  const clear = (p: Point) =>
    around.every((d) => Math.hypot(d.x - p.x, d.y - p.y) > d.radius + air) &&
    others.every((o) => plateDistance(o, p) > air) &&
    flat.every((s) => {
      const [dx, dy] = [p.x - s.axis.o[0], p.y - s.axis.o[1]];
      const t = dx * s.axis.d[0] + dy * s.axis.d[1];
      const off = Math.abs(dy * s.axis.d[0] - dx * s.axis.d[1]);
      return t < s.low - air || t > s.high + air || off > Math.max(...s.wide) + air;
    });
  const within = (p: Point) => plateDistance(plate, p) < -air && plateDistance(base, p) < -air;
  const box = {
    left: Math.min(...around.map((d) => d.x - d.radius)),
    right: Math.max(...around.map((d) => d.x + d.radius)),
    bottom: Math.min(...around.map((d) => d.y - d.radius)),
    top: Math.max(...around.map((d) => d.y + d.radius)),
  };
  const centre = { x: (box.left + box.right) / 2, y: (box.bottom + box.top) / 2 };
  const middle = plateDistance(plate, centre) < 0 ? centre : { x: plate.x, y: plate.y };
  const step = kit.bridge.radius * 0.14;
  const far = Math.hypot(box.right - box.left, box.top - box.bottom);
  const out = (degrees: number): Point | null => {
    const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    for (let d = kit.bridge.radius; d < far; d += step) {
      const p = { x: middle.x + c * d, y: middle.y + s * d };
      if (!within(p)) return null;
      if (clear(p)) return p;
    }
    return null;
  };
  // Left over the middle, right over it and below it, or as close to that as there is room.
  const spots: Point[] = [];
  for (const way of [130, 45, 265])
    for (const turn of [0, 8, -8, 16, -16, 24, -24, 32, -32, 40, -40]) {
      const p = out(way + turn);
      if (!p || spots.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < kit.bridge.radius * 2)) continue;
      spots.push({ x: Number(p.x.toFixed(4)), y: Number(p.y.toFixed(4)) });
      break;
    }
  if (spots.length > 2) return spots;
  // No room between the wheels. At the corners there is, or a solid plate could not stand there either.
  const corners = cornersOf(plate).filter(clear);
  return corners.length + spots.length > 1 ? [...spots, ...corners] : cornersOf(plate);
}

/** Wheels that a post runs into, because there was no clear spot for it within the frame. */
export function postClashes(design: Design): { id: string; plateId: string }[] {
  const open = new Set(design.plates.filter((p) => p.role === 'plate' && isOpen(p)).map((p) => p.id));
  if (open.size === 0) return [];
  const discs = discsOf(design);
  return pillarsOf(design)
    .filter((p) => open.has(p.plateId))
    .flatMap(({ x, y, r, from, to, plateId }) =>
      discs
        .filter((d) => d.high > from && d.low < to && Math.hypot(d.x - x, d.y - y) < d.radius + r)
        .map((d) => ({ id: d.partId, plateId })),
    );
}

const slab = (p: Plate) => ({ low: p.z, high: top(p) });

// ---------------------------------------------------------------- hoops

/** A hoop of a frame that holds the ring of a planetary stage, with three rods through both. */
export interface Hoop extends Point {
  plateId: string;
  radius: number;
  inner: number;
  /** Circle that the rods stand on, their radius, and their ends. */
  rods: Point[];
  rod: number;
  from: number;
  to: number;
}

const ringed = (design: Design) =>
  design.parts.filter((p): p is PlanetaryPart => {
    const arbor = design.arbors.find((a) => a.id === p.arborId);
    return p.kind === 'planetary' && p.ringId === undefined && arbor !== undefined && !arbor.lying;
  });

/** Every hoop of a design. Stages of one size in one line share a hoop, on the open frame that is next to them. */
export function hoopsOf(design: Design): Hoop[] {
  const solid = design.plates.filter((p) => p.role === 'plate').sort((a, b) => a.z - b.z);
  if (!solid.some(isOpen)) return [];
  const groups: { at: Point; radius: number; stages: PlanetaryPart[] }[] = [];
  for (const part of ringed(design)) {
    const at = design.arbors.find((a) => a.id === part.arborId) as Point;
    const radius = reach(part);
    const same = groups.find((g) => sameSpot(g.at, at) && Math.abs(g.radius - radius) < 1e-3);
    if (same) same.stages.push(part);
    else groups.push({ at, radius, stages: [part] });
  }
  return groups.flatMap(({ at, radius, stages }): Hoop[] => {
    const m = Math.min(...stages.map((p) => p.module));
    const low = Math.min(...stages.map((p) => p.at - p.width / 2));
    const high = Math.max(...stages.map((p) => p.at + p.width / 2));
    const away = (p: Plate) => (p.z > (low + high) / 2 ? p.z - high : low - top(p));
    // The lower one where both are as near, or nearly so.
    const near = solid.filter((p) => plateDistance(p, at) < 0);
    const least = Math.min(...near.map(away));
    const plate = near.find((p) => away(p) < least + KITS[design.kind].gap * 4);
    if (!plate || !isOpen(plate)) return [];
    // The rods go through the metal around the teeth.
    const circle = radius - 1.05 * m;
    const over = plate.z > (low + high) / 2;
    return [
      {
        ...{ plateId: plate.id, x: at.x, y: at.y, radius },
        inner: radius - Math.max(2.1 * m, armOf(design, plate) * 0.5),
        rods: [90, 210, 330].map((a) => ({
          x: at.x + circle * Math.cos((a * Math.PI) / 180),
          y: at.y + circle * Math.sin((a * Math.PI) / 180),
        })),
        rod: 0.8 * m,
        from: over ? low - m * 0.5 : plate.z,
        to: over ? top(plate) : high + m * 0.5,
      },
    ];
  });
}

// ---------------------------------------------------------------- bars

interface Hold extends Point {
  r: number;
}

/** What a frame has to reach: the arbors that turn in it, and whatever stands on it. */
function holdsOf(design: Design, plate: Plate): Hold[] {
  const arm = armOf(design, plate);
  const list: Hold[] = [];
  const add = ({ x, y }: Point, r: number) => {
    if (plateDistance(plate, { x, y }) > 0) return;
    const known = list.find((h) => sameSpot(h, { x, y }));
    if (known) known.r = Math.max(known.r, r);
    else list.push({ x, y, r });
  };
  const small = design.kind === 'watch';
  for (const s of staffsOf(design)) {
    const held = s.bearings.some((b) => b.id === plate.id);
    const through = s.hold === 'sleeve' && s.from < top(plate) && s.to > plate.z;
    if (!held && !through) continue;
    // Room for the bearing around the arbor, and metal around that.
    const seat = s.diameter * (small ? 1.25 : design.kind === 'machine' ? 1 : 0.8);
    add(s, Math.max(arm, seat + arm * 0.3));
  }
  const main = plate.id === mainPlate(design)?.id;
  for (const a of design.arbors) {
    if (!main || !a.lying) continue;
    for (const at of blocksOf(design, a)) {
      const [x, y] = along(axisOf(a), at);
      add({ x, y }, Math.max(arm, a.diameter * 1.25));
    }
  }
  for (const part of design.parts) {
    const arbor = design.arbors.find((a) => a.id === part.arborId);
    if (!arbor) continue;
    if (part.kind === 'escapement' && part.type === 'deadbeat') {
      const { lever } = escapementPoints(part);
      add({ x: arbor.x + lever.x, y: arbor.y + lever.y }, arm);
    }
    for (const pin of innerOf(design, part.id)?.pins ?? [])
      if (pin.low < top(plate) && pin.high > plate.z) add(pin, Math.max(arm * 0.62, pin.radius * 2));
    // An engine or a governor stands on the frame beside its arbor.
    if (main)
      for (const body of specOf(part).still?.(part, arbor, design) ?? [])
        for (const end of [body.low, body.high]) {
          const [x, y] = along(body.axis, end);
          add({ x, y }, Math.max(arm, Math.min(body.wide[0], body.wide[1]) * 0.6));
        }
  }
  return list;
}

/** Pairs that join all points in the shortest way. */
function shortest(points: Point[]): [Point, Point][] {
  const [first, ...rest] = points;
  if (!first) return [];
  const [inside, pairs] = [[first], [] as [Point, Point][]];
  while (rest.length > 0) {
    let best: { from: Point; at: number; d: number } | undefined;
    for (const from of inside)
      for (const [at, to] of rest.entries()) {
        const d = Math.hypot(from.x - to.x, from.y - to.y);
        if (!best || d < best.d - 1e-9) best = { from, at, d };
      }
    if (!best) break;
    const [to] = rest.splice(best.at, 1) as [Point];
    pairs.push([best.from, to]);
    inside.push(to);
  }
  return pairs;
}

const nearest = (to: Point, all: Point[], count: number) =>
  [...all]
    .sort((a, b) => Math.hypot(a.x - to.x, a.y - to.y) - Math.hypot(b.x - to.x, b.y - to.y))
    .slice(0, count);

/** The bars that a frame is made of, before they are joined into one piece. Counted from the plate's own spot. */
function bitsOf(design: Design, plate: Plate): Bit[] {
  const arm = armOf(design, plate);
  if (plate.role === 'dial') {
    const r = plateReach(plate);
    return [{ type: 'ring', at: { x: 0, y: 0 }, r, inner: r - arm }, ...smallRings(design, plate)];
  }
  const [half, slim] = [arm / 2, arm * 0.31];
  const holds = holdsOf(design, plate);
  const main = plate.id === mainPlate(design)?.id;
  // In a case it needs an edge all round, to sit in it.
  const cased = main ? caseOf(design) : null;
  const feet = [
    ...pillarsOf(design).filter((p) => p.plateId === plate.id || p.on === plate.id),
    ...(main ? boardPosts(design).map((p) => ({ ...p, r: 0 })) : []),
  ]
    .map((p) => ({ x: p.x, y: p.y, r: Math.max(p.r * 1.7, arm * 0.62) }))
    .filter((p) => plateDistance(plate, p) < 0);
  const hoops = hoopsOf(design).filter((h) => h.plateId === plate.id);
  const bits: Bit[] = [];
  const from = ({ x, y }: Point): Point => ({
    x: Number((x - plate.x).toFixed(4)),
    y: Number((y - plate.y).toFixed(4)),
  });
  const bar = (a: Point, b: Point, r: number) => bits.push({ type: 'bar', a: from(a), b: from(b), r });

  if (plate.role === 'bridge') {
    for (const [a, b] of shortest(holds)) bar(a, b, half);
    for (const p of feet) for (const to of nearest(p, holds, 1)) bar(p, to, half);
    for (const p of [...holds, ...feet]) bits.push({ type: 'disc', at: from(p), r: p.r });
    return bits;
  }
  // With next to nothing to hold it is a rim, as large as it was drawn.
  const [lone] = holds;
  if (holds.length === 0 || (holds.length === 1 && feet.length < 2 && hoops.length === 0)) {
    const rim = plateOutline(plate).map(([x, y]): Vec2 => {
      const long = Math.hypot(x, y) || 1;
      return [x * (1 - (half * 1.4) / long), y * (1 - (half * 1.4) / long)];
    });
    bits.push({ type: 'band', loop: rim, r: half });
    const ends = (p: Point) =>
      nearest(
        { x: p.x - plate.x, y: p.y - plate.y },
        rim.map(([x, y]) => ({ x, y })),
        1,
      )[0] as Point;
    for (const p of feet) bits.push({ type: 'bar', a: from(p), b: ends(p), r: slim });
    if (lone)
      for (const turn of [90, 210, 330]) {
        const way = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)] as const;
        let d = 0;
        while (plateDistance(plate, { x: lone.x + way[0] * d, y: lone.y + way[1] * d }) < -half)
          d += half / 2;
        bar(lone, { x: lone.x + way[0] * d, y: lone.y + way[1] * d }, slim);
      }
  } else {
    for (const [a, b] of shortest(holds)) bar(a, b, half);
    for (const p of feet) for (const to of nearest(p, holds, 2)) bar(p, to, slim);
    if (cased) {
      const rim = plateOutline(plate).map(([x, y]): Vec2 => {
        const long = Math.hypot(x, y) || 1;
        return [x * (1 - half / long), y * (1 - half / long)];
      });
      bits.push({ type: 'band', loop: rim, r: half });
      const edge = rim.map(([x, y]) => ({ x: x + plate.x, y: y + plate.y }));
      for (const p of holds.filter((h) => plateDistance(plate, h) > -plateReach(plate) * 0.75))
        bar(p, nearest(p, edge, 1)[0] as Point, slim);
    }
  }
  for (const h of hoops) {
    bits.push({ type: 'ring', at: from(h), r: h.radius, inner: h.inner });
    for (const p of h.rods) bar(h, p, slim);
  }
  for (const p of [...holds, ...feet]) bits.push({ type: 'disc', at: from(p), r: p.r });
  return bits;
}

/** The last frames that were worked out. While something is dragged, most of them stay as they are. */
const shapes = new Map<string, Outline>();
const KEPT = 40;
const outlines = new WeakMap<Design, Map<string, Outline>>();

function barsOf(design: Design, plate: Plate): Outline {
  const own = outlines.get(design) ?? new Map<string, Outline>();
  outlines.set(design, own);
  const known = own.get(plate.id);
  if (known) return known;
  const bits = bitsOf(design, plate);
  const key = JSON.stringify(bits);
  const [only] = bits.length === 1 ? bits : [];
  const made =
    shapes.get(key) ??
    (only?.type === 'ring'
      ? { outer: circle(only.r, 200), holes: [circle(only.inner, 200)] }
      : merged(bits, armOf(design, plate) * (plate.role === 'dial' ? 0.2 : 0.7)));
  shapes.delete(key);
  shapes.set(key, made);
  for (const old of shapes.keys()) {
    if (shapes.size <= KEPT) break;
    shapes.delete(old);
  }
  own.set(plate.id, made);
  return made;
}

/** Distance from a point to the metal of a plate or a frame. Negative on it. */
export function bodyDistance(design: Design, plate: Plate, at: Point): number {
  if (!isOpen(plate)) return plateDistance(plate, at);
  const { outer, holes } = barsOf(design, plate);
  const [x, y] = [at.x - plate.x, at.y - plate.y];
  const loops = [outer, ...holes];
  const edge = Math.min(...loops.map((loop) => distanceTo({ type: 'band', loop, r: 0 }, x, y)));
  // In an opening it is inside of two loops, and outside of the frame inside of none.
  return loops.filter((loop) => isInside(loop, x, y)).length === 1 ? -edge : edge;
}

function isInside(loop: Vec2[], x: number, y: number): boolean {
  let inside = false;
  let [px, py] = loop.at(-1) ?? [0, 0];
  for (const [qx, qy] of loop) {
    if (qy > y !== py > y && x < ((px - qx) * (y - qy)) / (py - qy) + qx) inside = !inside;
    [px, py] = [qx, qy];
  }
  return inside;
}

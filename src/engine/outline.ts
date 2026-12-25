import type { Design, Plate, Point } from './design';
import type { Vec2 } from './gear';
import { specOf } from './parts';

const TAU = Math.PI * 2;

/** Closed outlines, as points in millimetres. */
export const circle = (radius: number, segments = 128): Vec2[] =>
  Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * TAU;
    return [radius * Math.cos(a), radius * Math.sin(a)];
  });

/** Evenly spaced windows between two radii, leaving curved spokes of constant width. */
export function spokeWindows(inner: number, outer: number, count: number, spoke: number, sweep: number) {
  const mid = (inner + outer) / 2;
  const half = (outer - inner) / 2;
  return Array.from({ length: count }, (_, n) =>
    Array.from({ length: 72 }, (_, i): Vec2 => {
      const a = (i / 72) * TAU;
      // A superellipse gives rounded corners without separate fillet arcs.
      const soften = (v: number) => Math.sign(v) * Math.abs(v) ** 0.36;
      const r = mid + half * soften(Math.sin(a));
      const halfAngle = Math.PI / count - spoke / (2 * r);
      const angle = (n * TAU) / count + soften(Math.cos(a)) * halfAngle + (sweep * (r - mid)) / half;
      return [r * Math.cos(angle), r * Math.sin(angle)];
    }),
  );
}

/** A slab with rounded ends around a line between two points. */
export function capsule(ax: number, ay: number, bx: number, by: number, radius: number): Vec2[] {
  const heading = Math.atan2(by - ay, bx - ax);
  const arc = (x: number, y: number, from: number): Vec2[] =>
    Array.from({ length: 25 }, (_, i) => {
      const a = from + (i / 24) * Math.PI;
      return [x + radius * Math.cos(a), y + radius * Math.sin(a)];
    });
  return [...arc(bx, by, heading - Math.PI / 2), ...arc(ax, ay, heading + Math.PI / 2)];
}

/** Corners of the smallest convex shape around some points, counter-clockwise. */
export function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]) => {
    const chain: Point[] = [];
    for (const p of list) {
      while (chain.length > 1 && turn(chain.at(-2) as Point, chain.at(-1) as Point, p) <= 1e-9) chain.pop();
      chain.push(p);
    }
    return chain.slice(0, -1);
  };
  const all = [...half(sorted), ...half(sorted.reverse())];
  return all.length > 0 ? all : points.slice(0, 1);
}

/** The area within `radius` of the hull of some points. */
export function roundedHull(points: Point[], radius: number): Vec2[] {
  const corners = hull(points);
  const [first, second] = corners as [Point, Point | undefined];
  if (!second) return circle(radius, 96).map(([x, y]) => [x + first.x, y + first.y]);
  const outline: Vec2[] = [];
  const n = corners.length;
  corners.forEach((p, i) => {
    const before = corners[(i + n - 1) % n] as Point;
    const after = corners[(i + 1) % n] as Point;
    const from = Math.atan2(p.y - before.y, p.x - before.x) - Math.PI / 2;
    let sweep = Math.atan2(after.y - p.y, after.x - p.x) - Math.PI / 2 - from;
    while (sweep <= 1e-9) sweep += TAU;
    const steps = Math.max(2, Math.ceil(sweep / 0.12));
    for (let k = 0; k <= steps; k++) {
      const a = from + (sweep * k) / steps;
      outline.push([p.x + radius * Math.cos(a), p.y + radius * Math.sin(a)]);
    }
  });
  return outline;
}

/** Edge of a plate, counted from the plate's own x and y. */
export function plateOutline({ shape }: Plate): Vec2[] {
  if (shape.type === 'round') return circle(shape.radius, 160);
  if (shape.type === 'bridge') return roundedHull(shape.points, shape.radius);
  const r = Math.min(shape.width, shape.height) * 0.06;
  const [w, h] = [shape.width / 2 - r, shape.height / 2 - r];
  return roundedHull(
    [
      { x: -w, y: -h },
      { x: w, y: -h },
      { x: w, y: h },
      { x: -w, y: h },
    ],
    r,
  );
}

/** Distance from a point to the edge of a plate. Negative inside. */
export function plateDistance(plate: Plate, at: Point): number {
  const p = { x: at.x - plate.x, y: at.y - plate.y };
  const { shape } = plate;
  if (shape.type === 'round') return Math.hypot(p.x, p.y) - shape.radius;
  if (shape.type === 'rect') {
    const dx = Math.abs(p.x) - shape.width / 2;
    const dy = Math.abs(p.y) - shape.height / 2;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
  }
  const corners = hull(shape.points);
  if (corners.length === 1) {
    const [only] = corners as [Point];
    return Math.hypot(p.x - only.x, p.y - only.y) - shape.radius;
  }
  let nearest = Number.POSITIVE_INFINITY;
  let inside = corners.length > 2;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length] as Point;
    const [ex, ey] = [b.x - a.x, b.y - a.y];
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey)));
    nearest = Math.min(nearest, Math.hypot(p.x - a.x - t * ex, p.y - a.y - t * ey));
    if (ex * (p.y - a.y) - ey * (p.x - a.x) < 0) inside = false;
  });
  return (inside ? -nearest : nearest) - shape.radius;
}

/** Farthest a plate reaches from its own x and y. */
export function plateReach({ shape }: Plate): number {
  if (shape.type === 'round') return shape.radius;
  if (shape.type === 'rect') return Math.hypot(shape.width, shape.height) / 2;
  return Math.max(...shape.points.map((p) => Math.hypot(p.x, p.y))) + shape.radius;
}

/** Openings in a dial, counted from its own x and y. Other plates have none. */
export function windowsOf(design: Design, dial: Plate): Vec2[][] {
  if (dial.role !== 'dial') return [];
  return design.parts.flatMap((part) => {
    const arbor = design.arbors.find((a) => a.id === part.arborId);
    const mirror = 'faces' in part && part.faces === 'down' ? -1 : 1;
    if (!arbor || arbor.lying) return [];
    return (specOf(part).windows?.(part) ?? []).map((w) =>
      w.map(([x, y]): Vec2 => [arbor.x - dial.x + mirror * x, arbor.y - dial.y + y]),
    );
  });
}

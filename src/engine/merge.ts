import type { Point } from './design';
import type { Vec2 } from './gear';

/** A simple piece of a flat outline: a bar with round ends, a disc, or a ring. */
export type Bit =
  | { type: 'bar'; a: Point; b: Point; r: number }
  | { type: 'disc'; at: Point; r: number }
  | { type: 'ring'; at: Point; r: number; inner: number }
  | { type: 'band'; loop: Vec2[]; r: number };

const FAR = 1e9;

/** Distance from a point to the edge of a piece. Negative inside. */
export function distanceTo(bit: Bit, x: number, y: number): number {
  switch (bit.type) {
    case 'disc':
      return Math.hypot(x - bit.at.x, y - bit.at.y) - bit.r;
    case 'ring': {
      const d = Math.hypot(x - bit.at.x, y - bit.at.y);
      return Math.max(d - bit.r, bit.inner - d);
    }
    case 'bar':
      return toLine(bit.a.x, bit.a.y, bit.b.x, bit.b.y, x, y) - bit.r;
    default: {
      let least = FAR;
      let [px, py] = bit.loop.at(-1) as Vec2;
      for (const [qx, qy] of bit.loop) {
        least = Math.min(least, toLine(px, py, qx, qy, x, y));
        [px, py] = [qx, qy];
      }
      return least - bit.r;
    }
  }
}

/** From a point to a line between two others. */
function toLine(ax: number, ay: number, bx: number, by: number, x: number, y: number): number {
  const [ex, ey] = [bx - ax, by - ay];
  const long = ex * ex + ey * ey;
  const t = long > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / long)) : 0;
  return Math.hypot(x - ax - t * ex, y - ay - t * ey);
}

function boxOf(bit: Bit): [number, number, number, number] {
  const spots: Vec2[] =
    bit.type === 'bar'
      ? [
          [bit.a.x, bit.a.y],
          [bit.b.x, bit.b.y],
        ]
      : bit.type === 'band'
        ? bit.loop
        : [[bit.at.x, bit.at.y]];
  const [xs, ys] = [spots.map((p) => p[0]), spots.map((p) => p[1])];
  return [Math.min(...xs) - bit.r, Math.min(...ys) - bit.r, Math.max(...xs) + bit.r, Math.max(...ys) + bit.r];
}

/**
 * One outline around pieces that overlap, with its openings, all counter-clockwise. Where two pieces meet, the
 * corner is rounded, as a milling cutter leaves it.
 */
export function merged(bits: Bit[], corner: number): { outer: Vec2[]; holes: Vec2[][] } {
  if (bits.length === 0) return { outer: [], holes: [] };
  const boxes = bits.map(boxOf);
  const [left, low] = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1]))];
  const [right, high] = [Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
  const thin = Math.min(...bits.map((b) => (b.type === 'ring' ? (b.r - b.inner) / 2 : b.r)));
  const cell = Math.max(thin / 3, Math.max(right - left, high - low) / 420);
  // The edge of the grid lies outside of everything, so that every loop closes.
  const pad = cell * 2;
  const [x0, y0] = [left - pad, low - pad];
  const [nx, ny] = [
    Math.ceil((right - left + 2 * pad) / cell) + 1,
    Math.ceil((high - low + 2 * pad) / cell) + 1,
  ];
  const field = new Float64Array(nx * ny).fill(FAR);
  const near = corner + cell * 2;
  for (const [n, bit] of bits.entries()) {
    const [a, b, c, d] = boxes[n] as [number, number, number, number];
    const from = Math.max(0, Math.floor((a - near - x0) / cell));
    const to = Math.min(nx - 1, Math.ceil((c + near - x0) / cell));
    const up = Math.min(ny - 1, Math.ceil((d + near - y0) / cell));
    for (let j = Math.max(0, Math.floor((b - near - y0) / cell)); j <= up; j++)
      for (let i = from; i <= to; i++) {
        const v = distanceTo(bit, x0 + i * cell, y0 + j * cell);
        if (v > near) continue;
        const was = field[j * nx + i] as number;
        const h = Math.max(corner - Math.abs(was - v), 0) / corner;
        field[j * nx + i] = Math.min(was, v) - (h * h * corner) / 4;
      }
  }
  const loops = loopsOf(field, nx, ny).map((loop) =>
    simple(
      loop.map(([i, j]): Vec2 => [x0 + i * cell, y0 + j * cell]),
      cell * 0.03,
    ),
  );
  const sized = loops.map((loop) => ({ loop, area: areaOf(loop) }));
  // What is solid lies on the left of a loop, so an opening runs the other way round.
  const [outer] = sized.filter((l) => l.area > 0).sort((a, b) => b.area - a.area);
  const least = cell * cell * 2;
  return {
    outer: outer?.loop ?? [],
    holes: sized.filter((l) => l.area < -least).map((l) => l.loop.reverse()),
  };
}

const areaOf = (loop: Vec2[]) =>
  loop.reduce((sum, [x, y], i) => {
    const [u, v] = loop[(i + 1) % loop.length] as Vec2;
    return sum + (x * v - u * y) / 2;
  }, 0);

/** Lines along which a field on a grid is zero, with what is below zero on their left. */
function loopsOf(field: Float64Array, nx: number, ny: number): Vec2[][] {
  /** Each edge of the grid that is crossed, and the one that the line goes to from there. */
  const next = new Map<number, number>();
  const at = (i: number, j: number) => field[j * nx + i] as number;
  const across = (i: number, j: number) => 2 * (j * nx + i);
  const upward = (i: number, j: number) => 2 * (j * nx + i) + 1;
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const [a, b, c, d] = [at(i, j) < 0, at(i + 1, j) < 0, at(i + 1, j + 1) < 0, at(i, j + 1) < 0];
      if (a === b && b === c && c === d) continue;
      const [south, east, north, west] = [across(i, j), upward(i + 1, j), across(i, j + 1), upward(i, j)];
      // Going round the cell counter-clockwise, the line comes in where what is solid ends.
      const ins = [a && !b && south, b && !c && east, c && !d && north, d && !a && west].filter(
        (e): e is number => e !== false,
      );
      const outs = [!a && b && south, !b && c && east, !c && d && north, !d && a && west].filter(
        (e): e is number => e !== false,
      );
      if (ins.length === 1) next.set(ins[0] as number, outs[0] as number);
      else {
        const joined = at(i, j) + at(i + 1, j) + at(i + 1, j + 1) + at(i, j + 1) < 0;
        const pairs = a
          ? joined
            ? [
                [south, east],
                [north, west],
              ]
            : [
                [south, west],
                [north, east],
              ]
          : joined
            ? [
                [east, north],
                [west, south],
              ]
            : [
                [east, south],
                [west, north],
              ];
        for (const [from, to] of pairs as [number, number][]) next.set(from, to);
      }
    }
  const place = (edge: number): Vec2 => {
    const cell = edge >> 1;
    const [i, j] = [cell % nx, Math.floor(cell / nx)];
    const one = at(i, j);
    const other = edge % 2 === 0 ? at(i + 1, j) : at(i, j + 1);
    const t = Math.min(0.98, Math.max(0.02, one / (one - other)));
    return edge % 2 === 0 ? [i + t, j] : [i, j + t];
  };
  const loops: Vec2[][] = [];
  while (next.size > 0) {
    const [start] = next.keys() as Iterable<number> as unknown as [number];
    const loop: Vec2[] = [];
    let edge: number | undefined = start;
    while (edge !== undefined) {
      loop.push(place(edge));
      const to: number | undefined = next.get(edge);
      next.delete(edge);
      edge = to;
    }
    // The last one is the first one again.
    loop.pop();
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

/** The same loop without the points that lie on a line between others. */
function simple(loop: Vec2[], within: number): Vec2[] {
  const half = Math.floor(loop.length / 2);
  const run = (points: Vec2[]): Vec2[] => {
    const keep = new Uint8Array(points.length);
    keep[0] = keep[points.length - 1] = 1;
    const todo: [number, number][] = [[0, points.length - 1]];
    for (let span = todo.pop(); span; span = todo.pop()) {
      const [from, to] = span;
      const [a, b] = [points[from] as Vec2, points[to] as Vec2];
      let [worst, off] = [-1, within];
      for (let i = from + 1; i < to; i++) {
        const [x, y] = points[i] as Vec2;
        const d = toLine(a[0], a[1], b[0], b[1], x, y);
        if (d > off) [worst, off] = [i, d];
      }
      if (worst < 0) continue;
      keep[worst] = 1;
      todo.push([from, worst], [worst, to]);
    }
    return points.filter((_, i) => keep[i] === 1);
  };
  const [one, two] = [loop.slice(0, half + 1), [...loop.slice(half), loop[0] as Vec2]];
  return [...run(one).slice(0, -1), ...run(two).slice(0, -1)];
}

import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three/webgpu';
import type { Vec2 } from '../../engine/gear';

const TAU = Math.PI * 2;
/** Corners sharper than this stay crisp; gentler ones are shaded as one smooth curve. */
const CREASE_COS = Math.cos((32 * Math.PI) / 180);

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

/**
 * Extrudes an outline with holes between z0 and z1, with chamfered edges and smooth normals.
 * Unlike three's ExtrudeGeometry, tooth flanks come out curved instead of faceted.
 */
export function extrude(outer: Vec2[], holes: Vec2[][], z0: number, z1: number, chamfer: number) {
  const position: number[] = [];
  const normal: number[] = [];
  const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    position.push(x, y, z);
    normal.push(nx, ny, nz);
  };

  const loops = [outer, ...holes].map((points, index) => {
    const wantCcw = index === 0;
    const loop = points.map(([x, y]) => new Vector2(x, y));
    if (ShapeUtils.area(loop) > 0 !== wantCcw) loop.reverse();
    return loop;
  });

  const insets = loops.map((loop) => {
    const n = loop.length;
    const at = (i: number) => loop[(i + n) % n] as Vector2;
    // Points right of the direction of travel, which is away from the material for every loop.
    const edges = loop.map((p, i) => {
      const d = at(i + 1)
        .clone()
        .sub(p)
        .normalize();
      return new Vector2(d.y, -d.x);
    });
    const edge = (i: number) => edges[(i + n) % n] as Vector2;
    const mitre = loop.map((_, i) =>
      edge(i - 1)
        .clone()
        .add(edge(i))
        .normalize(),
    );
    const inset = loop.map((p, i) => {
      const m = mitre[i] as Vector2;
      const stretch = 1 / Math.max(0.5, m.dot(edge(i)));
      return p.clone().addScaledVector(m, -chamfer * stretch);
    });

    const k = Math.SQRT1_2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const e = edge(i);
      const na = edge(i - 1).dot(e) > CREASE_COS ? (mitre[i] as Vector2) : e;
      const nb = e.dot(edge(i + 1)) > CREASE_COS ? (mitre[j] as Vector2) : e;
      const pa = at(i);
      const pb = at(j);
      const ia = inset[i] as Vector2;
      const ib = inset[j] as Vector2;
      const strip = (
        a0: Vector2,
        b0: Vector2,
        za: number,
        a1: Vector2,
        b1: Vector2,
        zb: number,
        tilt: number,
      ) => {
        const flat = tilt === 0 ? 1 : k;
        const nz = tilt * k;
        const A0 = () => vertex(a0.x, a0.y, za, na.x * flat, na.y * flat, nz);
        const B0 = () => vertex(b0.x, b0.y, za, nb.x * flat, nb.y * flat, nz);
        const A1 = () => vertex(a1.x, a1.y, zb, na.x * flat, na.y * flat, nz);
        const B1 = () => vertex(b1.x, b1.y, zb, nb.x * flat, nb.y * flat, nz);
        A0();
        B0();
        B1();
        A0();
        B1();
        A1();
      };
      strip(ia, ib, z0, pa, pb, z0 + chamfer, -1);
      strip(pa, pb, z0 + chamfer, pa, pb, z1 - chamfer, 0);
      strip(pa, pb, z1 - chamfer, ia, ib, z1, 1);
    }
    return inset;
  });

  const [cap, ...capHoles] = insets as [Vector2[], ...Vector2[][]];
  const flat = [cap, ...capHoles].flat();
  for (const [a, b, c] of ShapeUtils.triangulateShape(cap, capHoles) as [number, number, number][]) {
    const [pa, pb, pc] = [flat[a], flat[b], flat[c]] as [Vector2, Vector2, Vector2];
    const ccw = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x) > 0;
    const [q, r] = ccw ? [pb, pc] : [pc, pb];
    for (const p of [pa, q, r]) vertex(p.x, p.y, z1, 0, 0, 1);
    for (const p of [pa, r, q]) vertex(p.x, p.y, z0, 0, 0, -1);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  return geometry;
}

import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three/webgpu';
import type { Vec2 } from '../engine/gear';
import { shared } from './shared';

/** Corners sharper than this stay crisp; gentler ones are shaded as one smooth curve. */
const CREASE_COS = Math.cos((32 * Math.PI) / 180);

/**
 * Extrudes an outline with holes between z0 and z1, with chamfered edges and smooth normals.
 * Unlike three's ExtrudeGeometry, tooth flanks come out curved instead of faceted.
 */
export const extrude = (outer: Vec2[], holes: Vec2[][], z0: number, z1: number, chamfer: number) =>
  shared(['extrude', outer, holes, z0, z1, chamfer], () => extruded(outer, holes, z0, z1, chamfer));

function extruded(outer: Vec2[], holes: Vec2[][], z0: number, z1: number, chamfer: number) {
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

  return geometryFrom(position, normal);
}

/** One cross-section of a lofted body: its height, turn and size. */
export type Level = [z: number, turn: number, size: number];

/** Walls between turned and resized copies of a closed loop. They face right of the way it runs. */
function walls(outline: Vec2[], levels: Level[], position: number[], normal: number[]) {
  const n = outline.length;
  const rings = levels.map(([z, turn, size]) => {
    const [c, s] = [Math.cos(turn) * size, Math.sin(turn) * size];
    return outline.map(([x, y]): [number, number, number] => [x * c - y * s, x * s + y * c, z]);
  });
  const quad = (p: number[][], q: number[][]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      position.push(...(p[i] as number[]));
      normal.push(...(q[i] as number[]));
    }
  };
  rings.slice(1).forEach((upper, k) => {
    const lower = rings[k] as [number, number, number][];
    const edges = upper.map((p, i) => {
      const q = upper[(i + 1) % n] as [number, number, number];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l] as const;
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const e = edges[i] as readonly [number, number];
      const from = blend(edges[(i + n - 1) % n] as readonly [number, number], e);
      const to = blend(edges[j] as readonly [number, number], e);
      quad(
        [lower[i], lower[j], upper[j], upper[i]] as number[][],
        [from, to, to, from].map(([x, y]) => [x, y, 0]),
      );
    }
  });
  return rings;
}

/** The normal at a corner: that of its own side when it is sharp, and halfway when it is gentle. */
function blend(a: readonly [number, number], own: readonly [number, number]): [number, number] {
  if (a[0] * own[0] + a[1] * own[1] < CREASE_COS) return [own[0], own[1]];
  const l = Math.hypot(a[0] + own[0], a[1] + own[1]);
  return [(a[0] + own[0]) / l, (a[1] + own[1]) / l];
}

/**
 * A body that turns or tapers on its way up: the teeth of helical and bevel gears. The hole through it
 * stays straight. With `inside` it is the other way round, for a ring with slanted teeth.
 */
export const loft = (outline: Vec2[], hole: Vec2[], levels: Level[], inside = false) =>
  shared(['loft', outline, hole, levels, inside ? 1 : 0], () => {
    const position: number[] = [];
    const normal: number[] = [];
    const ccw = (loop: Vec2[]) =>
      ShapeUtils.area(loop.map(([x, y]) => new Vector2(x, y))) > 0 ? loop : [...loop].reverse();
    const straight = levels.map(([z]): Level => [z, 0, 1]);
    const outer = ccw(outline);
    const inner = ccw(hole).reverse();
    const outers = walls(outer, inside ? straight : levels, position, normal);
    const inners = walls(inner, inside ? levels : straight, position, normal);
    for (const [k, up] of [
      [0, -1],
      [levels.length - 1, 1],
    ] as const) {
      const flat = (ring: number[][] | undefined) =>
        (ring ?? []).map(([x, y]) => new Vector2(x as number, y as number));
      const [edge, opening] = [flat(outers[k]), flat(inners[k])];
      const all = [...edge, ...opening];
      const z = levels[k]?.[0] ?? 0;
      for (const face of ShapeUtils.triangulateShape(edge, opening.length > 0 ? [opening] : [])) {
        const [a, b, c] = face.map((i) => all[i as number]) as [Vector2, Vector2, Vector2];
        const left = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
        for (const p of left === (up === 1) ? [a, b, c] : [a, c, b]) {
          position.push(p.x, p.y, z);
          normal.push(0, 0, up);
        }
      }
    }
    return geometryFrom(position, normal);
  });

/** A turned body: a closed outline of distance to the axis and height, taken around z. */
export const turned = (profile: Vec2[], segments = 72) =>
  shared(['turned', profile, segments], () => {
    const loop = profile.map(([r, z]) => new Vector2(r, z));
    if (ShapeUtils.area(loop) < 0) loop.reverse();
    const n = loop.length;
    const edges = loop.map((p, i) => {
      const q = loop[(i + 1) % n] as Vector2;
      const l = p.distanceTo(q) || 1;
      return [(q.y - p.y) / l, -(q.x - p.x) / l] as const;
    });
    const position: number[] = [];
    const normal: number[] = [];
    loop.forEach((p, i) => {
      const q = loop[(i + 1) % n] as Vector2;
      if (p.x < 1e-9 && q.x < 1e-9) return;
      const e = edges[i] as readonly [number, number];
      const from = blend(edges[(i + n - 1) % n] as readonly [number, number], e);
      const to = blend(edges[(i + 1) % n] as readonly [number, number], e);
      const put = (at: Vector2, [r, z]: [number, number], a: number) => {
        position.push(at.x * Math.cos(a), at.x * Math.sin(a), at.y);
        normal.push(r * Math.cos(a), r * Math.sin(a), z);
      };
      for (let s = 0; s < segments; s++) {
        const [a, b] = [(s / segments) * TAU, ((s + 1) / segments) * TAU];
        put(p, from, a);
        put(p, from, b);
        put(q, to, b);
        put(p, from, a);
        put(q, to, b);
        put(q, to, a);
      }
    });
    return geometryFrom(position, normal);
  });

/** Several bodies of one metal as a single one, which is drawn in one go. */
export function merged(bodies: BufferGeometry[]) {
  const flat = bodies.map((b) => (b.index ? b.toNonIndexed() : b));
  const join = (name: 'position' | 'normal') => {
    const lists = flat.map((b) => b.getAttribute(name).array as Float32Array);
    const all = new Float32Array(lists.reduce((sum, l) => sum + l.length, 0));
    let at = 0;
    for (const list of lists) {
      all.set(list, at);
      at += list.length;
    }
    return new BufferAttribute(all, 3);
  };
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', join('position'));
  geometry.setAttribute('normal', join('normal'));
  return geometry;
}

/** A screw thread around z, from its pitch radius and the size of one turn. */
export const thread = (radius: number, module: number, length: number, starts: number, hand: number) =>
  shared(['thread', radius, module, length, starts, hand], () =>
    threaded(radius, module, length, starts, hand),
  );

function threaded(radius: number, module: number, length: number, starts: number, hand: number) {
  const pitch = Math.PI * module;
  const [around, up] = [72, Math.max(40, Math.round((length / pitch) * 22))];
  const position: number[] = [];
  const index: number[] = [];
  for (let k = 0; k <= up; k++) {
    const z = -length / 2 + (length * k) / up;
    const end = Math.min(1, (length / 2 - Math.abs(z)) / (0.6 * module) + 0.2);
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * TAU;
      // How far this point is from the middle of the nearest tooth, in teeth.
      const t = z / pitch - (hand * starts * a) / TAU;
      const off = Math.abs(t - Math.round(t));
      const rise = Math.min(1, Math.max(0, (0.38 - off) / 0.26));
      const r = radius - 1.2 * module + 2.2 * module * rise * Math.max(0, end);
      position.push(r * Math.cos(a), r * Math.sin(a), z);
    }
  }
  const row = around + 1;
  for (let k = 0; k < up; k++)
    for (let i = 0; i < around; i++) {
      const p = k * row + i;
      index.push(p, p + 1, p + row + 1, p, p + row + 1, p + row);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const TAU = Math.PI * 2;
function geometryFrom(position: number[], normal: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  return geometry;
}

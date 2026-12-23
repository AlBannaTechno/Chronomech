import type { Arbor } from './design';

export type Vec3 = [number, number, number];

export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: Vec3, b: Vec3): Vec3 => add(a, b, -1);
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3) => Math.hypot(...a);
export const unit = (a: Vec3): Vec3 => {
  const l = length(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Where an arbor is, and which way it points. `u` and `v` span the plane its gears turn in. */
export interface Axis {
  o: Vec3;
  u: Vec3;
  v: Vec3;
  d: Vec3;
}

export function axisOf(arbor: Arbor): Axis {
  if (!arbor.lying) return { o: [arbor.x, arbor.y, 0], u: [1, 0, 0], v: [0, 1, 0], d: [0, 0, 1] };
  const a = (arbor.lying.angle * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return { o: [arbor.x, arbor.y, arbor.lying.z], u: [0, 0, 1], v: [s, -c, 0], d: [c, s, 0] };
}

export const along = (axis: Axis, at: number) => add(axis.o, axis.d, at);
/** Angle of a direction in the plane that the gears of an axis turn in. */
export const angleIn = (axis: Axis, v: Vec3) => Math.atan2(dot(v, axis.v), dot(v, axis.u));

/** The points where two axes come closest, as distances along each. Null when they run side by side. */
export function closest(a: Axis, b: Axis): { onA: number; onB: number; distance: number } | null {
  const c = dot(a.d, b.d);
  const den = 1 - c * c;
  if (den < 1e-6) return null;
  const w = sub(b.o, a.o);
  const onA = (dot(w, a.d) - dot(w, b.d) * c) / den;
  const onB = (dot(w, a.d) * c - dot(w, b.d)) / den;
  return { onA, onB, distance: length(sub(along(a, onA), along(b, onB))) };
}

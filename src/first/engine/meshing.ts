import {
  baseRadius,
  pitchRadius,
  type ToothSpec,
  tipRadius,
  toothHalfAngle,
  type Vec2,
} from '../../engine/gear';

const TAU = Math.PI * 2;
const mod = (x: number, n: number) => ((x % n) + n) % n;

export const centreDistance = (a: ToothSpec, b: ToothSpec) => pitchRadius(a) + pitchRadius(b);

/** Average number of tooth pairs sharing the load. Below 1 the drive would lose contact. */
export function contactRatio(a: ToothSpec, b: ToothSpec): number {
  const reach = (g: ToothSpec) => Math.sqrt(tipRadius(g) ** 2 - baseRadius(g) ** 2);
  const alpha = a.pressureAngle;
  return (
    (reach(a) + reach(b) - centreDistance(a, b) * Math.sin(alpha)) / (Math.PI * a.module * Math.cos(alpha))
  );
}

/**
 * Rotation of gear `b` that drops its teeth into the gaps of gear `a`.
 * `direction` is the angle from the centre of `a` to the centre of `b`.
 */
export function meshPhase(a: ToothSpec, aAngle: number, b: ToothSpec, direction: number): number {
  const aPitches = ((direction - aAngle) * a.teeth) / TAU;
  return mod(direction + Math.PI - ((0.5 - aPitches) * TAU) / b.teeth, TAU);
}

/**
 * Rotation of a ring gear outline (see `ringOutline`) whose spaces take the teeth of `planet`.
 * `direction` is the angle from the centre of the ring to the centre of the planet.
 */
export function ringPhase(planet: ToothSpec, planetAngle: number, teeth: number, direction: number): number {
  const pitches = ((direction - planetAngle) * planet.teeth) / TAU;
  return mod(direction - (pitches * TAU) / teeth, TAU);
}

/**
 * Where the teeth of `a` press on `b` right now, relative to the centre of `a`.
 * All contacts lie on the line of action, the common tangent of both base circles.
 * `sense` is +1 when `a` drives counter-clockwise, -1 when it drives clockwise.
 */
export function contactPoints(
  a: ToothSpec,
  aAngle: number,
  b: ToothSpec,
  direction: number,
  sense: 1 | -1,
): Vec2[] {
  const rb = baseRadius(a);
  const alpha = a.pressureAngle;
  const basePitch = (TAU * rb) / a.teeth;
  const first = centreDistance(a, b) * Math.sin(alpha) - Math.sqrt(tipRadius(b) ** 2 - baseRadius(b) ** 2);
  const last = Math.sqrt(tipRadius(a) ** 2 - rb ** 2);

  // Solve for counter-clockwise drive, then mirror about the line of centres if needed.
  const relative = sense * (aAngle - direction);
  const s0 = rb * (relative + toothHalfAngle(a, rb) + alpha);
  const points: Vec2[] = [];
  for (let s = first + mod(s0 - first, basePitch); s <= last; s += basePitch) {
    const angle = direction + sense * (-alpha + Math.atan2(s, rb));
    const r = Math.hypot(rb, s);
    points.push([r * Math.cos(angle), r * Math.sin(angle)]);
  }
  return points;
}

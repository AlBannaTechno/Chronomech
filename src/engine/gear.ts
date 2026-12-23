/**
 * Involute spur-gear geometry. Lengths are millimetres, angles are radians.
 * Proportions follow the ISO 53 basic rack: addendum 1.0 m, dedendum 1.25 m.
 */
export type Vec2 = [number, number];

export interface ToothSpec {
  teeth: number;
  /** Tooth size: pitch diameter / tooth count, in mm. Meshing gears must share it. */
  module: number;
  pressureAngle: number;
}

export const STANDARD_PRESSURE_ANGLE = (20 * Math.PI) / 180;
const ADDENDUM = 1;
const DEDENDUM = 1.25;
const ROOT_FILLET = 0.38;

export const pitchRadius = (g: ToothSpec) => (g.module * g.teeth) / 2;
export const baseRadius = (g: ToothSpec) => pitchRadius(g) * Math.cos(g.pressureAngle);
export const tipRadius = (g: ToothSpec) => pitchRadius(g) + ADDENDUM * g.module;
export const rootRadius = (g: ToothSpec) => pitchRadius(g) - DEDENDUM * g.module;

const involute = (angle: number) => Math.tan(angle) - angle;

/** Half the angle a tooth spans at radius `r`. Below the base circle the flank runs radially. */
export function toothHalfAngle(g: ToothSpec, r: number, backlash = 0): number {
  const rb = baseRadius(g);
  const atRadius = r > rb ? involute(Math.acos(rb / r)) : 0;
  return Math.PI / (2 * g.teeth) - backlash / (4 * pitchRadius(g)) + involute(g.pressureAngle) - atRadius;
}

/** Below this count a standard cutter undercuts the tooth and weakens it. */
export const minTeethWithoutUndercut = (pressureAngle: number) =>
  Math.ceil(2 / Math.sin(pressureAngle) ** 2 - 1e-9);

/**
 * Closed counter-clockwise outline, with tooth 0 centred on angle 0.
 * `backlash` is the total clearance along the pitch circle for a pair cut this way.
 */
export function gearOutline(g: ToothSpec, backlash = 0, flankSteps = 8): Vec2[] {
  const rTip = tipRadius(g);
  const rRoot = rootRadius(g);
  const rb = baseRadius(g);
  const fillet = ROOT_FILLET * g.module;
  const rFilletEnd = rRoot + fillet;
  const rInvolute = Math.max(rb, rFilletEnd);
  const rootHalf = toothHalfAngle(g, rFilletEnd, backlash);

  // One flank from the root up to the tip, as (radius, angle from tooth centre).
  const flank: Vec2[] = [];
  const gapHalf = Math.PI / g.teeth;
  const filletAngle = Math.min(rootHalf + fillet / rRoot, gapHalf);
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    flank.push([
      rRoot + fillet * t * t,
      (1 - t) ** 2 * filletAngle + 2 * t * (1 - t) * rootHalf + t * t * rootHalf,
    ]);
  }
  for (let i = rInvolute > rFilletEnd ? 0 : 1; i <= flankSteps; i++) {
    // Square spacing puts more points near the base circle, where the curve is tightest.
    const r = rInvolute + (rTip - rInvolute) * (i / flankSteps) ** 2;
    flank.push([r, toothHalfAngle(g, r, backlash)]);
  }

  const outline: Vec2[] = [];
  const push = (r: number, a: number) => outline.push([r * Math.cos(a), r * Math.sin(a)]);
  for (let n = 0; n < g.teeth; n++) {
    const centre = (n * 2 * Math.PI) / g.teeth;
    for (const [r, a] of flank) push(r, centre - a);
    push(rTip, centre);
    for (let i = flank.length - 1; i >= 0; i--) {
      const [r, a] = flank[i] as Vec2;
      push(r, centre + a);
    }
  }
  return outline;
}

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
  /** Involute unless it says otherwise. Watch teeth have straight flanks under a rounded top. */
  profile?: 'involute' | 'watch';
}

/** Wheels and pinions of a watch are cut differently: only the tops of the wheel's teeth do the pushing. */
const WATCH = {
  wheel: { addendum: 1.3, dedendum: 1.57, thickness: 1.52 },
  pinion: { addendum: 0.67, dedendum: 1.75, thickness: 1.05 },
};
/** Up to this many teeth it counts as a pinion. */
export const PINION = 14;
const watchForm = (g: ToothSpec) => (g.teeth <= PINION ? WATCH.pinion : WATCH.wheel);

export const STANDARD_PRESSURE_ANGLE = (20 * Math.PI) / 180;
const ADDENDUM = 1;
const DEDENDUM = 1.25;
const ROOT_FILLET = 0.38;
/** Ring gear teeth are cut a little short, so their tips clear the roots of the planets. */
const RING_ADDENDUM = 0.9;

export const pitchRadius = (g: ToothSpec) => (g.module * g.teeth) / 2;
export const baseRadius = (g: ToothSpec) => pitchRadius(g) * Math.cos(g.pressureAngle);
export const tipRadius = (g: ToothSpec) =>
  pitchRadius(g) + (g.profile === 'watch' ? watchForm(g).addendum : ADDENDUM) * g.module;
export const rootRadius = (g: ToothSpec) =>
  pitchRadius(g) - (g.profile === 'watch' ? watchForm(g).dedendum : DEDENDUM) * g.module;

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
export const gearOutline = (g: ToothSpec, backlash = 0, flankSteps = 8): Vec2[] =>
  g.profile === 'watch'
    ? watchOutline(g)
    : toothedOutline(g, tipRadius(g), rootRadius(g), ROOT_FILLET, backlash, flankSteps);

/** Radial flanks up to the pitch circle, then a pointed arch. */
function watchOutline(g: ToothSpec): Vec2[] {
  const rp = pitchRadius(g);
  const [tip, root] = [tipRadius(g), rootRadius(g)];
  const half = (watchForm(g).thickness * g.module) / 2 / rp;
  const gap = Math.PI / g.teeth;
  const side: Vec2[] = [
    [root, gap],
    [root, Math.min(gap * 0.98, half + (0.2 * g.module) / root)],
    [root + 0.3 * g.module, half],
    [rp, half],
  ];
  // The arch leaves the flank straight up and closes at the tip.
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    side.push([rp + (tip - rp) * Math.sin((t * Math.PI) / 2) ** 1.15, half * Math.cos((t * Math.PI) / 2)]);
  }
  const outline: Vec2[] = [];
  for (let n = 0; n < g.teeth; n++) {
    const centre = (n * 2 * Math.PI) / g.teeth;
    for (const [r, a] of side) outline.push([r * Math.cos(centre - a), r * Math.sin(centre - a)]);
    for (const [r, a] of side.slice(1, -1).reverse())
      outline.push([r * Math.cos(centre + a), r * Math.sin(centre + a)]);
  }
  return outline;
}

/**
 * The hole in a ring gear. Its spaces have the shape of external teeth, so the outline is that of
 * a gear with tip and root clearance swapped. Space 0 is centred on angle 0.
 */
export function ringOutline(g: ToothSpec, backlash = 0, flankSteps = 8): Vec2[] {
  const rp = pitchRadius(g);
  return toothedOutline(
    g,
    rp + DEDENDUM * g.module,
    rp - RING_ADDENDUM * g.module,
    0.04,
    -backlash,
    flankSteps,
  );
}

function toothedOutline(
  g: ToothSpec,
  rTip: number,
  rRoot: number,
  filletSize: number,
  backlash: number,
  flankSteps: number,
): Vec2[] {
  const rb = baseRadius(g);
  const fillet = filletSize * g.module;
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

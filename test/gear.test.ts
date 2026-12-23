import { describe, expect, it } from 'vitest';
import {
  baseRadius,
  gearOutline,
  minTeethWithoutUndercut,
  pitchRadius,
  ringOutline,
  STANDARD_PRESSURE_ANGLE,
  type ToothSpec,
  tipRadius,
  toothHalfAngle,
  type Vec2,
} from '../src/engine/gear';
import { centreDistance, contactPoints, contactRatio, meshPhase, ringPhase } from '../src/engine/meshing';

const spec = (teeth: number, module = 2): ToothSpec => ({
  teeth,
  module,
  pressureAngle: STANDARD_PRESSURE_ANGLE,
});

/** Signed distance from a point to a closed polygon: positive inside. */
function depthInside([px, py]: Vec2, polygon: Vec2[]): number {
  let inside = false;
  let nearest = Number.POSITIVE_INFINITY;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[j] as Vec2;
    const [bx, by] = polygon[i] as Vec2;
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
    const t = Math.max(
      0,
      Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)),
    );
    nearest = Math.min(nearest, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)));
  }
  return inside ? nearest : -nearest;
}

const place = (points: Vec2[], angle: number, x: number, y: number): Vec2[] =>
  points.map(([px, py]) => [
    x + px * Math.cos(angle) - py * Math.sin(angle),
    y + px * Math.sin(angle) + py * Math.cos(angle),
  ]);

describe('tooth geometry', () => {
  it('gives each tooth half of the circular pitch', () => {
    const g = spec(24);
    expect(toothHalfAngle(g, pitchRadius(g)) * 2 * pitchRadius(g)).toBeCloseTo((Math.PI * 2) / 2, 9);
  });

  it('matches the undercut limit of 17.1 teeth at 20 degrees, rounded up', () => {
    expect(minTeethWithoutUndercut(STANDARD_PRESSURE_ANGLE)).toBe(18);
  });

  it('matches the textbook contact ratio for a 20:40 pair', () => {
    expect(contactRatio(spec(20), spec(40))).toBeCloseTo(1.64, 2);
  });
});

describe.each([
  [17, 68],
  [18, 72],
  [20, 75],
  [30, 31],
])('a %i:%i pair', (za, zb) => {
  const a = spec(za);
  const b = spec(zb);
  const direction = 0.7;
  const distance = centreDistance(a, b);
  const x = distance * Math.cos(direction);
  const y = distance * Math.sin(direction);

  it('turns through a full tooth without the teeth cutting into each other', () => {
    const outlineA = gearOutline(a, 0, 24);
    const outlineB = gearOutline(b, 0, 24);
    const phase = meshPhase(a, 0, b, direction);
    let deepest = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * ((2 * Math.PI) / za);
      const movedA = place(outlineA, angle, 0, 0);
      const movedB = place(outlineB, phase - (angle * za) / zb, x, y).filter(
        ([px, py]) => Math.hypot(px, py) < tipRadius(a) + 0.1,
      );
      for (const p of movedB) deepest = Math.max(deepest, depthInside(p, movedA));
    }
    // Zero backlash, so flanks touch: never more than 0.02 mm of overlap, and never a gap.
    expect(deepest).toBeLessThan(0.02);
    expect(deepest).toBeGreaterThan(-0.02);
  });

  it.each([1, -1] as const)('puts contact points on both tooth surfaces (sense %i)', (sense) => {
    const phase = meshPhase(a, 0, b, direction);
    let count = 0;
    for (let i = 0; i < 40; i++) {
      const angle = (sense * (i / 40) * (2 * Math.PI)) / za;
      const points = contactPoints(a, angle, b, direction, sense);
      count += points.length;
      const surfaceA = place(gearOutline(a, 0, 40), angle, 0, 0);
      const surfaceB = place(gearOutline(b, 0, 40), phase - (angle * za) / zb, x, y);
      for (const p of points) {
        expect(Math.hypot(...p)).toBeGreaterThanOrEqual(baseRadius(a));
        expect(Math.abs(depthInside(p, surfaceA))).toBeLessThan(0.02);
        expect(Math.abs(depthInside(p, surfaceB))).toBeLessThan(0.02);
      }
    }
    expect(count / 40).toBeCloseTo(contactRatio(a, b), 1);
  });
});

it('fits every planet between sun and ring, through a full turn of the carrier', () => {
  const sun = spec(20);
  const planet = spec(25);
  const ring = spec(70);
  const orbit = centreDistance(sun, planet);
  const phase0 = meshPhase(sun, 0, planet, 0);
  const hole = place(ringOutline(ring, 0, 20), ringPhase(planet, phase0, 70, 0), 0, 0);
  for (let i = 0; i < 6; i++) {
    const carrier = i * 0.37;
    const sunAngle = carrier * (1 + 70 / 20);
    const sunNow = place(gearOutline(sun, 0, 20), sunAngle, 0, 0);
    for (let k = 0; k < 3; k++) {
      const direction = carrier + (k * 2 * Math.PI) / 3;
      const angle = meshPhase(sun, sunAngle, planet, direction);
      const outline = place(
        gearOutline(planet, 0, 12),
        angle,
        orbit * Math.cos(direction),
        orbit * Math.sin(direction),
      );
      let intoSun = Number.NEGATIVE_INFINITY;
      let intoRing = Number.NEGATIVE_INFINITY;
      for (const p of outline) {
        const r = Math.hypot(...p);
        if (r < tipRadius(sun) + 0.1) intoSun = Math.max(intoSun, depthInside(p, sunNow));
        if (r > pitchRadius(ring) - 0.9 * ring.module - 0.1)
          intoRing = Math.max(intoRing, -depthInside(p, hole));
      }
      expect(Math.abs(intoSun)).toBeLessThan(0.02);
      expect(Math.abs(intoRing)).toBeLessThan(0.02);
    }
  }
});

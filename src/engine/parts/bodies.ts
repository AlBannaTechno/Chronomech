import type { Vec2 } from '../gear';
import type { Body } from './types';

/** Moves an outline by a turn and then a step. */
export function placed(outline: readonly Vec2[], x: number, y: number, angle = 0): Vec2[] {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return outline.map(([px, py]) => [x + px * c - py * s, y + px * s + py * c]);
}

/** A flat body of even thickness around some height. */
export const slab = (outline: Vec2[], holes: Vec2[][], at: number, thickness: number): Body => ({
  ...{ outline, holes, low: at - thickness / 2, high: at + thickness / 2 },
});

export const box = (left: number, right: number, half: number): Vec2[] => [
  [left, -half],
  [right, -half],
  [right, half],
  [left, half],
];

import type { Point } from '../engine/design';

/**
 * Where a point of the design is on the screen, for the hand that shows how something is built. Each view says
 * so for itself while it can be seen.
 */
export const places: Record<'plan' | 'model', ((p: Point) => Point | null) | null> = {
  plan: null,
  model: null,
};

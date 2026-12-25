import type { Arbor, Design } from '../../engine/design';

/**
 * The way up as an angle in the plane that an arbor turns in, or null when the arbor itself points up. Across
 * a lying arbor, the first direction of that plane points up.
 */
export const upOf = (design: Design, arbor: Arbor): number | null =>
  arbor.lying ? 0 : design.pose === 'upright' ? Math.PI / 2 : null;

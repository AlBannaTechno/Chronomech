import type { Design, Part, Point } from '../design';
import { boreOf } from '../face';
import { discOf } from '../frame';
import type { Vec2 } from '../gear';
import { circle } from '../outline';
import { specOf } from '../parts';
import type { Body } from '../parts/types';

const HERE: Point = { x: 0, y: 0 };

/** What drives a design is bought, and so is a brake. They stay out of what is cut or printed. */
export const isBought = (part: Part) =>
  specOf(part).source !== undefined || part.kind === 'brake' || part.kind === 'hand';

/**
 * Plain bodies for a part that the drawings know nothing special about: its own, or else the discs by which
 * clashes are found. They count from its arbor, along which they stand at the height of the part.
 */
export function bodiesOf(design: Design, part: Part): Body[] {
  const spec = specOf(part);
  const own = spec.bodies?.(part, design);
  if (own) return own;
  const bore = boreOf(design, part.arborId);
  return (spec.discs?.(part, HERE, design) ?? [discOf(part, HERE)]).flatMap((d): Body[] => {
    if (!(d.radius > 0) || !(d.high > d.low)) return [];
    const at = (r: number) => circle(r, 96).map(([x, y]): Vec2 => [x + d.x, y + d.y]);
    // Only what stands on the arbor itself has a hole for it.
    const home = Math.hypot(d.x, d.y) < 1e-6;
    const hole = d.inner ?? (home && bore < d.radius * 0.98 ? bore : 0);
    return [{ outline: at(d.radius), holes: hole > 0 ? [at(hole)] : [], low: d.low, high: d.high }];
  });
}

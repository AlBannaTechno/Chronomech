import { arborOf, type Design, type EscapementPart, KITS } from './design';
import { discsOf, mainPlate, solidPlates, staffsOf, top } from './frame';
import { plateDistance } from './outline';
import { escapementPoints } from './regulator';

/** Half the thickness of the bob of a pendulum, mm. */
export const bobDepth = (e: EscapementPart) => 0.27 * e.bob;

/**
 * Where the arbor of the anchor ends, mm. Behind the back plate it carries the pendulum, which has nothing in
 * its way there, and in front it turns in the next plate. Null where there is no such plate, or no free way to
 * it. A clock that lies flat has a table behind it, and no use for a pendulum.
 */
export function anchorEnds(design: Design, e: EscapementPart): { back: number | null; front: number | null } {
  const base = mainPlate(design);
  if (!base || design.pose !== 'upright' || base.z > e.at) return { back: null, front: null };
  const home = arborOf(design, e.arborId);
  const { lever } = escapementPoints(e);
  const at = { x: home.x + lever.x, y: home.y + lever.y };
  const [next] = solidPlates(design)
    .filter((p) => p.z > e.at && plateDistance(p, at) < -home.diameter)
    .sort((a, b) => a.z - b.z);
  const free =
    next &&
    ![...discsOf(design), ...staffsOf(design).map((s) => ({ ...s, partId: s.owner, radius: s.diameter / 2 }))]
      .filter((d) => d.partId !== e.id && d.high > e.at && d.low < next.z)
      .some((d) => Math.hypot(d.x - at.x, d.y - at.y) < d.radius + home.diameter);
  return {
    back: base.z - bobDepth(e) - KITS[design.kind].gap,
    front: next && free ? top(next) - next.thickness * 0.25 : null,
  };
}

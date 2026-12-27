import { type Arbor, type Design, type EscapementPart, isLoad, type Part } from '../engine/design';
import { linksOf, specOf } from '../engine/parts';
import { anchorEnds, bobDepth } from '../engine/pendulum';
import { escapementPoints } from '../engine/regulator';
import { add, along, axisOf, type Vec3 } from '../engine/space';

/** Where the dot of a part sits, mm, and the level that it goes along with when the levels come apart. */
export interface Dot {
  at: Vec3;
  level: number;
}

const ON_AXIS = new Set<Part['kind']>([
  ...(['crank', 'sails', 'turbine', 'lever', 'rotor', 'planet', 'cam', 'slider', 'geneva', 'rack'] as const),
]);

/**
 * The dot sits on the side that is looked at: near the rim of a wheel, and on the lower half of a pinion, so
 * that two on one arbor stand apart. `front` is 1 when one looks from above, and `turn` the angle of a hand
 * from twelve, or of a pendulum from straight down.
 */
export function dotOf(design: Design, part: Part, front: 1 | -1, turn = 0): Dot | null {
  const arbor = design.arbors.find((a) => a.id === part.arborId);
  if (!arbor) return null;
  const home = axisOf(arbor);
  const { halfHeight, reach } = specOf(part);
  const [half, wide] = [halfHeight(part), reach(part)];
  const level = arbor.lying?.z ?? part.at;
  const face = along(home, part.at + (arbor.lying ? 1 : front) * half);
  // Up in the drawing, and up in the world for an arbor that lies.
  const [up, side] = arbor.lying ? [home.u, home.v] : [home.v, home.u];
  const put = (rise: number, aside = 0): Dot => ({ at: add(add(face, up, rise), side, aside), level });
  switch (part.kind) {
    case 'gear': {
      if (part.type === 'worm') return { at: add(along(home, part.at), up, wide), level };
      const pitch = (part.module * part.teeth) / 2;
      return put(part.type === 'internal' || part.teeth >= 40 ? pitch * 0.93 : -pitch * 0.72);
    }
    case 'escapement':
      return beatDot(design, part, arbor, front, turn);
    case 'hand': {
      const way = part.faces === 'up' ? 1 : -1;
      return put(part.length * 0.72 * Math.cos(turn), way * part.length * 0.72 * Math.sin(turn));
    }
    case 'motor':
      return put(wide * 0.76);
    case 'planetary':
      return put(wide * 0.9);
  }
  // What is not round, or is mostly air, has it on its axis.
  if (ON_AXIS.has(part.kind)) return put(0);
  if (isLoad(part)) return put(-wide * 0.5, -wide * 0.5);
  // A part between two arbors has its dot between those.
  const other = linksOf(part)
    .map((id) => design.arbors.find((a) => a.id === id))
    .find((a) => a && !a.lying && Math.hypot(a.x - arbor.x, a.y - arbor.y) > wide * 0.5);
  if (other && !arbor.lying)
    return { at: [(arbor.x + other.x) / 2, (arbor.y + other.y) / 2, face[2]], level };
  return put(wide * 0.6);
}

/** On the balance, or on the bob of the pendulum. */
function beatDot(design: Design, e: EscapementPart, arbor: Arbor, front: 1 | -1, turn: number): Dot {
  const { lever, balance } = escapementPoints(e);
  if (e.type === 'deadbeat') {
    const [x, y] = [arbor.x + lever.x, arbor.y + lever.y];
    // The bob hangs behind the back plate.
    const level = anchorEnds(design, e).back ?? e.at;
    const z = level + front * bobDepth(e);
    return { at: [x + Math.sin(turn) * e.pendulum, y - Math.cos(turn) * e.pendulum, z], level };
  }
  const middle = e.fixedTeeth ? { x: 0, y: 0 } : balance;
  const level = e.balanceAt ?? e.at;
  const y = arbor.y + middle.y + e.balanceRadius * 0.86;
  return { at: [arbor.x + middle.x, y, level + front * e.width], level };
}

/** Pixels between two dots: the least for a new one, and the least for one that is there already. */
const [ROOM, LEFT] = [22, 15];

/** Which dots have room beside those before them. One that is there stays, until it really is in the way. */
export function sparse(spots: { id: string; x: number; y: number }[], shown: Set<string>, first?: string) {
  const kept: { x: number; y: number }[] = [];
  const ids = new Set<string>();
  const rank = (id: string) => (id === first ? 0 : shown.has(id) ? 1 : 2);
  for (const s of [...spots].sort((a, b) => rank(a.id) - rank(b.id))) {
    const least = shown.has(s.id) ? LEFT : ROOM;
    if (s.id !== first && kept.some((k) => Math.hypot(k.x - s.x, k.y - s.y) < least)) continue;
    kept.push(s);
    ids.add(s.id);
  }
  return ids;
}

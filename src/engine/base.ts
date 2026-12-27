import { caseOf, fittingsOf } from './case';
import { type Base, type Design, type EscapementPart, KITS, type Point } from './design';
import { type Bounds, boundsOf, discsOf, mainPlate, rangeOf, staffsOf } from './frame';
import type { Vec2 } from './gear';
import { isOpen } from './openframe';
import { plateDistance, plateReach } from './outline';
import { railsOf, trackOf } from './parts/rails';
import { bobDepth } from './pendulum';
import { solidsOf } from './solids';

const tidy = (v: number) => Number(v.toFixed(4)) || 0;

/** A new one, with every size left to the design. */
export const newBase = (design: Design): Base => ({
  name: 'Base',
  material: 'oak',
  thickness: tidy(KITS[design.kind].bridge.radius * 0.45),
  // Under a watch in its case and a clock on its board, a round one looks at home.
  ...(design.case || pendulumOf(design) ? { round: true } : {}),
  ...(pendulumOf(design) ? { board: true } : {}),
});

/** The pendulum of a clock, which needs a board or a wall behind it to swing before. */
export const pendulumOf = (design: Design) =>
  design.parts.find((p): p is EscapementPart => p.kind === 'escapement' && p.type === 'deadbeat');

/** Stands a design up on a base of its own. */
export const withBase = (design: Design, base: Base = newBase(design)): Design => ({
  ...design,
  pose: 'upright',
  base,
});

export const updateBase = (design: Design, patch: Partial<Base>): Design =>
  design.base ? { ...design, base: { ...design.base, ...patch } } : design;

export function withoutBase(design: Design): Design {
  const { base: _base, ...rest } = design;
  return rest;
}

/** Air between the slab and what hangs lowest over it, when nobody has set another one. */
export function usualAir(design: Design): number {
  const shell = caseOf(design);
  return tidy(
    shell ? shell.inner * 0.25 : KITS[design.kind].bridge.radius * (design.base?.board ? 1.2 : 1.8),
  );
}

/** Where the base of a standing design is, mm. In a design that stands, y goes up and z comes to the front. */
export interface Stand {
  base: Base;
  left: number;
  right: number;
  /** The slab, from the table up. */
  bottom: number;
  top: number;
  back: number;
  front: number;
  air: number;
  /** Legs from the main plate down to a foot on the slab. */
  legs: { x: number; y: number }[];
  /** Their middle, and how thick they are. */
  z: number;
  leg: number;
  foot: { radius: number; height: number };
  /** A board behind a clock instead of legs, from the slab up. */
  board?: Board;
}

/** A board that a clock hangs on, with posts from it to the main plate. */
export interface Board {
  left: number;
  right: number;
  top: number;
  back: number;
  front: number;
  posts: Point[];
  post: number;
}

const known = new WeakMap<Design, Stand | null>();

/** Null for a design without a base, one that lies flat, and one that has nothing to stand on it. */
export function standOf(design: Design): Stand | null {
  const found = known.get(design);
  if (found !== undefined) return found;
  const made = findStand(design);
  known.set(design, made);
  return made;
}

function findStand(design: Design): Stand | null {
  const { base } = design;
  const plate = mainPlate(design);
  const box = boundsOf(design);
  if (!base || design.pose !== 'upright' || !plate || !box) return null;
  const size = KITS[design.kind].bridge.radius;
  const range = rangeOf(design);
  const air = base.air ?? usualAir(design);
  const above = box.bottom - air;
  const wide = box.right - box.left;
  const shell = caseOf(design);
  const board = boardOf(design);
  const leg = shell
    ? shell.inner * 0.031
    : Math.min(size * 0.27, Math.max(plate.thickness * 0.75, size * 0.12));
  const foot = shell
    ? { radius: shell.inner * 0.22, height: shell.inner * 0.025 }
    : { radius: leg * 4, height: leg * 0.8 };
  // A strap hangs down behind the leg that carries its watch.
  const fit = shell && fittingsOf(shell);
  const z = !shell
    ? plate.z + plate.thickness / 2
    : shell.middle + (fit?.style === 'wrist' ? shell.front * (fit.strap.thick + leg) : 0);
  const legs = board
    ? []
    : shell
      ? [{ x: shell.x, y: tidy(shell.y - (shell.inner + shell.outer) / 2) }]
      : legsOf(design, leg, z);
  const middle = shell ? shell.x : tidy((box.left + box.right) / 2);
  const reach = Math.max(...legs.map((l) => Math.abs(l.x - middle)), 0) + foot.radius * 1.3;
  const width =
    base.width ?? tidy(shell ? shell.inner * 1.7 : Math.max(wide * (board ? 1.1 : 0.9), reach * 2));
  // As deep as the machine and its feet, so that it cannot tip over.
  const [back, front] = [
    Math.min(range.low, board?.back ?? z - foot.radius * 1.3),
    Math.max(range.high, board ? range.low : z + foot.radius * 1.3),
  ];
  const deep = base.round ? width : (base.depth ?? tidy(front - back));
  const centre = base.round && legs.length > 0 ? z : (back + front) / 2;
  return {
    ...{ base, air, legs, z, leg, foot },
    ...(board && { board }),
    ...{ left: middle - width / 2, right: middle + width / 2 },
    ...{ bottom: tidy(above - base.thickness), top: tidy(above) },
    ...{ back: centre - deep / 2, front: centre + deep / 2 },
  };
}

/** Null unless a clock with a pendulum stands. On a base it can have legs instead. */
export function boardOf(design: Design): Board | null {
  const [swing, plate, box] = [pendulumOf(design), mainPlate(design), boundsOf(design)];
  if (!swing || !plate || !box || design.pose !== 'upright' || (design.base && !design.base.board))
    return null;
  const { gap, detail, bridge } = KITS[design.kind];
  const reach = plateReach(plate);
  // The pendulum swings between the back plate and the board.
  const front = rangeOf(design).low - Math.max(32 / detail, 2 * bobDepth(swing) + 3 * gap);
  const side = reach * 0.62;
  return {
    ...{ left: plate.x - reach * 0.92, right: plate.x + reach * 0.92, top: box.top },
    ...{ back: front - 8 / detail, front },
    posts: [-1, 1].flatMap((sx) => [-1, 1].map((sy) => ({ x: plate.x + sx * side, y: plate.y + sy * side }))),
    post: Math.min(4 / detail, bridge.radius * 0.5),
  };
}

/** The edge of such a board seen from the front, with soft corners, from the slab up. */
export function boardOutline({ left, right, top }: Board, floor: number): Vec2[] {
  const soft = (v: number) => Math.sign(v) * Math.abs(v) ** 0.14;
  return Array.from({ length: 160 }, (_, i): Vec2 => {
    const a = (i / 160) * 2 * Math.PI;
    return [
      (left + right) / 2 + ((right - left) / 2) * soft(Math.cos(a)),
      (floor + top) / 2 + ((top - floor) / 2) * soft(Math.sin(a)),
    ];
  });
}

/** Where the posts of such a board meet the main plate. */
export const boardPosts = (design: Design): Point[] => boardOf(design)?.posts ?? [];

/** Two legs, or a single one under a narrow design, where nothing behind or before the plate is in their way. */
function legsOf(design: Design, leg: number, z: number): Point[] {
  const plate = mainPlate(design);
  if (!plate) return [];
  const size = KITS[design.kind].bridge.radius;
  const [low, high] = [z - leg, z + leg];
  const near = [
    ...discsOf(design).map((d) => ({ x: d.x, y: d.y, r: d.radius, low: d.low, high: d.high })),
    ...solidsOf(design)
      .filter((s) => s.lying)
      .map((s) => {
        const [r, mid] = [Math.max(...s.wide), (s.low + s.high) / 2];
        const { o, d } = s.axis;
        const long = Math.max((s.high - s.low) / 2, r);
        return { x: o[0] + d[0] * mid, y: o[1] + d[1] * mid, r: long, low: o[2] - r, high: o[2] + r };
      }),
  ].filter((d) => d.high > low + 1e-6 && d.low < high - 1e-6);
  const clear = (p: Point) => near.every((d) => Math.abs(d.x - p.x) > d.r + leg || d.y - d.r > p.y);
  const spots = isOpen(plate) ? heldBy(design) : edgeOf(design, leg);
  const byX = spots.sort((a, b) => a.x - b.x);
  const free = byX.filter(clear);
  const pick = free.length > 0 ? free : byX;
  const [first, last] = [pick[0], pick.at(-1)];
  if (!first || !last) return [{ x: plate.x, y: plate.y }];
  return last.x - first.x > size * 2.7 ? [first, last] : [pick[Math.floor(pick.length / 2)] as Point];
}

/** Arbors that the frame holds. Several in one place count once. */
function heldBy(design: Design): Point[] {
  const plate = mainPlate(design);
  const all = staffsOf(design).filter((s) => s.bearings.some((b) => b.id === plate?.id));
  return all
    .filter((s, i) => all.findIndex((o) => Math.hypot(o.x - s.x, o.y - s.y) < 1e-3) === i)
    .map(({ x, y }) => ({ x, y }));
}

/** Places along the lower edge of a solid plate. */
function edgeOf(design: Design, leg: number): Point[] {
  const plate = mainPlate(design);
  if (!plate) return [];
  const { shape } = plate;
  const half =
    shape.type === 'round'
      ? shape.radius
      : shape.type === 'rect'
        ? shape.width / 2
        : Math.max(...shape.points.map((p) => Math.abs(p.x))) + shape.radius;
  const tall = shape.type === 'round' ? shape.radius : shape.type === 'rect' ? shape.height / 2 : half;
  return [-0.7, -0.6, -0.5, -0.4, -0.3, 0.3, 0.4, 0.5, 0.6, 0.7].flatMap((share) => {
    const x = plate.x + share * half;
    for (let y = plate.y - tall; y < plate.y + tall; y += leg / 2)
      if (plateDistance(plate, { x, y }) < -leg) return [{ x: tidy(x), y: tidy(y + leg) }];
    return [];
  });
}

/** Whether a point of the drawing lies on the slab or on a leg. */
export function isOnStand(
  { left, right, bottom, top, legs, leg, board }: Stand,
  p: Point,
  near: number,
): boolean {
  if (board && p.x > board.left && p.x < board.right && p.y > top && p.y < board.top) return true;
  if (p.x > left - near && p.x < right + near && p.y > bottom - near && p.y < top + near) return true;
  return legs.some((l) => Math.abs(p.x - l.x) < Math.max(leg, near) && p.y > top && p.y < l.y);
}

/** Edges of a design with its base. */
export function wholeBounds(design: Design): Bounds | null {
  const [box, stand, rails] = [boundsOf(design), standOf(design), railsOf(design)];
  if (box && rails) return { ...box, bottom: Math.min(box.bottom, rails.level - trackOf(rails).high) };
  if (!box || !stand) return box;
  return {
    left: Math.min(box.left, stand.left),
    right: Math.max(box.right, stand.right),
    bottom: Math.min(box.bottom, stand.bottom),
    top: box.top,
  };
}

/** Lowest and highest point of a design with its base. */
export function wholeRange(design: Design): { low: number; high: number } {
  const [range, stand, rails] = [rangeOf(design), standOf(design), railsOf(design)];
  if (rails) {
    const { sleeper, middle } = trackOf(rails);
    return {
      low: Math.min(range.low, middle - sleeper.long / 2),
      high: Math.max(range.high, middle + sleeper.long / 2),
    };
  }
  if (!stand) return range;
  return { low: Math.min(range.low, stand.back), high: Math.max(range.high, stand.front) };
}

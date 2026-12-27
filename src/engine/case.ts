import type { Case, CaseStyle, Design, Point } from './design';
import { discsOf, mainPlate, top } from './frame';
import type { Vec2 } from './gear';
import { capsule, circle, plateReach } from './outline';
import { crownOutside } from './parts/crown';

/** What goes around a movement. The player finds the buttons by these words. */
export const CASES: Record<CaseStyle | 'none', string> = {
  ...{ none: 'No case', pocket: 'Pocket watch', wrist: 'Wristwatch' },
};

/** Where the case of a watch is, mm. */
export interface Shell extends Point {
  case: Case;
  /** Radius of the room for the movement, and of the case from outside. */
  inner: number;
  outer: number;
  low: number;
  high: number;
  middle: number;
  /** The side that the dial is on: 1 is up, -1 is down. */
  front: 1 | -1;
  /** A step inside that the edge of the dial sits in: its radius, and the height where it begins. */
  lip?: { radius: number; from: number };
  /** The dial that sits in it. */
  holds?: string;
}

export function updateCase(design: Design, patch: Partial<Case>): Design {
  return design.case ? crownOutside({ ...design, case: { ...design.case, ...patch } }) : design;
}
export function withoutCase(design: Design): Design {
  const { case: _case, ...rest } = design;
  return design.case ? crownOutside(rest) : design;
}
/** A case of another style, none at all, or a new one. What was set stays. */
export function caseAs(design: Design, style: CaseStyle | 'none'): Design {
  if ((design.case?.style ?? 'none') === style) return design;
  if (style === 'none') return withoutCase(design);
  const fresh: Case = { name: 'Case', style, material: 'brass' };
  return crownOutside({ ...design, case: design.case ? { ...design.case, style } : fresh });
}

const known = new WeakMap<Design, Shell | null>();

/** Null for a design without a case, and one that has no plate yet that could sit in it. */
export function caseOf(design: Design): Shell | null {
  const found = known.get(design);
  if (found !== undefined) return found;
  const made = findCase(design);
  known.set(design, made);
  return made;
}

function findCase(design: Design): Shell | null {
  const plate = mainPlate(design);
  if (!design.case || !plate || design.kind !== 'watch') return null;
  const { x, y } = plate;
  const dial = design.plates.find((p) => p.role === 'dial');
  const off = dial ? Math.hypot(dial.x - x, dial.y - y) : 0;
  const inner = Math.max(plateReach(plate), dial ? off + plateReach(dial) : 0);
  const wall = design.case.wall ?? usualWall(inner);
  // The crown reaches out through the case, so it does not count.
  const ends = [
    ...design.plates.flatMap((p) => [p.z, top(p)]),
    ...discsOf(design).flatMap((d) => (d.staffId.endsWith('/crown') ? [] : [d.low, d.high])),
  ];
  const air = inner * 0.012;
  const [low, high] = [Math.min(...ends) - air, Math.max(...ends) + air];
  const front = design.face === 'over' ? 1 : -1;
  const sits = dial !== undefined && off < 1e-3;
  return {
    ...{ case: design.case, x, y, inner, outer: inner + wall, low, high, middle: (low + high) / 2, front },
    ...(sits && {
      lip: { radius: plateReach(dial), from: front > 0 ? dial.z : top(dial) },
      holds: dial.id,
    }),
  };
}
const usualWall = (inner: number) => Number((inner * 0.08).toPrecision(2));

/**
 * What a case has on its outside, counted from its middle: the pendant with crown and bow of a pocket watch, or the
 * crown, the lugs and the ends of the strap of a wristwatch. The sizes follow from the movement.
 */
export function fittingsOf({ inner: r, outer, front, case: { style } }: Shell) {
  const crown = { radius: r * 0.08, length: r * 0.088 };
  if (style === 'pocket')
    return {
      style,
      neck: { radius: r * 0.052, from: outer - r * 0.03, to: outer + r * 0.067 },
      crown: { ...crown, from: outer + r * 0.062 },
      bow: { at: outer + r * 0.119, radius: r * 0.161, wire: r * 0.0187 },
      top: outer + r * 0.3,
    };
  const [lugAt, lug] = [r * 0.425, { radius: r * 0.057, from: r * 0.92, to: outer + r * 0.057 }];
  // The strap falls away to the back in one curve.
  const strap = { half: r * 0.34, thick: r * 0.023, bend: r * 0.61, turn: 1.25, from: outer - r * 0.016 };
  const end = strap.bend + strap.thick;
  return {
    ...{ style, lugAt, lug, strap },
    crown: { ...crown, radius: r * 0.088, from: outer - r * 0.01 },
    top: strap.from + end * Math.sin(strap.turn),
    back: -front * (strap.bend * (1 - Math.cos(strap.turn)) + strap.thick),
  };
}

/** A piece of a case as it is seen from the front, where it is in the design. Holes follow after the edge. */
export interface CaseShape {
  what: 'strap' | 'metal';
  loops: Vec2[][];
}

/** Everything of a case as it is seen from the front, from the back to the front. */
export function shapesOf(shell: Shell, crowned: boolean): CaseShape[] {
  const { x, y, inner, outer } = shell;
  const fit = fittingsOf(shell);
  const put = (loop: Vec2[]) => loop.map(([a, b]): Vec2 => [a + x, b + y]);
  const box = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
    ...([
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ] as Vec2[]),
  ];
  const metal = (...loops: Vec2[][]): CaseShape => ({ what: 'metal', loops: loops.map(put) });
  const ring = metal(circle(outer), circle(inner));
  const { crown } = fit;
  const end = crown.from + crown.length;
  if (fit.style === 'pocket') {
    const { neck, bow } = fit;
    const loop = (r: number) => circle(r, 64).map(([a, b]): Vec2 => [a, b + bow.at]);
    return [
      metal(loop(bow.radius + bow.wire), loop(bow.radius - bow.wire)),
      metal(box(-neck.radius, neck.from, neck.radius, neck.to)),
      ...(crowned ? [] : [metal(box(-crown.radius, crown.from, crown.radius, end))]),
      ring,
    ];
  }
  const { lug, lugAt, strap, top: far } = fit;
  return [
    ...[1, -1].flatMap((side): CaseShape[] => [
      { what: 'strap', loops: [put(box(-strap.half, side * strap.from, strap.half, side * far))] },
      ...[-lugAt, lugAt].map((at) => metal(capsule(at, side * lug.from, at, side * lug.to, lug.radius))),
    ]),
    ...(crowned ? [] : [metal(box(crown.from, -crown.radius, end, crown.radius))]),
    ring,
  ];
}

/** Whether the design has a crown of its own that winds it. Then the case needs none. */
export const hasCrown = (design: Design) => design.parts.some((p) => p.kind === 'crown');

/** How far a case reaches, with everything on it. */
export function caseBox(design: Design) {
  const shell = caseOf(design);
  if (!shell) return null;
  const { x, y, outer, low, high, middle } = shell;
  const fit = fittingsOf(shell);
  const back = fit.style === 'wrist' ? middle + fit.back : middle;
  const right = fit.style === 'wrist' && !hasCrown(design) ? fit.crown.from + fit.crown.length : outer;
  return {
    ...{ left: x - outer, right: x + right, top: y + fit.top },
    bottom: y - (fit.style === 'wrist' ? fit.top : outer),
    ...{ low: Math.min(low, back), high: Math.max(high, back) },
  };
}

/** Whether a point of the drawing lies on the metal of the case. */
export const isOnCase = ({ x, y, inner, outer }: Shell, p: Point, near: number) => {
  const d = Math.hypot(p.x - x, p.y - y);
  return d > inner - near / 4 && d < outer + near;
};

/** Parts that reach out of the case, other than the crown. */
export function outOfCase(design: Design): string[] {
  const shell = caseOf(design);
  if (!shell) return [];
  const { x, y, inner } = shell;
  const ids = discsOf(design)
    .filter((d) => !d.staffId.endsWith('/crown') && Math.hypot(d.x - x, d.y - y) + d.radius > inner * 1.001)
    .map((d) => d.partId);
  return [...new Set(ids)];
}

import {
  addArbor,
  addHand,
  addMotionWork,
  addPlate,
  addTourbillon,
  type GearSettings,
  type GearSpot,
  type Grip,
  gearSpot,
  type Made,
  NEW_ARBOR,
  placeGear,
} from './compose';
import { arborOf, type Design, KITS, type Part, type Point } from './design';
import type { Staff } from './frame';
import { PARTS } from './parts';
import { withFloor } from './support';
import { gearTarget, type Load, type Target, targetsAt } from './target';

/**
 * What a click on the drawing does. The plan, the 3D view and whoever builds the examples step by step all come
 * through here, so that an example is built in the same way as a person builds it.
 */
export type Tool =
  | 'select'
  | Drawn
  | 'base'
  | 'case'
  | 'bridge'
  | 'arbor'
  | 'gear'
  | 'hands'
  | 'seconds'
  | 'day'
  | 'tourbillon'
  | 'measure'
  /** Puts a part of this kind on an arbor. */
  | Exclude<Part['kind'], 'hand'>;

/** Tools that draw a plate or a frame with a drag. */
export type Drawn = 'plate' | 'rect' | 'frame';
export const isDrawn = (tool: Tool): tool is Drawn => tool === 'plate' || tool === 'rect' || tool === 'frame';

/** The tool that was picked up, and what is known besides. */
export interface InHand {
  tool: Tool;
  gear: GearSettings;
  /** What is selected. It comes first where several arbors stand in line. */
  selected?: string | undefined;
  /** The arbor that was clicked first, with a tool that joins two of them. */
  first: string | null;
}

/** What is known about a click besides its place. */
export interface Click {
  grip: Grip;
  /** The nearest place that attracts the pointer. */
  settle: (p: Point) => Point;
  /** The list of arbors that is open, and the one that was pointed at in it. */
  menu: Target | null;
  wish: string | null;
}

export interface Found {
  spot: GearSpot | null;
  target: Target | null;
}

type Adder = {
  load: Load;
  add: (design: Design, arborId: string) => Made;
  /** For a part between two arbors, which takes two clicks. */
  join?: ((design: Design, arborId: string, otherId: string) => Made) | undefined;
  refuse?: ((design: Design, arborId: string, otherId: string) => string | null) | undefined;
  second?: string | undefined;
  stays?: boolean | undefined;
};

/** What a tool puts on an arbor, if it does. */
export function adderOf(tool: Tool): Adder | undefined {
  if (tool === 'hands') return { load: 'gear', add: addMotionWork };
  if (tool === 'day') return { load: 'hand', add: (d, arborId) => addHand(d, arborId, 'day') };
  if (tool === 'tourbillon') return { load: 'escapement', add: addTourbillon };
  if (tool === 'seconds') return { load: 'hand', add: (d, arborId) => addHand(d, arborId, 'second') };
  if (!(tool in PARTS)) return undefined;
  const { add, join, refuse, tool: entry } = PARTS[tool as Part['kind']];
  return add && { load: tool as Load, add, join, refuse, second: entry?.second, stays: entry?.stays };
}

/** What the tool in hand puts on an arbor, if it does. */
export const loadOf = (tool: Tool) => (tool === 'gear' ? 'gear' : adderOf(tool)?.load);

// ---------------------------------------------------------------- what attracts the pointer

/** How near the pointer has to be to something that attracts it, in pixels. */
const PULL = 14;

/** The grid that snapping uses: finer when zoomed in. */
export function gridStep(k: number, base: number): number {
  let step = base;
  while (step * k < 7) step *= 2;
  while (step * k > 60) step /= 5;
  return step;
}

/** What attracts a pointer where a millimetre is `k` pixels long. */
export const gripAt = (design: Design, k: number, snap: boolean, free: boolean): Grip => ({
  ...{ reach: PULL / k, free },
  grid: snap ? gridStep(k, KITS[design.kind].grid) : 0,
});

/** An arbor near the pointer, or else the grid. */
export function settleAt(staffs: Staff[], p: Point, near: number, grid: number): Point {
  const staff = staffs.find((s) => Math.hypot(s.x - p.x, s.y - p.y) < near);
  if (staff) return { x: staff.x, y: staff.y };
  return grid > 0 ? { x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid } : p;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** What a click with the tool in hand would find at a point. */
export function seek(own: Design, p: Point, hand: InHand, click: Omit<Click, 'settle'>): Found {
  const { tool, gear, selected } = hand;
  const { grip, menu, wish } = click;
  const load = loadOf(tool);
  if (!load) return { spot: null, target: null };
  const design = withFloor(own, p);
  if (tool !== 'gear') return { spot: null, target: targetsAt(design, load, p, grip.reach, selected) };
  const found = gearTarget(design, gear, p, grip, selected);
  if (!wish) return found;
  const there = found.target ? p : (menu?.at ?? p);
  return { ...found, spot: gearSpot(design, gear, there, grip, wish) };
}

// ---------------------------------------------------------------- what a click makes

/** A new arbor on an empty spot. The second one of a pair points the same way as the first. */
export function arborFor(design: Design, at: Point, firstId: string | null, inLine?: string): Made {
  const first = design.arbors.find((a) => a.id === firstId);
  if (!first) return addArbor(design, at, inLine ? { inLine } : {});
  const { lying, diameter } = first;
  if (!lying) return addArbor(design, at, { diameter });
  const t = (lying.angle * Math.PI) / 180;
  const across = (at.y - first.y) * Math.cos(t) - (at.x - first.x) * Math.sin(t);
  const spot = { x: first.x - across * Math.sin(t), y: first.y + across * Math.cos(t) };
  return addArbor(design, spot, { diameter, lying });
}

/** The arbor that a part goes on. On an empty spot it gets one of its own. */
export function arborHere(design: Design, p: Point, hand: InHand, click: Click): Made {
  const found = click.menu ?? seek(design, p, hand, click).target;
  const best = click.wish ?? found?.choices[0]?.id;
  if (best && best !== NEW_ARBOR) return { design, id: best };
  const host = found && design.arbors.find((a) => !a.lying && distance(a, found.at) < 1e-3);
  return arborFor(design, found?.at ?? click.settle(p), hand.first, host?.id);
}

export function loneArbor(design: Design, p: Point, { grip, settle }: Pick<Click, 'grip' | 'settle'>): Made {
  const host = design.arbors.find((a) => !a.lying && distance(a, p) < grip.reach * 0.65);
  return addArbor(design, settle(p), host ? { inLine: host.id } : {});
}

/** A plate drawn from one point to another. A click without a drag gives the usual size. */
export function drawnPlate(design: Design, tool: Tool, from: Point, to: Point): Made {
  const usual = KITS[design.kind].plate.radius;
  const r = distance(from, to);
  const small = r < usual * 0.05;
  if (tool === 'plate')
    return addPlate(design, { type: 'round', radius: Number((small ? usual : r).toFixed(2)) }, from);
  const [width, height] = small
    ? [usual * 2, usual * 1.2]
    : [Math.abs(to.x - from.x), Math.abs(to.y - from.y)];
  return addPlate(
    design,
    { type: 'rect', width: Number(width.toFixed(2)), height: Number(height.toFixed(2)) },
    small ? from : { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
    'plate',
    tool === 'frame',
  );
}

/** What came of a click: something new, the first of two arbors, or a reason why it cannot be. */
export type Placed =
  | (Made & {
      as: 'made';
      /** The tool stays in the hand for the next one. */
      stays: boolean;
    })
  | (Made & { as: 'first' })
  | { as: 'refused'; why: string };

/**
 * Uses a tool that belongs on an arbor. One that joins two arbors remembers the first and waits for the
 * second. The design can have a new arbor in it that nobody has seen yet.
 */
export function use(design: Design, arborId: string, { tool, first }: InHand): Placed | null {
  const adder = adderOf(tool);
  if (!adder) return null;
  const { add, join, refuse, stays = false } = adder;
  if (!join) return { as: 'made', stays, ...add(design, arborId) };
  if (first === null || !design.arbors.some((a) => a.id === first))
    return { as: 'first', design, id: arborId };
  const why = refuse?.(design, first, arborId);
  return why ? { as: 'refused', why } : { as: 'made', stays: false, ...join(design, first, arborId) };
}

/** Uses the tool in hand on an arbor that was chosen by its name. */
export function useOn(design: Design, arborId: string, hand: InHand): Placed | null {
  if (hand.tool !== 'gear') return use(design, arborId, hand);
  const spot = gearSpot(design, hand.gear, arborOf(design, arborId), { reach: 0, grid: 0 }, arborId);
  return { as: 'made', stays: true, ...placeGear(design, spot) };
}

/** A click with a tool that places something. Null when the tool does not do that. */
export function click(own: Design, p: Point, hand: InHand, how: Click): Placed | null {
  const { tool } = hand;
  if (isDrawn(tool)) {
    const at = how.settle(p);
    return { as: 'made', stays: false, ...drawnPlate(own, tool, at, at) };
  }
  // The first part of a design comes with the plate that it stands on.
  const design = withFloor(own, how.settle(p));
  if (tool === 'arbor') return { as: 'made', stays: true, ...loneArbor(design, p, how) };
  if (tool === 'gear') {
    const { spot } = seek(design, p, hand, how);
    return spot && { as: 'made', stays: true, ...placeGear(design, spot) };
  }
  if (!adderOf(tool)) return null;
  const on = arborHere(design, p, hand, how);
  return use(on.design, on.id, hand);
}

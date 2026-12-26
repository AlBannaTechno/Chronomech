import {
  addArbor,
  addHand,
  addMotionWork,
  addPlate,
  addTourbillon,
  type GearSpot,
  type Grip,
  gearSpot,
  type Made,
  NEW_ARBOR,
  placeGear,
} from '../engine/compose';
import { type Arbor, arborOf, type Design, KITS, type Part, type Point } from '../engine/design';
import { linksOf, PARTS } from '../engine/parts';
import { withFloor } from '../engine/support';
import { gearTarget, type Load, type Target, targetsAt } from '../engine/target';
import { type Tool, useStore } from '../state/store';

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

/** Takes over a changed design with something new in it, and says when a plate had to give way. */
export function put(before: Design, made: Made, keep = false) {
  const { edit, set } = useStore.getState();
  edit(made.design, [made.id]);
  const risen = made.design.plates.filter((p) =>
    before.plates.some((q) => q.id === p.id && p.role !== 'dial' && Math.abs(q.z - p.z) > 1e-6),
  );
  set({
    ...(keep ? {} : { tool: 'select' }),
    ...(risen.length > 0
      ? { notice: `${risen.map((p) => p.name).join(' and ')} moved up to make room.` }
      : {}),
  });
}

/** Whether the tool in use can be put on an arbor by choosing it in a list or in the section. */
export const wantsArbor = (tool: Tool) => tool === 'gear' || adderOf(tool) !== undefined;

/** Uses the tool in hand on an arbor that was chosen by name. */
export function placeOn(arborId: string) {
  const { design, tool, gear } = useStore.getState();
  if (tool === 'gear') {
    const at = arborOf(design, arborId);
    put(design, placeGear(design, gearSpot(design, gear, at, { reach: 0, grid: 0 }, arborId)), true);
    return;
  }
  apply(design, arborId);
}

/**
 * Uses a tool that belongs on an arbor. One that joins two arbors remembers the first and waits for the
 * second. The design can have a new arbor in it that is not in the store yet.
 */
export function apply(design: Design, arborId: string) {
  const store = useStore.getState();
  const tool = adderOf(store.tool);
  if (!tool) return;
  if (!tool.join) return put(store.design, tool.add(design, arborId), tool.stays);
  const { first } = store;
  if (first === null || !design.arbors.some((a) => a.id === first)) {
    if (design !== store.design) store.edit(design, [arborId]);
    store.set({ first: arborId, selection: [arborId], notice: null });
    return;
  }
  const no = tool.refuse?.(design, first, arborId);
  if (no) store.set({ notice: no });
  else put(store.design, tool.join(design, first, arborId));
}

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

// ---------------------------------------------------------------- a click with a tool, in the plan or in 3D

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

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** What the tool in hand puts on an arbor, if it does. */
export const loadOf = (tool: Tool) => (tool === 'gear' ? 'gear' : adderOf(tool)?.load);

/** What a click with the tool in hand would find at a point. */
export function seekAt(own: Design, p: Point, { grip, menu, wish }: Omit<Click, 'settle'>): Found {
  const { tool, gear, selection } = useStore.getState();
  const load = loadOf(tool);
  if (!load) return { spot: null, target: null };
  const design = withFloor(own, p);
  if (tool !== 'gear') return { spot: null, target: targetsAt(design, load, p, grip.reach, selection[0]) };
  const found = gearTarget(design, gear, p, grip, selection[0]);
  if (!wish) return found;
  const there = found.target ? p : (menu?.at ?? p);
  return { ...found, spot: gearSpot(design, gear, there, grip, wish) };
}

/** The arbor that a part goes on. On an empty spot it gets one of its own. */
function arborHere(design: Design, p: Point, click: Click): { design: Design; arborId: string } {
  const found = click.menu ?? seekAt(design, p, click).target;
  const best = click.wish ?? found?.choices[0]?.id;
  if (best && best !== NEW_ARBOR) return { design, arborId: best };
  const host = found && design.arbors.find((a) => !a.lying && distance(a, found.at) < 1e-3);
  const { first } = useStore.getState();
  const made = arborFor(design, found?.at ?? click.settle(p), first, host?.id);
  return { design: made.design, arborId: made.id };
}

function loneArbor(design: Design, p: Point, { grip, settle }: Click): Made {
  const host = design.arbors.find((a) => !a.lying && distance(a, p) < grip.reach * 0.65);
  return addArbor(design, settle(p), host ? { inLine: host.id } : {});
}

/** A click with a tool that places something. False when the tool does not do that. */
export function placeAt(own: Design, p: Point, click: Click): boolean {
  const { tool } = useStore.getState();
  const draws = tool === 'plate' || tool === 'rect';
  // The first part of a design comes with the plate that it stands on.
  const design = draws ? own : withFloor(own, click.settle(p));
  if (tool === 'arbor') put(design, loneArbor(design, p, click), true);
  else if (tool === 'gear') {
    const { spot } = seekAt(design, p, click);
    if (spot) put(design, placeGear(design, spot), true);
    return spot !== null;
  } else if (tool === 'plate' || tool === 'rect') {
    const at = click.settle(p);
    put(design, drawnPlate(design, tool, at, at));
  } else if (adderOf(tool)) {
    const on = arborHere(design, p, click);
    apply(on.design, on.arborId);
  } else return false;
  return true;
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
  );
}

/** Something that a click would add: a small design with it, and which things in that are new. */
export interface Coming {
  design: Design;
  fresh: string[];
  clash: boolean;
}

/** What a click would add, to be shown before it is there. Null when that is nothing yet. */
export function comingAt(own: Design, p: Point, click: Click, spot: GearSpot | null): Coming | null {
  const { tool, first } = useStore.getState();
  const design = tool === 'plate' || tool === 'rect' ? own : withFloor(own, click.settle(p));
  const kit = KITS[design.kind];
  if (tool === 'plate' || tool === 'rect') {
    const at = click.settle(p);
    return only(design, drawnPlate(design, tool, at, at).design);
  }
  if (tool === 'arbor') return only(design, loneArbor(design, p, click).design);
  if (tool === 'gear') {
    if (!spot) return null;
    const lying = spot.arborId ? arborOf(design, spot.arborId).lying : spot.lying;
    const arbor: Arbor = {
      ...{ id: 'new arbor', name: '', x: spot.x, y: spot.y, diameter: kit.arbor, hold: 'pivots' },
      ...(lying ? { lying } : {}),
    };
    const gear = { ...spot.gear, id: 'new gear', name: '', arborId: arbor.id } as Part;
    return {
      design: { ...design, plates: [], groups: [], arbors: [arbor], parts: [gear] },
      fresh: spot.arborId ? [gear.id] : [gear.id, arbor.id],
      clash: spot.clash,
    };
  }
  const adder = adderOf(tool);
  if (!adder) return null;
  const on = arborHere(design, p, click);
  if (!adder.join) return only(design, adder.add(on.design, on.arborId).design);
  const start = design.arbors.some((a) => a.id === first) ? first : null;
  if (start === null) return only(design, on.design);
  if (start === on.arborId || adder.refuse?.(on.design, start, on.arborId)) return null;
  return only(design, adder.join(on.design, start, on.arborId).design);
}

/** What is in one version of a design and not in the other, with the arbors that it needs. */
function only(before: Design, after: Design): Coming | null {
  const known = new Set([...before.plates, ...before.arbors, ...before.parts].map((i) => i.id));
  const isNew = (i: { id: string }) => !known.has(i.id);
  const fresh = [...after.plates, ...after.arbors, ...after.parts].filter(isNew);
  if (fresh.length === 0) return null;
  const arbors = new Set(after.arbors.filter(isNew).map((a) => a.id));
  const needs = (p: Part) => [p.arborId, ...linksOf(p)];
  for (const p of after.parts.filter(isNew)) for (const id of needs(p)) arbors.add(id);
  // A part that stands on one of them can reach over to another one. A set takes in what is added on the way.
  for (const id of arbors)
    for (const p of after.parts) if (needs(p).includes(id)) for (const other of needs(p)) arbors.add(other);
  return {
    design: {
      ...{ ...after, groups: [], plates: after.plates.filter(isNew) },
      arbors: after.arbors.filter((a) => arbors.has(a.id)),
      parts: after.parts.filter((p) => arbors.has(p.arborId)),
    },
    fresh: fresh.map((i) => i.id),
    clash: false,
  };
}

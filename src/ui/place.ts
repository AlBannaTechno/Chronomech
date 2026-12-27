import type { GearSpot, Made } from '../engine/compose';
import { type Arbor, arborOf, type Design, KITS, type Part, type Point } from '../engine/design';
import {
  adderOf,
  arborHere,
  type Click,
  click as clickWith,
  drawnPlate,
  type Found,
  type InHand,
  loneArbor,
  type Placed,
  seek,
  type Tool,
  useOn,
} from '../engine/hand';
import { linksOf } from '../engine/parts';
import { withFloor } from '../engine/support';
import { useStore } from '../state/store';

export { adderOf, type Click, drawnPlate, type Found, loadOf } from '../engine/hand';

/** The tool that is picked up now. */
function inHand(): InHand {
  const { tool, gear, selection, first } = useStore.getState();
  return { tool, gear, first, selected: selection[0] };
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

/** Shows what came of a click. */
function take(design: Design, placed: Placed) {
  const store = useStore.getState();
  if (placed.as === 'refused') store.set({ notice: placed.why });
  else if (placed.as === 'made') put(design, placed, placed.stays);
  else {
    if (placed.design !== store.design) store.edit(placed.design, [placed.id]);
    store.set({ first: placed.id, selection: [placed.id], notice: null });
  }
}

/** Whether the tool in use can be put on an arbor by choosing it in a list or in the section. */
export const wantsArbor = (tool: Tool) => tool === 'gear' || adderOf(tool) !== undefined;

/** Uses the tool in hand on an arbor that was chosen by name. */
export function placeOn(arborId: string) {
  const { design } = useStore.getState();
  const placed = useOn(design, arborId, inHand());
  if (placed) take(design, placed);
}

// ---------------------------------------------------------------- a click with a tool, in the plan or in 3D

/** What a click with the tool in hand would find at a point. */
export const seekAt = (own: Design, p: Point, click: Omit<Click, 'settle'>): Found =>
  seek(own, p, inHand(), click);

/** A click with a tool that places something. False when the tool does not do that. */
export function placeAt(own: Design, p: Point, click: Click): boolean {
  const placed = clickWith(own, p, inHand(), click);
  if (placed) take(own, placed);
  return placed !== null;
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
  const on = arborHere(design, p, inHand(), click);
  if (!adder.join) return only(design, adder.add(on.design, on.id).design);
  const start = design.arbors.some((a) => a.id === first) ? first : null;
  if (start === null) return only(design, on.design);
  if (start === on.id || adder.refuse?.(on.design, start, on.id)) return null;
  return only(design, adder.join(on.design, start, on.id).design);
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

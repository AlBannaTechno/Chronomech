import {
  addArbor,
  addHand,
  addMotionWork,
  addTourbillon,
  gearSpot,
  type Made,
  placeGear,
} from '../engine/compose';
import { arborOf, type Design, type Part, type Point } from '../engine/design';
import { PARTS } from '../engine/parts';
import type { Load } from '../engine/target';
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

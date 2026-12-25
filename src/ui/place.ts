import { addHand, addMotionWork, addTourbillon, gearSpot, type Made, placeGear } from '../engine/compose';
import { arborOf, type Design, type Part } from '../engine/design';
import { PARTS } from '../engine/parts';
import type { Load } from '../engine/target';
import { type Tool, useStore } from '../state/store';

type Adder = { load: Load; add: (design: Design, arborId: string) => Made };

/** What a tool puts on an arbor, if it does. */
export function adderOf(tool: Tool): Adder | undefined {
  if (tool === 'hands') return { load: 'gear', add: addMotionWork };
  if (tool === 'day') return { load: 'hand', add: (d, arborId) => addHand(d, arborId, 'day') };
  if (tool === 'tourbillon') return { load: 'escapement', add: addTourbillon };
  if (tool === 'seconds') return { load: 'hand', add: (d, arborId) => addHand(d, arborId, 'second') };
  const add = tool in PARTS ? PARTS[tool as Part['kind']].add : undefined;
  return add && { load: tool as Load, add };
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
  const add = adderOf(tool)?.add;
  if (add) put(design, add(design, arborId));
}

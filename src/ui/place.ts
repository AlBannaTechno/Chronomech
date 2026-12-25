import {
  addBrake,
  addEscapement,
  addHand,
  addMotionWork,
  addMotor,
  addPlanetary,
  addSpring,
  addWeight,
  gearSpot,
  type Made,
  placeGear,
} from '../engine/compose';
import { arborOf, type Design } from '../engine/design';
import type { Load } from '../engine/target';
import { type Tool, useStore } from '../state/store';

/** Tools that put something on an arbor. */
export const ON_ARBOR: Partial<Record<Tool, { load: Load; add: (design: Design, arborId: string) => Made }>> =
  {
    spring: { load: 'spring', add: addSpring },
    weight: { load: 'weight', add: addWeight },
    motor: { load: 'motor', add: addMotor },
    brake: { load: 'brake', add: addBrake },
    escapement: { load: 'escapement', add: addEscapement },
    planetary: { load: 'planetary', add: addPlanetary },
    hands: { load: 'gear', add: addMotionWork },
    seconds: { load: 'hand', add: (design, arborId) => addHand(design, arborId, 'second') },
  };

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
export const wantsArbor = (tool: Tool) => tool === 'gear' || ON_ARBOR[tool] !== undefined;

/** Uses the tool in hand on an arbor that was chosen by name. */
export function placeOn(arborId: string) {
  const { design, tool, gear } = useStore.getState();
  if (tool === 'gear') {
    const at = arborOf(design, arborId);
    put(design, placeGear(design, gearSpot(design, gear, at, { reach: 0, grid: 0 }, arborId)), true);
    return;
  }
  const add = ON_ARBOR[tool]?.add;
  if (add) put(design, add(design, arborId));
}

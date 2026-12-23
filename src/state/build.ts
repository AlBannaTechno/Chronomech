import {
  addGearAt,
  addStage,
  endOf,
  powerOf,
  refit,
  refusal,
  repair,
  setEnd,
  setHands,
  setPower,
} from '../engine/build';
import { addMeshingGear, addPlanetary } from '../engine/edit';
import { BRAKE, HANDS, type Machine, MOTOR } from '../engine/machine';
import { type TrayItem, useStore } from './store';
import { analyse } from './useTrain';

const errors = (machine: Machine) => analyse(machine).issues.filter((i) => i.level === 'error').length;

/** Clears up what is in the way, and says which gears had to change for it. */
export function mend(machine: Machine, selected: string | null = null): boolean {
  const { edit, set } = useStore.getState();
  const next = repair(machine);
  if (!next) return false;
  edit(next, selected);
  const grown = next.gears.filter((g) => machine.gears.some((o) => o.id === g.id && o.teeth !== g.teeth));
  if (grown.length > 0) {
    const list = grown.map((g) => `${g.label} now has ${g.teeth} teeth`).join(', ');
    set({ notice: `${list}, so that everything fits.` });
  }
  return true;
}

/** Puts a tray part on a shaft, or where it fits best when no shaft is given. Says so if it cannot. */
export function placePart(item: TrayItem, shaftId?: string) {
  const { machine, edit, set } = useStore.getState();
  const say = (notice: string) => set({ notice });
  switch (item.id) {
    case 'motor':
    case 'spring':
    case 'weight':
    case 'load':
    case 'balance':
    case 'pendulum': {
      const power = item.id === 'motor' || item.id === 'spring' || item.id === 'weight';
      const no = refusal(machine, item.id);
      if (no) return say(no);
      if (!shaftId && item.id === (power ? powerOf(machine) : endOf(machine)))
        return say(`It is on the machine already. To move it, drag it onto another gear.`);
      const next = power
        ? setPower(machine, item.id as Parameters<typeof setPower>[1], shaftId)
        : setEnd(machine, item.id as Parameters<typeof setEnd>[1], shaftId);
      const part = power ? MOTOR : BRAKE;
      // A clock and a gearbox need different room, so what fitted before may not fit now.
      const crowded = !machine.clock !== !next.clock && errors(refit(next)) > 0;
      if (!crowded || !mend(next, part)) edit(next, part);
      if (!machine.clock && next.clock) say('It is a clock now, with an escapement, a dial and hands.');
      if (machine.clock && !next.clock) say('It is a gearbox now, with a motor and a brake.');
      return;
    }
    case 'hands':
      if (!machine.clock) return say('Hands need a clock. Add a mainspring or a weight first.');
      if (!shaftId) return say('Drag the hands onto the gear that should carry them.');
      edit(setHands(machine, shaftId), HANDS);
      return;
    case 'stage': {
      const made = addStage(machine);
      edit(made.machine, made.id);
      return;
    }
    case 'planetary': {
      if (machine.clock) return say('Planetary stages do not fit in a clock yet.');
      const made = addPlanetary(machine, shaftId ?? machine.brake.shaftId);
      if (!made) return say('There is no room for a planetary stage on this shaft.');
      edit(made.machine, made.id);
      return;
    }
    case 'gear': {
      const made = addGear(item.teeth ?? 40);
      // Nobody chose this place, so it may be a better one.
      const crowded = errors(refit(made.machine)) > errors(machine);
      if (!crowded || !mend(made.machine, made.id)) edit(made.machine, made.id);
    }
  }
}

/** A gear that was clicked, not dragged, meshes with the selected gear or with the last one. */
function addGear(teeth: number) {
  const { machine, selected } = useStore.getState();
  const gears = machine.gears.filter((g) => !g.motion);
  const mate =
    gears.find((g) => g.id === selected) ??
    gears.filter((g) => g.shaftId === machine.brake.shaftId).at(-1) ??
    gears.at(-1);
  if (mate) return addMeshingGear(machine, mate.id, teeth);
  return addGearAt(machine, teeth, { on: 'bench', x: 0, y: 0, layer: 0, module: 1.5 });
}

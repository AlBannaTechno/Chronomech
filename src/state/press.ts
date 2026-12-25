import { specOf } from '../engine/parts';
import { minutesPerTurn } from '../engine/parts/keyless';
import { simulation } from './simulation';
import { useStore } from './store';

/** A click on something that can be operated, such as a shifter. While the design runs, it moves. */
export function press(id: string | null): boolean {
  const { design, running, tool, edit } = useStore.getState();
  const part = running && tool === 'select' ? design.parts.find((p) => p.id === id) : undefined;
  if (part?.kind === 'crown') {
    // Pulled out, it sets the hands ahead by ten minutes.
    if (part.pulled) simulation.turnCrown(10 / minutesPerTurn(design, part.id));
    else simulation.windUp(part.arborId);
    return true;
  }
  const act = part && specOf(part).act;
  const key = part && act?.click?.(part, simulation.memoryOf(part.id));
  if (part && key) {
    simulation.push(part.id, key);
    return true;
  }
  const pressed = part && specOf(part).press?.(part, design);
  if (!part || !pressed) return false;
  edit(pressed, [part.id]);
  return true;
}

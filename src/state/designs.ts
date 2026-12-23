import { Clockwork } from '../engine/clockwork';
import { Drivetrain } from '../engine/drivetrain';
import type { Machine } from '../engine/machine';

/** Designs live in this browser only. Storage can be missing or full, so every call may quietly fail. */
const CURRENT = 'chronomech.current.v1';
const SAVED = 'chronomech.designs.v1';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Stored data may be damaged or from another version, so it has to solve before it is used. */
function isMachine(value: unknown): value is Machine {
  try {
    const machine = value as Machine;
    const train = new Drivetrain(machine);
    if (machine.clock) new Clockwork(train).read();
    const finite = machine.shafts.every((s) => Number.isFinite(s.x) && Number.isFinite(s.y));
    return finite && typeof machine.name === 'string';
  } catch {
    return false;
  }
}

export function loadCurrent(): Machine | null {
  const value = read(CURRENT);
  return isMachine(value) ? value : null;
}

export const storeCurrent = (machine: Machine) => write(CURRENT, machine);

export function loadDesigns(): Machine[] {
  const value = read(SAVED);
  return Array.isArray(value) ? value.filter(isMachine) : [];
}

/** Saves under the machine's name, replacing an earlier design of the same name. */
export function saveDesign(machine: Machine): boolean {
  return write(SAVED, [machine, ...loadDesigns().filter((d) => d.name !== machine.name)]);
}

export const deleteDesign = (name: string) =>
  write(
    SAVED,
    loadDesigns().filter((d) => d.name !== name),
  );

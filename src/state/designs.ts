import { Clockwork } from '../engine/clockwork';
import { Drivetrain } from '../engine/drivetrain';
import type { Machine } from '../engine/machine';

/** Designs live in this browser only. Without storage they last until the page is closed. */
const CURRENT = 'chronomech.current.v1';
const SAVED = 'chronomech.designs.v1';

/** What storage did not take, because it is switched off or full. */
const unsaved = new Map<string, unknown>();

/** Whether designs will still be there on the next visit. */
export const lasting = () => unsaved.size === 0;

function read(key: string): unknown {
  if (unsaved.has(key)) return unsaved.get(key);
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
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

export const storeCurrent = (machine: Machine | null) => write(CURRENT, machine);

/** Designs from before they had ids are known by their name. */
const idOf = (d: Machine) => d.id ?? d.name;

function stored(): Machine[] {
  const value = read(SAVED);
  return Array.isArray(value) ? value : [];
}

/** All designs of one's own, the last one changed first. */
export const loadDesigns = (): Machine[] =>
  stored()
    .filter(isMachine)
    .map((d) => ({ ...d, id: idOf(d) }));

export const saveDesign = (machine: Machine) =>
  write(SAVED, [machine, ...stored().filter((d) => idOf(d) !== machine.id)]);

export const deleteDesign = (id: string) =>
  write(
    SAVED,
    stored().filter((d) => idOf(d) !== id),
  );

/** A name no other design has. */
export function freeName(name: string): string {
  const taken = new Set(stored().map((d) => d.name));
  let free = name;
  for (let n = 2; taken.has(free); n++) free = `${name} ${n}`;
  return free;
}

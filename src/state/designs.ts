import type { Design } from '../engine/design';
import { fromMachine, type Machine } from '../engine/fromMachine';
import { analyse } from './analysis';
import { Remote } from './remote';

/** Designs live in this browser, or beside the page where it is published without storage. */
const CURRENT = 'chronomech.current.v2';
const SAVED = 'chronomech.designs.v2';
/** Where designs were kept before they had plates and real heights. */
const OLD = 'chronomech.designs.v1';

/** What storage did not take, because it is switched off or full. */
const unsaved = new Map<string, unknown>();

let remote: Remote | null = null;
let kept = false;
const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};

/** Whether designs will still be there on the next visit. */
export const lasting = () => unsaved.size === 0 || kept;
/** Calls back when that changes, or when designs from an earlier visit have arrived. */
export function onStorage(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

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

/** Looks for another place to keep designs when the browser does not offer one. */
export async function connect() {
  write(CURRENT, read(CURRENT));
  if (unsaved.size === 0 || remote) return;
  const found = await Remote.connect((saved) => {
    if (saved !== kept) {
      kept = saved;
      tell();
    }
  });
  if (!found) return;
  remote = found.remote;
  kept = true;
  // What was drawn while waiting is newer than what was there before.
  const own = stored();
  const earlier = found.designs.filter(isDesign).filter((d) => own.every((o) => o.id !== d.id));
  write(SAVED, [...own, ...earlier]);
  for (const d of own) if (d.id) remote.put(d.id, d);
  tell();
}

/** Stored data may be damaged or from another version, so it has to solve before it is used. */
export function isDesign(value: unknown): value is Design {
  try {
    const design = value as Design;
    if (typeof design.name !== 'string' || !design.kind) return false;
    analyse(design);
    return design.arbors.every((a) => Number.isFinite(a.x) && Number.isFinite(a.y));
  } catch {
    return false;
  }
}

function stored(): Design[] {
  const value = read(SAVED);
  if (Array.isArray(value)) return value;
  // The first visit since the change. The older designs stay where they are, in case they are needed again.
  const old = read(OLD);
  const moved = (Array.isArray(old) ? (old as Machine[]) : []).flatMap((m) => {
    try {
      const design = fromMachine(m);
      return isDesign(design) ? [{ ...design, id: design.id ?? m.name }] : [];
    } catch {
      return [];
    }
  });
  if (moved.length > 0) write(SAVED, moved);
  return moved;
}

/** All designs of one's own, the last one changed first. */
export const loadDesigns = (): Design[] => stored().filter(isDesign);

/** The design that was open last. */
export function loadCurrent(): Design | null {
  const id = read(CURRENT);
  return loadDesigns().find((d) => d.id === id) ?? null;
}
export const storeCurrent = (id: string | null) => write(CURRENT, id);

export function saveDesign(design: Design) {
  write(SAVED, [design, ...stored().filter((d) => d.id !== design.id)]);
  if (design.id) remote?.put(design.id, design);
}

export function deleteDesign(id: string) {
  write(
    SAVED,
    stored().filter((d) => d.id !== id),
  );
  remote?.put(id, null);
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** A name no other design has. */
export function freeName(name: string): string {
  const taken = new Set(stored().map((d) => d.name));
  let free = name;
  for (let n = 2; taken.has(free); n++) free = `${name} ${n}`;
  return free;
}

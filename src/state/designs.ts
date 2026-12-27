import type { Design } from '../engine/design';
import { fromMachine, type Machine } from '../engine/fromMachine';
import { analyse } from './analysis';
import { Remote } from './remote';
import { shelf } from './shelf';
import { pack, unnamed, unpack } from './steps';

/** Designs live in this browser, or beside the page where it is published without storage. */
const CURRENT = 'chronomech.current.v2';
const SAVED = 'chronomech.designs.v2';
/** Where designs were kept before they had plates and real heights. */
const OLD = 'chronomech.designs.v1';

/** The history of each design, by its id, where it was kept at first. Now it only waits there for the shelf. */
const STEPS = 'chronomech.steps.v1.';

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
  const text = JSON.stringify(value);
  try {
    localStorage.setItem(key, text);
    unsaved.delete(key);
  } catch {
    // When this storage is full, the histories in it move over to the shelf, which has more room.
    if (makeRoom() && attempt(key, text)) unsaved.delete(key);
    else unsaved.set(key, value);
  }
}
function attempt(key: string, text: string): boolean {
  try {
    localStorage.setItem(key, text);
    return true;
  } catch {
    return false;
  }
}

/** Histories that are not on the shelf yet, or that it does not take, by the id of their design. */
const steps = new Map<string, string>();
/** Those of designs that were just deleted, for as long as these can be brought back. */
const gone = new Map<string, Promise<string | null>>();

function near(id: string): string | null {
  try {
    return steps.get(id) ?? localStorage.getItem(STEPS + id);
  } catch {
    return null;
  }
}

/** Puts a history on the shelf. Until it is there, it stays where it was. */
async function shelve(id: string, packed: string) {
  steps.set(id, packed);
  const there = await shelf.put(id, packed);
  // Another step can have been made since.
  if (steps.get(id) !== packed) return;
  if (!there) {
    if (attempt(STEPS + id, packed)) steps.delete(id);
    return;
  }
  steps.delete(id);
  try {
    localStorage.removeItem(STEPS + id);
  } catch {
    // It was never there.
  }
}

/** Takes the histories out of the storage of the designs. False when there was none. */
function makeRoom(): boolean {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(STEPS));
    for (const k of keys) {
      const packed = localStorage.getItem(k);
      localStorage.removeItem(k);
      if (packed) void shelve(k.slice(STEPS.length), packed);
    }
    return keys.length > 0;
  } catch {
    return false;
  }
}

/** The history of a design, or null when there is none. */
export const loadSteps = async (id: string): Promise<string | null> => near(id) ?? (await shelf.get(id));

/** Keeps the history of a design. A page that is about to close cannot wait for the shelf. */
export function saveSteps(id: string, packed: string, leaving = false) {
  if (!stored().some((d) => d.id === id)) return;
  if (leaving) attempt(STEPS + id, packed);
  void shelve(id, packed);
  remote?.putSteps(id, packed);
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
  for (const [id, packed] of found.steps) if (!steps.has(id)) steps.set(id, packed);
  for (const d of own) {
    if (!d.id) continue;
    remote.put(d.id, d);
    const packed = steps.get(d.id);
    if (packed) remote.putSteps(d.id, packed);
  }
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

/** Puts a deleted design back, with its history. */
export function restoreDesign(design: Design) {
  saveDesign(design);
  const { id } = design;
  if (id) void gone.get(id)?.then((packed) => packed && saveSteps(id, packed));
}

/** A second one of a design, with the whole history of the first. */
export function copyDesign(design: Design) {
  const copy = { ...design, id: newId(), name: freeName(design.name) };
  saveDesign(copy);
  if (!design.id) return;
  void loadSteps(design.id).then((packed) => {
    const steps = unpack(packed, design);
    if (steps.past.length + steps.future.length > 0) saveSteps(copy.id, pack(unnamed(steps), copy));
  });
}

export function deleteDesign(id: string) {
  const packed = loadSteps(id);
  gone.set(id, packed);
  void packed.then(() => {
    if (stored().some((d) => d.id === id)) return;
    steps.delete(id);
    void shelf.remove(id);
    try {
      localStorage.removeItem(STEPS + id);
    } catch {
      // It was never there.
    }
  });
  remote?.putSteps(id, null);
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

// Histories from before there was a shelf move over with the first visit.
makeRoom();

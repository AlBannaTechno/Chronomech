import type { Design } from '../engine/design';
import { fromMachine, type Machine } from '../engine/fromMachine';
import { analyse } from './analysis';
import { Remote } from './remote';

/** Designs live in this browser, or beside the page where it is published without storage. */
const CURRENT = 'chronomech.current.v2';
const SAVED = 'chronomech.designs.v2';
/** Where designs were kept before they had plates and real heights. */
const OLD = 'chronomech.designs.v1';

/** The history of each design, by its id. */
const STEPS = 'chronomech.steps.v1.';
/** How many designs keep their history. Those that were changed last do. */
const REMEMBER = 20;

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
    // When storage is full, designs matter more than how they came about.
    if (forget() && attempt(key, text)) unsaved.delete(key);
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

/** Histories where the browser has no room for them, and those of designs that were just deleted. */
const steps = new Map<string, string>();

/** Lets go of every history but those of some designs. False when there was none to let go of. */
function forget(keep: (string | undefined)[] = []): boolean {
  try {
    const gone = Object.keys(localStorage).filter(
      (k) => k.startsWith(STEPS) && !keep.includes(k.slice(STEPS.length)),
    );
    for (const k of gone) localStorage.removeItem(k);
    return gone.length > 0;
  } catch {
    return false;
  }
}

export function loadSteps(id: string): string | null {
  try {
    return localStorage.getItem(STEPS + id) ?? steps.get(id) ?? null;
  } catch {
    return steps.get(id) ?? null;
  }
}

/** Keeps the history of a design. An empty one is too large to keep, or has nothing in it. */
export function saveSteps(id: string, packed: string) {
  const own = stored();
  if (!own.some((d) => d.id === id)) return;
  steps.set(id, packed);
  if (own.length > REMEMBER) forget(own.slice(0, REMEMBER).map((d) => d.id));
  if (attempt(STEPS + id, packed)) steps.delete(id);
  remote?.putSteps(id, packed || null);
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
  const packed = design.id && steps.get(design.id);
  if (design.id && packed) saveSteps(design.id, packed);
}

export function deleteDesign(id: string) {
  // It stays in memory for as long as the design can be brought back.
  const packed = loadSteps(id);
  if (packed) steps.set(id, packed);
  try {
    localStorage.removeItem(STEPS + id);
  } catch {
    // It was never there.
  }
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

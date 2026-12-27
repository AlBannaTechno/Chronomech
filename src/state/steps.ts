import type { Design } from '../engine/design';
import type { Act, Chapter } from '../engine/steps';

/** Every version of a design that one can go back or forward to. */
export interface Steps {
  past: Design[];
  future: Design[];
}

/** What is known about how a version came to be. */
export interface Note {
  /** What was done with the pointer and the keys, where that was written down. */
  acts?: Act[];
  /** A new part of the work begins here. */
  chapter?: Chapter;
  /** Somebody went back to the version so many places before this one, which it repeats. */
  back?: number;
}

/**
 * The same, small enough to be kept for every design. Two versions that follow each other share almost
 * everything, so each thing is written once and the versions refer to it.
 */
interface Packed {
  /** Which version was open. */
  now: number;
  pool: unknown[];
  /**
   * When it was made, its own fields, and its plates, arbors, parts and groups by their place in the pool. A
   * list that is the same as in the version before is a zero.
   */
  versions: [made: number, rest: number, ...lists: (number[] | 0)[]][];
  notes?: [version: number, note: Note][];
}

const LISTS = ['plates', 'arbors', 'parts', 'groups'] as const;
export const noSteps: Steps = { past: [], future: [] };

const made = new WeakMap<Design, number>();
const notes = new WeakMap<Design, Note>();
/** Remembers when a version was made. */
export const stamp = (design: Design, at: number) => {
  made.set(design, at);
  return design;
};
export const madeAt = (design: Design) => made.get(design) ?? null;
/** Remembers how a version came to be. */
export const write = (design: Design, note: Note) => {
  notes.set(design, note);
  return design;
};
export const noteOf = (design: Design): Note => notes.get(design) ?? {};
/** A version in other clothes, such as with another name, is still the same step. */
export function likewise(design: Design, was: Design): Design {
  const [at, note] = [madeAt(was), notes.get(was)];
  if (at !== null) stamp(design, at);
  if (note) write(design, note);
  return design;
}

/** Texts of what has been written before, because most of it is written again with the next step. */
const texts = new WeakMap<object, string>();
function textOf(item: unknown): string {
  if (typeof item !== 'object' || item === null) return JSON.stringify(item);
  const known = texts.get(item);
  if (known !== undefined) return known;
  const text = JSON.stringify(item);
  texts.set(item, text);
  return text;
}

/** All steps as one text. `named` is left out where the design gets another id. */
export function pack({ past, future }: Steps, design: Design, named = true): string {
  const all = [...past, design, ...future];
  const pool: string[] = [];
  const places = new Map<string, number>();
  const place = (item: unknown) => {
    const text = textOf(item);
    const known = places.get(text);
    if (known !== undefined) return known;
    places.set(text, pool.length);
    return pool.push(text) - 1;
  };
  let last: number[][] = [];
  const versions = all.map((version): Packed['versions'][number] => {
    const { plates, arbors, parts, groups, id, ...rest } = version;
    const own = { plates, arbors, parts, groups };
    const lists = LISTS.map((l) => own[l].map(place));
    const short = lists.map((l, i) => (last[i] && l.join() === last[i].join() ? 0 : l));
    last = lists;
    return [madeAt(version) ?? 0, place(named && id ? { ...rest, id } : rest), ...short];
  });
  const written = all.flatMap((version, i): [number, Note][] => {
    const note = notes.get(version);
    return note ? [[i, note]] : [];
  });
  const others = { versions, ...(written.length > 0 ? { notes: written } : {}) };
  return `{"now":${past.length},"pool":[${pool.join()}],${JSON.stringify(others).slice(1)}`;
}

/** The steps around a design as it is now, or none when they were lost or are damaged. */
export function unpack(text: string | null, design: Design): Steps {
  try {
    const { now, pool, versions, notes: written = [] } = JSON.parse(text ?? '') as Packed;
    const take = (i: number) => {
      if (!(i in pool)) throw new Error('Damaged history');
      return pool[i];
    };
    let last: unknown[][] = [];
    const all = versions.map(([at, rest, ...lists]) => {
      last = LISTS.map((_, i) => {
        const list = lists[i];
        return list === 0 && last[i] ? last[i] : (list as number[]).map(take);
      });
      const own = Object.fromEntries(LISTS.map((l, i) => [l, last[i]]));
      const version = { ...(take(rest) as object), ...own } as unknown as Design;
      return at > 0 ? stamp(version, at) : version;
    });
    for (const [i, note] of written) if (all[i]) write(all[i], note);
    const open = all[now];
    if (!open) return noSteps;
    // It can have been changed in another window since.
    if (squeezed(open) !== squeezed(design)) return { past: all, future: [] };
    likewise(design, open);
    return { past: all.slice(0, now), future: all.slice(now + 1) };
  } catch {
    return noSteps;
  }
}
const squeezed = (design: Design) => {
  const { plates, arbors, parts, groups, name, kind, pose, hidden, locked, base } = design;
  return JSON.stringify([name, kind, pose, base, hidden, locked, plates, arbors, parts, groups]);
};

/** The same steps for a copy of a design, which has an id of its own. */
export function unnamed({ past, future }: Steps): Steps {
  const bare = (design: Design) => {
    const { id: _, ...rest } = design;
    return likewise(rest, design);
  };
  return { past: past.map(bare), future: future.map(bare) };
}

// ---------------------------------------------------------------- back and forth

/**
 * The version that one more change belongs behind. Whoever went back first keeps what was undone: it stays in
 * the history, and the version that was gone back to stands behind it once more.
 */
export function branch({ past, future }: Steps, design: Design): Design[] {
  if (future.length === 0) return [...past, design];
  const again = write({ ...design }, { back: future.length + 1 });
  const at = madeAt(design);
  if (at !== null) stamp(again, at);
  return [...past, design, ...future, again];
}

/** The first place of the version at some place, when it stands there again because somebody went back to it. */
export function origin(all: Design[], index: number): number {
  let i = index;
  for (let back = 1; back; i -= back) {
    const design = all[i];
    back = (design && noteOf(design).back) ?? 0;
  }
  return i;
}
/** Where undo goes from a place, and redo. The newest way on comes first. */
export const before = (all: Design[], index: number) => origin(all, index) - 1;
export function after(all: Design[], index: number): number {
  const own = origin(all, index);
  let last = index;
  for (let i = all.length - 1; i > index; i--)
    if (origin(all, i) === own) {
      last = i;
      break;
    }
  return last + 1;
}

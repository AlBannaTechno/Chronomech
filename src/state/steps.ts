import type { Design } from '../engine/design';

/** Every version of a design that one can go back or forward to. */
export interface Steps {
  past: Design[];
  future: Design[];
}

/**
 * The same, small enough to be kept for every design. Two versions that follow each other share almost
 * everything, so each thing is written once and the versions refer to it.
 */
interface Packed {
  /** Which version was open. */
  now: number;
  pool: unknown[];
  /** When it was made, its own fields, and its plates, arbors, parts and groups by their place in the pool. */
  versions: [made: number, rest: number, ...lists: number[][]][];
}

const LISTS = ['plates', 'arbors', 'parts', 'groups'] as const;
/** Letters that the history of one design may take in storage. */
const MOST = 250_000;

const made = new WeakMap<Design, number>();
/** Remembers when a version was made. */
export const stamp = (design: Design, at: number) => {
  made.set(design, at);
  return design;
};
export const madeAt = (design: Design) => made.get(design) ?? null;

export function pack(steps: Steps, design: Design, most = MOST): string {
  const all = [...steps.past, design, ...steps.future];
  let drop = 0;
  for (;;) {
    const text = JSON.stringify(squeeze(all.slice(drop), steps.past.length - drop));
    if (text.length <= most || drop >= steps.past.length) return text.length <= most ? text : '';
    // The oldest steps go first.
    drop = Math.min(steps.past.length, drop + Math.ceil(all.length / 8));
  }
}

function squeeze(all: Design[], now: number): Packed {
  const pool: unknown[] = [];
  const places = new Map<unknown, number>();
  const place = (item: unknown) => {
    const text = places.get(item) ?? places.get(JSON.stringify(item));
    if (text !== undefined) return text;
    places.set(item, pool.length).set(JSON.stringify(item), pool.length);
    return pool.push(item) - 1;
  };
  const versions = all.map((design): Packed['versions'][number] => {
    const { plates, arbors, parts, groups, ...rest } = design;
    const lists = { plates, arbors, parts, groups };
    return [madeAt(design) ?? 0, place(rest), ...LISTS.map((l) => lists[l].map(place))];
  });
  return { now, pool, versions };
}

/** The steps around a design as it is now, or none when they were lost or are damaged. */
export function unpack(text: string | null, design: Design): Steps {
  try {
    const { now, pool, versions } = JSON.parse(text ?? '') as Packed;
    const take = (i: number) => {
      if (!(i in pool)) throw new Error('Damaged history');
      return pool[i];
    };
    const all = versions.map(([at, rest, ...lists]) => {
      const own = Object.fromEntries(LISTS.map((l, i) => [l, (lists[i] as number[]).map(take)]));
      const version = { ...(take(rest) as object), ...own } as unknown as Design;
      return at > 0 ? stamp(version, at) : version;
    });
    const open = all[now];
    if (!open) return { past: [], future: [] };
    // It can have been changed in another window since.
    if (squeezed(open) !== squeezed(design)) return { past: all.slice(0, now + 1), future: [] };
    const at = madeAt(open);
    if (at !== null) stamp(design, at);
    return { past: all.slice(0, now), future: all.slice(now + 1) };
  } catch {
    return { past: [], future: [] };
  }
}
const squeezed = (design: Design) => {
  const { plates, arbors, parts, groups, id, name, kind, pose, hidden, locked } = design;
  return JSON.stringify([id, name, kind, pose, hidden, locked, plates, arbors, parts, groups]);
};

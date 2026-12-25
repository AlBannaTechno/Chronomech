import { create } from 'zustand';
import type { Kind } from '../engine/design';

/** Something that opens over the drawing and closes again. Only one is open at a time. */
export type Sheet = 'library' | 'search' | 'new' | null;

/** Shares of the window that a person has given to the drawings, 0 to 1. */
export type Sizes = Partial<Record<'plan' | 'section' | 'graphs', number>>;

interface Panels {
  sheet: Sheet;
  /** The ratio finder, which takes the place of the properties. */
  finder: boolean;
  /** The list of steps, which takes the place of the list of parts. */
  history: boolean;
  graphs: boolean;
  /** Where the first steps are, or null when they are not shown. */
  tour: number | null;
  /** Parts taken from the library, the last one first, for each kind of drawing. */
  recent: Partial<Record<Kind, string[]>>;
  sizes: Sizes;
  /** Moves an edge between two drawings, or lets it go back to where it was. */
  resize: (edge: keyof Sizes, share: number | null) => void;
  set: (patch: Partial<Omit<Panels, 'set' | 'use' | 'resize'>>) => void;
  use: (kind: Kind, key: string) => void;
}

const PLACE = 'chronomech.panels.v1';
/** How many parts from the library stay on the toolbar. */
const RECENT = 4;

function read(): Partial<Pick<Panels, 'recent' | 'sizes'>> {
  try {
    return JSON.parse(localStorage.getItem(PLACE) ?? '{}');
  } catch {
    return {};
  }
}
const before = read();

export const usePanels = create<Panels>()((set) => ({
  sheet: null,
  finder: false,
  history: false,
  graphs: false,
  tour: null,
  recent: before.recent ?? {},
  sizes: before.sizes ?? {},
  set,
  resize: (edge, share) =>
    set(({ sizes: { [edge]: _, ...others } }) => ({
      sizes: share === null ? others : { ...others, [edge]: Number(share.toFixed(4)) },
    })),
  use: (kind, key) =>
    set((s) => {
      const known = s.recent[kind] ?? [];
      // One that is there already keeps its place, so that nothing moves under the pointer.
      if (known.includes(key)) return s;
      return { recent: { ...s.recent, [kind]: [key, ...known].slice(0, RECENT) } };
    }),
}));

usePanels.subscribe(({ recent, sizes }) => {
  try {
    localStorage.setItem(PLACE, JSON.stringify({ recent, sizes }));
  } catch {
    // Without storage they last as long as the page.
  }
});

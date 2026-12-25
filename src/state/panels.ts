import { create } from 'zustand';
import type { Kind } from '../engine/design';

/** Something that opens over the drawing and closes again. Only one is open at a time. */
export type Sheet = 'library' | 'search' | null;

interface Panels {
  sheet: Sheet;
  /** The ratio finder, which takes the place of the properties. */
  finder: boolean;
  graphs: boolean;
  /** Where the first steps are, or null when they are not shown. */
  tour: number | null;
  /** Whether the first steps have been offered before. */
  toured: boolean;
  /** Parts taken from the library, the last one first, for each kind of drawing. */
  recent: Partial<Record<Kind, string[]>>;
  set: (patch: Partial<Omit<Panels, 'set' | 'use'>>) => void;
  use: (kind: Kind, key: string) => void;
}

const PLACE = 'chronomech.panels.v1';
/** How many parts from the library stay on the toolbar. */
const RECENT = 4;

function read(): Partial<Pick<Panels, 'recent' | 'toured'>> {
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
  graphs: false,
  tour: null,
  toured: before.toured === true,
  recent: before.recent ?? {},
  set,
  use: (kind, key) =>
    set((s) => {
      const known = s.recent[kind] ?? [];
      // One that is there already keeps its place, so that nothing moves under the pointer.
      if (known.includes(key)) return s;
      return { recent: { ...s.recent, [kind]: [key, ...known].slice(0, RECENT) } };
    }),
}));

usePanels.subscribe(({ recent, toured }) => {
  try {
    localStorage.setItem(PLACE, JSON.stringify({ recent, toured }));
  } catch {
    // Without storage they last as long as the page.
  }
});

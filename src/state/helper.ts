import { create } from 'zustand';
import type { Design, Part } from '../engine/design';
import { askClaude, type Sample } from '../engine/helper/ask';
import { build } from '../engine/helper/build';
import { changed, type Line } from '../engine/helper/lines';
import type { Made } from '../engine/helper/made';
import { type Reading, read } from '../engine/helper/read';
import type { Wish } from '../engine/helper/wish';
import { freeName, newId } from './designs';
import { usePanels } from './panels';
import { stamp } from './steps';
import { useStore } from './store';

/** A design that came out of a wish, for as long as the page is open. */
export interface Fulfilled extends Pick<Made, 'facts' | 'misses'> {
  /** The design, and the name that the helper gave it. */
  id: string;
  name: string;
  title: string;
  wish: Wish;
  /** What somebody typed, if the wish still says the same. */
  text: string;
}

interface Helper {
  text: string;
  reading: Reading | null;
  /** The wish as it was read, with what was changed by hand since. */
  wish: Wish | null;
  /** Someone pressed the button although not everything was understood. */
  looked: boolean;
  /** Working on a design. The page does not answer for up to a second. */
  busy: boolean;
  /** No way of building it came out right. */
  failed: boolean;
  /** Where the page can ask Claude, the way to do it. */
  sample: Sample | null;
  asking: 'no' | 'now' | 'nothing' | 'answered';
  made: Fulfilled | null;
  /** The wish of the design that is open, with changes that are not made yet. */
  next: Wish | null;
  /** The panel beside the drawing. */
  shown: boolean;
}

const nothing = { looked: false, failed: false, asking: 'no' as const };

export const useHelper = create<Helper>()(() => ({
  ...{ text: '', reading: null, wish: null, ...nothing },
  ...{ busy: false, sample: null, made: null, next: null, shown: false },
}));
const { getState: get, setState: set } = useHelper;

/** What was said about each design that was made, so that undo and redo find it again. */
const records = new WeakMap<Part[], { design: Design; made: Fulfilled }>();
const remember = (made: Fulfilled) => {
  const { design } = useStore.getState();
  records.set(design.parts, { design, made });
};
/** What was made, if nobody changed it since. A new name does not count. */
export function madeAs(design: Design): Fulfilled | null {
  const found = records.get(design.parts);
  if (!found || found.design.arbors !== design.arbors || found.design.plates !== design.plates) return null;
  return found.made;
}
// Undo brings back the wish together with the design.
useStore.subscribe(({ design }, before) => {
  if (design === before.design) return;
  const found = madeAs(design);
  if (found && found !== get().made) set({ made: found, next: found.wish, failed: false });
});

/** Reads the sentence again with each letter. */
export function type(text: string) {
  const reading = text.trim() ? read(text) : null;
  set({ text, reading, wish: reading?.wish ?? null, ...nothing });
}

export function change(key: Line['key'], value: number | string | boolean) {
  const { wish } = get();
  if (wish) set({ wish: changed(wish, key, value), failed: false });
}
export function changeNext(key: Line['key'], value: number | string | boolean) {
  const { next } = get();
  if (next) set({ next: changed(next, key, value), failed: false });
}

/** Builds after the page had time to say that it is working. */
function soon(work: () => void) {
  if (get().busy) return;
  set({ busy: true, failed: false });
  setTimeout(() => {
    try {
      work();
    } finally {
      set({ busy: false });
    }
  }, 40);
}

/** Opens a new design of one's own for a wish. */
function openNew(wish: Wish, text: string) {
  const made = build(wish);
  if (!made) return set({ failed: true });
  const { design, facts, misses } = made;
  const [id, name] = [newId(), freeName(design.name)];
  usePanels.getState().set({ sheet: null, finder: false, tour: null });
  useStore.getState().open(stamp({ ...design, id, name }, Date.now()));
  const own = { id, name, title: design.name, wish, text, facts, misses };
  remember(own);
  set({ made: own, next: wish, shown: true });
}

/** Makes what was asked for. The first time that something was not understood, it shows that instead. */
export function make() {
  const { wish, reading, looked, text } = get();
  if (!wish || (!reading?.sure && !looked)) return set({ looked: true });
  soon(() => {
    openNew(wish, text);
    if (!get().failed) type('');
  });
}

/** Makes the open design again after its wish was changed. The old one stays in the history. */
export function makeAgain() {
  const { made, next } = get();
  if (!made || !next) return;
  soon(() => {
    const { design, edit, set: put, fitted } = useStore.getState();
    const again = build(next);
    if (!again) return set({ failed: true });
    // Another kind of machine starts on a sheet of its own.
    if (again.design.kind !== design.kind || made.id !== design.id) return openNew(next, '');
    const title = again.design.name;
    // A name that somebody gave it stays.
    const name = design.name === made.name && title !== made.title ? freeName(title) : design.name;
    put({ running: false });
    edit({ ...again.design, id: made.id, name }, []);
    put({ fitted: fitted + 1 });
    const { facts, misses } = again;
    const kept = design.name === made.name ? { name, title } : {};
    const own = { ...made, ...kept, wish: next, text: '', facts, misses };
    remember(own);
    set({ made: own, next });
  });
}

interface Host {
  use: (name: 'sample') => Promise<Sample | null>;
}
let looked = false;
/** Finds out whether the page can ask Claude, which it can only where it is published on claude.ai. */
export async function findSample() {
  if (looked) return;
  looked = true;
  const host = (window as { claude?: Host }).claude;
  if (typeof host?.use !== 'function') return;
  const sample = await host.use('sample').catch(() => null);
  if (typeof sample?.json === 'function') set({ sample });
}

/** Hands the sentence to Claude after a click, and takes what comes back as a wish to look over. */
export async function ask() {
  const { sample, text, asking } = get();
  if (!sample || asking === 'now' || !text.trim()) return;
  set({ asking: 'now' });
  const wish = await askClaude(sample, text);
  // Somebody went on typing while it was away.
  if (get().text !== text) return;
  if (!wish) return set({ asking: 'nothing' });
  set({
    ...{ wish, asking: 'answered', looked: true, failed: false },
    reading: { wish, guessed: false, sure: true, notes: [], unused: [] },
  });
}

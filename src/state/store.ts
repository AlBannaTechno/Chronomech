import { create } from 'zustand';
import { noBase, seatAs } from '../engine/build';
import { caseAs } from '../engine/case';
import { type GearSettings, gearSettings } from '../engine/compose';
import {
  BASE,
  CASE,
  type Design,
  emptyDesign,
  type GearType,
  type Kind,
  type Part,
  type Point,
} from '../engine/design';
import { mainPlate } from '../engine/frame';
import type { Tool } from '../engine/hand';
import { grounded } from '../engine/support';
import { freeName, loadCurrent, loadSteps, newId, saveDesign, saveSteps, storeCurrent } from './designs';
import type { Paint } from './flow';
import { after, before, branch, likewise, noSteps, pack, type Steps, stamp, unpack } from './steps';

export type { Tool };
export type ViewName = 'all' | 'plan' | 'section' | 'model' | 'table';
/** How plates and bridges are shown, because they cover the wheels. */
export type Cover = 'solid' | 'clear' | 'hidden';
/** How the 3D view is cut open: how far through the model, 0 to 1, or not at all. */
export type Cut = number | null;
export type Angle = 'free' | 'top' | 'front' | 'side' | 'back';

interface State {
  design: Design;
  /** The design as it would be if a drag ended now. */
  draft: Design | null;
  past: Design[];
  future: Design[];
  /** Changes when another design is opened. */
  opening: number;
  /** While the steps of a design are played, nothing can be changed. */
  playing: boolean;
  /** Ids of plates, arbors, parts and groups. The first one leads. */
  selection: string[];
  hovered: string | null;
  tool: Tool;
  /** The arbor that was clicked first, with a tool that joins two of them. */
  first: string | null;
  gear: GearSettings;
  view: ViewName;
  /** Seen from the dial side. */
  flipped: boolean;
  cover: Cover;
  /** Snap to the grid and to round angles. */
  snap: boolean;
  /** An arbor takes along what it drives. */
  follow: boolean;
  /** Distance between the levels in the 3D view, 0 to 1. */
  explode: number;
  cut: Cut;
  /** What the colours in the 3D view stand for. */
  paint: Paint;
  angle: { to: Angle };
  /** What a drag turns the 3D view around: the middle of the picture, or what is selected. */
  around: 'screen' | 'chosen';
  /** Changes when the 3D view should move until the selection is in its middle. */
  centred: number;
  /** Changes when the drawing should be fitted to its window again. */
  fitted: number;
  running: boolean;
  /** Seconds of the machine for each second that passes. */
  pace: number;
  sound: boolean;
  /** The first screen. */
  start: boolean;
  /** Whether there is a design to go back to from it. */
  opened: boolean;
  /** One line about what just happened, or why it did not. */
  notice: string | null;
  set: (patch: Partial<Settings>) => void;
  /** Replaces the design with a changed one that can be undone. */
  edit: (design: Design, selection?: string[]) => void;
  /** With all the steps that led to it, where those are known. */
  open: (design: Design, steps?: Steps) => void;
  begin: (kind: Kind) => void;
  select: (id: string | null, add?: boolean) => void;
  pick: (tool: Tool, type?: GearType) => void;
  undo: () => void;
  redo: () => void;
  /** Goes to a version in the history, counted from the oldest one. */
  goTo: (index: number) => void;
}
type Actions = 'set' | 'edit' | 'open' | 'begin' | 'select' | 'pick' | 'undo' | 'redo' | 'goTo';
type Settings = Omit<State, 'design' | 'past' | 'future' | 'opening' | 'playing' | Actions>;

/** A motor turns too fast to be watched, a watch does not. */
export const PACES = {
  motor: [1 / 1000, 1 / 200, 1 / 60, 1 / 10, 1],
  clock: [0.1, 1, 10, 60, 600],
};
/** What goes to and fro is geared down so far that it can be watched as it is. */
const SEEN: Part['kind'][] = ['rack', 'slider', 'cam', 'geneva', 'lever', 'planet'];
const paceFor = (design: Design) =>
  design.parts.some((p) => p.kind === 'motor') && !design.parts.some((p) => SEEN.includes(p.kind))
    ? 1 / 60
    : 1;

const has = (d: Design, id: string) =>
  (id === BASE && d.base !== undefined) ||
  (id === CASE && d.case !== undefined) ||
  [d.plates, d.arbors, d.parts, d.groups].some((list) => list.some((p) => p.id === id));
const stored = loadCurrent();

export const useStore = create<State>()((set) => {
  const swap = (s: State, design: Design, past: Design[], future: Design[], selection = s.selection) => {
    // Every change is kept, so that no way out of a design can lose it.
    if (design.id) {
      // An empty sheet that nobody has drawn on is not worth keeping.
      const untouched = past.length + future.length + design.plates.length + design.arbors.length === 0;
      if (!untouched) saveDesign(design);
      storeCurrent(design.id);
    }
    const motor = (d: Design) => d.parts.some((p) => p.kind === 'motor');
    return {
      ...{ design, past, future, draft: null, selection: selection.filter((id) => has(design, id)) },
      ...(motor(design) !== motor(s.design) ? { pace: paceFor(design) } : {}),
    };
  };
  const fresh = (s: State, design: Design, { past, future } = noSteps): Partial<State> => ({
    ...swap(s, design, past, future, []),
    ...{
      opening: s.opening + 1,
      playing: false,
      opened: true,
      start: false,
      tool: 'select',
      first: null,
      view: 'all',
      flipped: false,
      cover: 'solid',
    },
    ...{ cut: null, paint: 'metal' },
    ...{ explode: 0, running: false, notice: null, hovered: null, fitted: s.fitted + 1 },
    ...{ gear: gearSettings(design), pace: paceFor(design), angle: { to: 'free' } },
  });
  return {
    design: stored ?? emptyDesign('watch'),
    draft: null,
    ...{ past: [], future: [], opening: 0, playing: false },
    selection: [],
    hovered: null,
    tool: 'select',
    first: null,
    gear: gearSettings(stored ?? emptyDesign('watch')),
    view: 'all',
    flipped: false,
    cover: 'solid',
    snap: true,
    follow: true,
    explode: 0,
    cut: null,
    paint: 'metal',
    angle: { to: 'free' },
    around: 'screen',
    centred: 0,
    fitted: 0,
    running: false,
    pace: stored ? paceFor(stored) : 1,
    sound: false,
    start: true,
    opened: stored !== null,
    notice: null,
    set: (patch) => set('tool' in patch ? { first: null, ...patch } : patch),
    edit: (changed, selection) =>
      set((s) => {
        if (changed === s.design) return { draft: null };
        if (s.playing) return { draft: null, notice: WHILE_PLAYING };
        const design = grounded(s.design, changed);
        // An example becomes a design of one's own with its first change.
        const own = design.id
          ? design
          : {
              ...{ ...design, id: newId() },
              name: freeName(design.name === s.design.name ? `My ${lower(design.name)}` : design.name),
            };
        stamp(own, Date.now());
        return {
          ...swap(s, own, branch(s, s.design), [], selection),
          notice: sayGround(s.design, own),
        };
      }),
    open: (design, steps) => {
      keepSteps();
      set((s) => fresh(s, design, steps));
      if (steps) keepSteps();
      else fetchSteps(design);
    },
    begin: (kind) => {
      keepSteps();
      set((s) => {
        const made = emptyDesign(kind);
        return fresh(s, stamp({ ...made, id: newId(), name: freeName(made.name) }, Date.now()));
      });
    },
    select: (id, add) =>
      set((s) => {
        if (s.playing) return s;
        if (id === null) return { selection: [] };
        if (!add) return { selection: [id] };
        const without = s.selection.filter((x) => x !== id);
        return { selection: without.length < s.selection.length ? without : [...s.selection, id] };
      }),
    pick: (tool, type) => {
      // There is only one place for a base, so it goes there at once.
      if (tool === 'base' && !useStore.getState().playing) return putBase();
      if (tool === 'case' && !useStore.getState().playing) return putCase();
      set((s) =>
        s.playing
          ? { notice: WHILE_PLAYING }
          : {
              ...{ tool, first: null, notice: null },
              // What is selected stays the first choice for a tool that needs an arbor.
              ...(tool === 'select' ? {} : { selection: FREE.includes(tool) ? [] : s.selection.slice(0, 1) }),
              ...(tool === 'select' || s.view === 'all' || (s.view === 'model' && !DRAWN.includes(tool))
                ? {}
                : { view: 'plan' as const }),
              ...(type && type !== s.gear.type ? { gear: gearSettings(s.design, type) } : {}),
            },
      );
    },
    undo: () => {
      const { past, design, future, goTo } = useStore.getState();
      goTo(before([...past, design, ...future], past.length));
    },
    redo: () => {
      const { past, design, future, goTo } = useStore.getState();
      goTo(after([...past, design, ...future], past.length));
    },
    goTo: (index) =>
      set((s) => {
        const all = [...s.past, s.design, ...s.future];
        const to = all[index];
        if (!to || index === s.past.length || s.playing) return s;
        // The first change made a copy. Going back over it keeps the copy, so nothing jumps to another design.
        const design = to.id ? to : likewise({ ...to, id: s.design.id, name: s.design.name }, to);
        return { ...swap(s, design, all.slice(0, index), all.slice(index + 1)), notice: null };
      }),
  };
});

/** What the frame did by itself to hold a change. */
function sayGround(before: Design, after: Design): string | null {
  const [old, now] = [mainPlate(before), mainPlate(after)];
  const was = new Map(before.arbors.map((a) => [a.id, a]));
  const moved = after.arbors.some((a) => a.x !== was.get(a.id)?.x || a.y !== was.get(a.id)?.y);
  if (!now || !moved) return null;
  if (!old) return `${now.name} came with it, because everything has to stand on something.`;
  const same = old.id === now.id && old.shape === now.shape;
  return same ? null : `${now.name} is larger now, so that it still holds everything.`;
}

// ---------------------------------------------------------------- keeping the history

/** Said when somebody tries to change a design while its steps are played. */
export const WHILE_PLAYING = 'The steps are being played. Leave them to change something.';

/** The history of the design that was opened last, while it is on its way. */
let coming: { id: string; steps: Promise<Steps> } | null = null;
/** Puts the history around a design that is open already. What was changed in the meantime comes after it. */
function fetchSteps(design: Design) {
  const { id } = design;
  if (!id) return;
  const steps = loadSteps(id).then((text) => unpack(text, design));
  const own = { id, steps };
  coming = own;
  void steps.then((found) => {
    if (coming !== own) return;
    coming = null;
    useStore.setState((s) => (s.design.id === id ? around(found, s) : s));
  });
}
function around({ past, future }: Steps, s: Steps): Steps {
  const [first, ...since] = s.past;
  return first
    ? { past: [...branch({ past, future }, first), ...since], future: s.future }
    : { past, future: s.future.length > 0 ? s.future : future };
}

/** A history is written down once the hand rests, because a drag or a button that is held makes many steps. */
const REST = 700;
let waiting = 0;
let due: (Steps & { design: Design }) | null = null;
function keepSteps(leaving = false) {
  globalThis.clearTimeout(waiting);
  const own = due;
  due = null;
  const id = own?.design.id;
  if (!own || !id || own.past.length + own.future.length === 0) return;
  // Before the older steps are there, the new ones would take their place.
  if (coming?.id === id)
    void coming.steps.then((older) => saveSteps(id, pack(around(older, own), own.design)));
  else saveSteps(id, pack(own, own.design), leaving);
}
useStore.subscribe((s, was) => {
  if (s.playing || was.playing || (s.design === was.design && s.past === was.past)) return;
  due = { design: s.design, past: s.past, future: s.future };
  globalThis.clearTimeout(waiting);
  waiting = globalThis.setTimeout(keepSteps, REST) as unknown as number;
});
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => keepSteps(document.visibilityState === 'hidden'));
  window.addEventListener('pagehide', () => keepSteps(true));
}
if (stored) fetchSteps(stored);

/** Tools that do not look for an arbor. */
const FREE: Tool[] = ['plate', 'rect', 'frame', 'bridge', 'arbor', 'measure'];
/** Tools that only the plan has. */
const DRAWN: Tool[] = ['bridge', 'measure'];
const lower = (name: string) => `${name.charAt(0).toLowerCase()}${name.slice(1)}`;

/** The tool for a base: puts one under the design, and selects it. */
function putBase() {
  const { design, edit, set } = useStore.getState();
  const why = noBase(design);
  if (why) return set({ tool: 'select', notice: why });
  set({ tool: 'select' });
  if (design.base && design.pose === 'upright') return set({ selection: [BASE] });
  edit(seatAs(design, 'base'), [BASE]);
}

/** The tool for a case: puts one around the movement, and selects it. */
function putCase() {
  const { design, edit, set } = useStore.getState();
  if (!mainPlate(design))
    return set({ tool: 'select', notice: 'Draw a plate or a frame first. The case goes around it.' });
  set({ tool: 'select' });
  if (design.case) return set({ selection: [CASE] });
  edit(caseAs(design, 'pocket'), [CASE]);
}

/** Moves the 3D view until what is selected is in its middle. */
export const centreOnSelection = () => useStore.setState((s) => ({ centred: s.centred + 1 }));

/** The design as it is shown: with a drag in progress already applied. */
export const useShown = () => useStore((s) => s.draft ?? s.design);

/** Two points on the drawing, for the measuring tool. */
export type Span = [Point, Point];

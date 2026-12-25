import { create } from 'zustand';
import { type GearSettings, gearSettings } from '../engine/compose';
import { type Design, emptyDesign, type GearType, type Kind, type Part, type Point } from '../engine/design';
import type { ClockReading } from '../engine/regulator';
import type { Reading } from '../engine/train';
import { freeName, loadCurrent, newId, saveDesign, storeCurrent } from './designs';
import type { Paint } from './flow';

/** What a click on the drawing does. */
export type Tool =
  | 'select'
  | 'plate'
  | 'rect'
  | 'bridge'
  | 'arbor'
  | 'gear'
  | 'hands'
  | 'seconds'
  | 'day'
  | 'tourbillon'
  | 'measure'
  /** Puts a part of this kind on an arbor. */
  | Exclude<Part['kind'], 'hand'>;
export type ViewName = 'all' | 'plan' | 'section' | 'model' | 'table';
/** How plates and bridges are shown, because they cover the wheels. */
export type Cover = 'solid' | 'clear' | 'hidden';
/** How the 3D view is cut open: how far through the model, 0 to 1, or not at all. */
export type Cut = number | null;
export type Angle = 'free' | 'top' | 'front' | 'side';

export interface Readings {
  arbors: Record<string, Reading>;
  /** The first escapement, and all of them by id. */
  clock: ClockReading | null;
  clocks: Record<string, ClockReading>;
  stalled: boolean;
}

interface State {
  design: Design;
  /** The design as it would be if a drag ended now. */
  draft: Design | null;
  past: Design[];
  future: Design[];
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
  /** Changes when the drawing should be fitted to its window again. */
  fitted: number;
  running: boolean;
  /** Seconds of the machine for each second that passes. */
  pace: number;
  sound: boolean;
  readings: Readings;
  /** The first screen. */
  start: boolean;
  /** Whether there is a design to go back to from it. */
  opened: boolean;
  /** One line about what just happened, or why it did not. */
  notice: string | null;
  set: (patch: Partial<Settings>) => void;
  /** Replaces the design with a changed one that can be undone. */
  edit: (design: Design, selection?: string[]) => void;
  open: (design: Design) => void;
  begin: (kind: Kind) => void;
  select: (id: string | null, add?: boolean) => void;
  pick: (tool: Tool, type?: GearType) => void;
  undo: () => void;
  redo: () => void;
}
type Actions = 'set' | 'edit' | 'open' | 'begin' | 'select' | 'pick' | 'undo' | 'redo';
type Settings = Omit<State, 'design' | 'past' | 'future' | Actions>;

const HISTORY = 200;
/** A motor turns too fast to be watched, a watch does not. */
export const PACES = {
  motor: [1 / 1000, 1 / 200, 1 / 60, 1 / 10, 1],
  clock: [0.1, 1, 10, 60, 600],
};
/** What goes to and fro is geared down so far that it can be watched as it is. */
const SEEN: Part['kind'][] = ['rack', 'slider', 'cam', 'geneva'];
const paceFor = (design: Design) =>
  design.parts.some((p) => p.kind === 'motor') && !design.parts.some((p) => SEEN.includes(p.kind))
    ? 1 / 60
    : 1;

const has = (d: Design, id: string) =>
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
  const fresh = (s: State, design: Design): Partial<State> => ({
    ...swap(s, design, [], [], []),
    ...{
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
    past: [],
    future: [],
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
    fitted: 0,
    running: false,
    pace: stored ? paceFor(stored) : 1,
    sound: false,
    readings: { arbors: {}, clock: null, clocks: {}, stalled: true },
    start: true,
    opened: stored !== null,
    notice: null,
    set: (patch) => set('tool' in patch ? { first: null, ...patch } : patch),
    edit: (design, selection) =>
      set((s) => {
        if (design === s.design) return { draft: null };
        // An example becomes a design of one's own with its first change.
        const own = design.id
          ? design
          : {
              ...{ ...design, id: newId() },
              name: freeName(design.name === s.design.name ? `My ${lower(design.name)}` : design.name),
            };
        return { ...swap(s, own, [...s.past, s.design].slice(-HISTORY), [], selection), notice: null };
      }),
    open: (design) => set((s) => fresh(s, design)),
    begin: (kind) =>
      set((s) => {
        const made = emptyDesign(kind);
        return fresh(s, { ...made, id: newId(), name: freeName(made.name) });
      }),
    select: (id, add) =>
      set((s) => {
        if (id === null) return { selection: [] };
        if (!add) return { selection: [id] };
        const without = s.selection.filter((x) => x !== id);
        return { selection: without.length < s.selection.length ? without : [...s.selection, id] };
      }),
    pick: (tool, type) =>
      set((s) => ({
        ...{ tool, first: null, notice: null },
        // What is selected stays the first choice for a tool that needs an arbor.
        ...(tool === 'select' ? {} : { selection: FREE.includes(tool) ? [] : s.selection.slice(0, 1) }),
        ...(tool === 'select' ? {} : { view: s.view === 'all' ? 'all' : 'plan' }),
        ...(type && type !== s.gear.type ? { gear: gearSettings(s.design, type) } : {}),
      })),
    undo: () =>
      set((s) => {
        const before = s.past.at(-1);
        if (!before) return s;
        // The first change made a copy. Undoing it keeps the copy, so nothing jumps to another design.
        const design = { ...before, id: s.design.id, name: before.id ? before.name : s.design.name };
        return swap(s, design, s.past.slice(0, -1), [s.design, ...s.future]);
      }),
    redo: () =>
      set((s) => {
        const [design, ...rest] = s.future;
        return design ? swap(s, design, [...s.past, s.design], rest) : s;
      }),
  };
});

/** Tools that do not look for an arbor. */
const FREE: Tool[] = ['plate', 'rect', 'bridge', 'arbor', 'measure'];
const lower = (name: string) => `${name.charAt(0).toLowerCase()}${name.slice(1)}`;

/** The design as it is shown: with a drag in progress already applied. */
export const useShown = () => useStore((s) => s.draft ?? s.design);

/** Two points on the drawing, for the measuring tool. */
export type Span = [Point, Point];

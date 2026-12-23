import { create } from 'zustand';
import { type End, type Power, refit } from '../engine/build';
import { pocket } from '../engine/clocks';
import { type ClockReading, EARTH_GRAVITY } from '../engine/clockwork';
import { Drivetrain, type ShaftReading } from '../engine/drivetrain';
import { type Machine, partsOf } from '../engine/machine';
import { loadCurrent, storeCurrent } from './designs';

export type Mode = 'run' | 'design';
export type Look = 'solid' | 'xray';
export type CameraPreset = 'overview' | 'front' | 'side' | 'back';

export interface Telemetry {
  shafts: Record<string, ShaftReading>;
  stalled: boolean;
  clock: ClockReading | null;
}

/** What the tray offers. Gears have a tooth count, everything else goes on a shaft. */
export interface TrayItem {
  id: 'gear' | Power | End | 'hands' | 'stage' | 'planetary';
  label: string;
  teeth?: number;
}

export interface Carry {
  item: TrayItem;
  /** Pointer in the window. */
  x: number;
  y: number;
  /** Whether it has left the spot where it was picked up. Until then it may still be a click. */
  moved: boolean;
  over: boolean;
  hint: string;
}

interface State {
  machine: Machine;
  past: Machine[];
  future: Machine[];
  mode: Mode;
  running: boolean;
  throttle: number;
  loadTorque: number;
  /** How much slower than real time the gears are drawn. Readings are always real. */
  slowdown: number;
  explode: number;
  /** Seconds a clock runs for each second that passes. */
  pace: number;
  /** Regulator setting, seconds a day. */
  trim: number;
  gravity: number;
  /** How much of the front is cut away, 0 to 1. */
  slice: number;
  /** The model turns slowly by itself. */
  turntable: boolean;
  sound: boolean;
  /** Hides the panels, so the model has the whole window. */
  wide: boolean;
  /** Step of the guided tour, or null when it is closed. */
  tour: number | null;
  /** The first screen, where a person picks what to build. */
  start: boolean;
  /** One line about what just happened, or why it did not. */
  notice: string | null;
  /** A part on its way from the tray to the model. */
  carry: Carry | null;
  /** Speeds chosen before the tour, put back when it ends. */
  before: { pace: number; slowdown: number };
  look: Look;
  annotations: boolean;
  /** Id of a part, as listed by `partsOf`. */
  selected: string | null;
  /** Part under the pointer, on the model or in the list. */
  hovered: string | null;
  /** Set while a part is dragged: the gears it would mesh with if dropped now. */
  drag: { part: string; partners: string[] } | null;
  /** A new object each time a view is asked for, so asking twice moves the camera twice. */
  camera: { preset: CameraPreset };
  /** Requests to the clock. A new object each time, like `camera`. */
  windUp: { turns: number } | null;
  setHands: { seconds: number | 'now' } | null;
  telemetry: Telemetry;
  set: (patch: Partial<Settings>) => void;
  /** Replaces the machine with a changed version that can be undone. */
  edit: (machine: Machine, selected?: string | null) => void;
  /** Starts over from another machine. Can be undone as well. */
  open: (machine: Machine) => void;
  /** Selects a part, or none. Ends the tour, because the person has gone their own way. */
  select: (id: string | null) => void;
  undo: () => void;
  redo: () => void;
}

type Settings = Omit<
  State,
  'machine' | 'past' | 'future' | 'set' | 'edit' | 'open' | 'select' | 'undo' | 'redo'
>;

const HISTORY = 100;

/** A brake load the motor turns with ease, as two significant figures. */
const easyLoad = (machine: Machine) => {
  const { capacity } = new Drivetrain(machine);
  return Number.isFinite(capacity) ? Number((capacity * 0.26).toPrecision(2)) : 0;
};
const stored = loadCurrent();
const first = stored ?? pocket;
/** Whether there is work from an earlier visit to go on with. */
export const resumed = stored !== null;

const hasPart = (machine: Machine, id: string | null) =>
  id === null || partsOf(machine).some((p) => p.id === id);

export const useStore = create<State>()((set) => {
  const swap = (s: State, machine: Machine, past: Machine[], future: Machine[], selected = s.selected) => {
    storeCurrent(machine);
    return { machine, past, future, selected: hasPart(machine, selected) ? selected : null };
  };
  return {
    machine: first,
    past: [],
    future: [],
    mode: 'design',
    running: true,
    throttle: 1,
    loadTorque: easyLoad(first),
    slowdown: 120,
    explode: 0,
    pace: 1,
    trim: 0,
    gravity: EARTH_GRAVITY,
    slice: 0,
    turntable: true,
    sound: false,
    wide: false,
    tour: null,
    start: true,
    notice: null,
    carry: null,
    before: { pace: 1, slowdown: 120 },
    look: 'solid',
    annotations: true,
    selected: null,
    hovered: null,
    drag: null,
    camera: { preset: 'overview' },
    windUp: null,
    setHands: null,
    telemetry: { shafts: {}, stalled: true, clock: null },
    set,
    edit: (machine, selected) =>
      set((s) =>
        machine === s.machine
          ? s
          : {
              ...swap(s, refit(machine), [...s.past, s.machine].slice(-HISTORY), [], selected),
              notice: null,
            },
      ),
    open: (machine) =>
      set((s) => ({
        ...swap(s, machine, [...s.past, s.machine].slice(-HISTORY), [], null),
        loadTorque: easyLoad(machine),
        running: true,
        start: false,
        pace: 1,
        trim: 0,
        gravity: EARTH_GRAVITY,
        slice: 0,
        explode: 0,
        tour: null,
        hovered: null,
        look: 'solid',
        camera: { preset: 'overview' },
      })),
    select: (selected) =>
      set((s) =>
        s.tour === null ? { selected } : { ...s.before, selected, tour: null, explode: 0, look: 'solid' },
      ),
    undo: () =>
      set((s) => {
        const machine = s.past.at(-1);
        return machine ? swap(s, machine, s.past.slice(0, -1), [s.machine, ...s.future]) : s;
      }),
    redo: () =>
      set((s) => {
        const [machine, ...rest] = s.future;
        return machine ? swap(s, machine, [...s.past, s.machine], rest) : s;
      }),
  };
});

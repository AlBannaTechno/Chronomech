import { create } from 'zustand';
import { Drivetrain, type ShaftReading } from '../engine/drivetrain';
import type { Machine } from '../engine/machine';
import { reductionDrive } from '../engine/templates';
import { loadCurrent, storeCurrent } from './designs';

export type Mode = 'run' | 'design';
export type Look = 'solid' | 'xray';
export type CameraPreset = 'overview' | 'front' | 'side';

export interface Telemetry {
  shafts: Record<string, ShaftReading>;
  stalled: boolean;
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
  look: Look;
  annotations: boolean;
  /** Id of a part, as listed by `partsOf`. */
  selected: string | null;
  /** Set while a part is dragged: the gears it would mesh with if dropped now. */
  drag: { part: string; partners: string[] } | null;
  /** A new object each time a view is asked for, so asking twice moves the camera twice. */
  camera: { preset: CameraPreset };
  telemetry: Telemetry;
  set: (patch: Partial<Settings>) => void;
  /** Replaces the machine with a changed version that can be undone. */
  edit: (machine: Machine, selected?: string | null) => void;
  /** Starts over from another machine. Can be undone as well. */
  open: (machine: Machine) => void;
  undo: () => void;
  redo: () => void;
}

type Settings = Omit<State, 'machine' | 'past' | 'future' | 'set' | 'edit' | 'open' | 'undo' | 'redo'>;

const HISTORY = 100;

/** A brake load the motor turns with ease, as two significant figures. */
const easyLoad = (machine: Machine) => {
  const { capacity } = new Drivetrain(machine);
  return Number.isFinite(capacity) ? Number((capacity * 0.26).toPrecision(2)) : 0;
};
const first = loadCurrent() ?? reductionDrive;

const hasPart = (machine: Machine, id: string | null) =>
  id === null ||
  id === 'motor' ||
  id === 'brake' ||
  machine.gears.some((g) => g.id === id) ||
  machine.planetaries.some((p) => p.id === id);

export const useStore = create<State>()((set) => {
  const swap = (s: State, machine: Machine, past: Machine[], future: Machine[], selected = s.selected) => {
    storeCurrent(machine);
    return { machine, past, future, selected: hasPart(machine, selected) ? selected : null };
  };
  return {
    machine: first,
    past: [],
    future: [],
    mode: 'run',
    running: true,
    throttle: 1,
    loadTorque: easyLoad(first),
    slowdown: 120,
    explode: 0,
    look: 'solid',
    annotations: true,
    selected: null,
    drag: null,
    camera: { preset: 'overview' },
    telemetry: { shafts: {}, stalled: true },
    set,
    edit: (machine, selected) =>
      set((s) =>
        machine === s.machine ? s : swap(s, machine, [...s.past, s.machine].slice(-HISTORY), [], selected),
      ),
    open: (machine) =>
      set((s) => ({
        ...swap(s, machine, [...s.past, s.machine].slice(-HISTORY), [], null),
        loadTorque: easyLoad(machine),
        camera: { preset: 'overview' },
      })),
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

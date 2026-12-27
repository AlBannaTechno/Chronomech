import { create } from 'zustand';
import { useFirst } from '../state/first';
import { type ClockReading, EARTH_GRAVITY } from './engine/clockwork';
import { Drivetrain, type ShaftReading } from './engine/drivetrain';
import { FIVE, type First } from './engine/five';
import type { Machine } from './engine/machine';

export type Look = 'solid' | 'xray';
export type CameraPreset = 'overview' | 'front' | 'side' | 'back';

export interface Telemetry {
  shafts: Record<string, ShaftReading>;
  stalled: boolean;
  clock: ClockReading | null;
}

interface Settings {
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
  /** Speeds chosen before the tour, put back when it ends. */
  before: { pace: number; slowdown: number };
  look: Look;
  annotations: boolean;
  /** Id of a part, as listed by `partsOf`. */
  selected: string | null;
  /** Part under the pointer, on the model or in the list. */
  hovered: string | null;
  /** A new object each time a view is asked for, so asking twice moves the camera twice. */
  camera: { preset: CameraPreset };
  /** Requests to the clock. A new object each time, like `camera`. */
  windUp: { turns: number } | null;
  setHands: { seconds: number | 'now' } | null;
  telemetry: Telemetry;
}

interface State extends Settings {
  machine: Machine;
  set: (patch: Partial<Settings>) => void;
  /** Shows another machine, with everything as it was at first. */
  show: (id: string) => void;
  /** Selects a part, or none. Ends the tour, because the person has gone their own way. */
  select: (id: string | null) => void;
}

/** A brake load the motor turns with ease, as two significant figures. */
const easyLoad = (machine: Machine) =>
  machine.clock ? 0 : Number((new Drivetrain(machine).capacity * 0.26).toPrecision(2));

const fresh = (machine: Machine): Settings => ({
  ...{ running: true, throttle: 1, loadTorque: easyLoad(machine), slowdown: 120, pace: 1 },
  ...{ explode: 0, slice: 0, trim: 0, gravity: EARTH_GRAVITY, before: { pace: 1, slowdown: 120 } },
  ...{ turntable: true, sound: false, wide: false, tour: null, look: 'solid', annotations: true },
  ...{ selected: null, hovered: null, camera: { preset: 'overview' }, windUp: null, setHands: null },
  telemetry: { shafts: {}, stalled: true, clock: null },
});

const [first] = FIVE as [First, ...First[]];

export const useStore = create<State>()((set) => ({
  machine: first.machine,
  ...fresh(first.machine),
  set,
  show: (id) => {
    const { machine } = FIVE.find((f) => f.id === id) ?? first;
    set({ machine, ...fresh(machine) });
  },
  select: (selected) =>
    set((s) =>
      s.tour === null ? { selected } : { ...s.before, selected, tour: null, explode: 0, look: 'solid' },
    ),
}));

/** The start screen says which one is on show. */
const follow = ({ shown }: { shown: string | null }) => {
  if (shown) useStore.getState().show(shown);
};
follow(useFirst.getState());
useFirst.subscribe(follow);

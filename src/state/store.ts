import { create } from 'zustand';
import type { ShaftReading } from '../engine/drivetrain';

export type Look = 'solid' | 'xray';
export type CameraPreset = 'overview' | 'front' | 'side';

export interface Telemetry {
  shafts: Record<string, ShaftReading>;
  stalled: boolean;
}

interface State {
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
  /** A new object each time a view is asked for, so asking twice moves the camera twice. */
  camera: { preset: CameraPreset };
  telemetry: Telemetry;
  set: (patch: Partial<Omit<State, 'set'>>) => void;
}

export const useStore = create<State>()((set) => ({
  running: true,
  throttle: 1,
  loadTorque: 18,
  slowdown: 120,
  explode: 0,
  look: 'solid',
  annotations: true,
  selected: null,
  camera: { preset: 'overview' },
  telemetry: { shafts: {}, stalled: true },
  set,
}));

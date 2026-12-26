import { create } from 'zustand';
import type { ClockReading } from '../engine/regulator';
import type { Reading } from '../engine/train';

export interface Readings {
  arbors: Record<string, Reading>;
  /** The first escapement, and all of them by id. */
  clock: ClockReading | null;
  clocks: Record<string, ClockReading>;
  stalled: boolean;
}

/**
 * What the running machine shows, several times a second. It is kept apart from everything else, so that only
 * what shows a reading is drawn again for it, and not the whole window.
 */
export const useReadings = create<Readings>()(() => ({ arbors: {}, clock: null, clocks: {}, stalled: true }));

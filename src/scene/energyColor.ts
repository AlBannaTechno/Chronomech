import { Color } from 'three/webgpu';
import type { Drivetrain } from '../engine/drivetrain';

/**
 * One colour scale for the whole app: fast and light is ice, slow and strong is ember.
 * It passes through warm white, like the colour temperature of hot metal.
 */
const STOPS = ['#5fd4ff', '#ffe9d2', '#ff6a2b'] as const;

export function energyColor(t: number): Color {
  const x = Math.min(1, Math.max(0, t)) * 2;
  const from = new Color(x < 1 ? STOPS[0] : STOPS[1]);
  return from.lerp(new Color(x < 1 ? STOPS[1] : STOPS[2]), x < 1 ? x : x - 1);
}

/** Where a shaft sits between the fastest (0) and the slowest (1) shaft of the machine. */
export function energyLevel(train: Drivetrain, shaftId: string): number {
  const depth = (ratio: number) => (ratio === 0 ? 0 : -Math.log(Math.abs(ratio)));
  const all = train.shafts.map((s) => depth(s.ratio));
  const low = Math.min(...all);
  const span = Math.max(...all) - low;
  return span === 0 ? 0 : (depth(train.shaft(shaftId).ratio) - low) / span;
}

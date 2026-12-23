import { describe, expect, it } from 'vitest';
import {
  minTeethWithoutUndercut,
  pitchRadius,
  STANDARD_PRESSURE_ANGLE,
  type ToothSpec,
  toothHalfAngle,
} from '../src/engine/gear';

const spec = (teeth: number, module = 2): ToothSpec => ({
  teeth,
  module,
  pressureAngle: STANDARD_PRESSURE_ANGLE,
});

describe('tooth geometry', () => {
  it('gives each tooth half of the circular pitch', () => {
    const g = spec(24);
    expect(toothHalfAngle(g, pitchRadius(g)) * 2 * pitchRadius(g)).toBeCloseTo((Math.PI * 2) / 2, 9);
  });

  it('matches the undercut limit of 17.1 teeth at 20 degrees, rounded up', () => {
    expect(minTeethWithoutUndercut(STANDARD_PRESSURE_ANGLE)).toBe(18);
  });
});

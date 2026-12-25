import { type Design, KITS } from '../design';
import type { Change } from './types';

/** Usual step and smallest value for a size in the panel. */
export const fine = (design: Design) => {
  const { step } = KITS[design.kind];
  return { unit: 'mm', step: step * 5, min: step, max: 20000 };
};

/** A length in the panel of something so large that it is measured in metres. */
export const metres = <P>(label: string, value: number, to: (mm: number) => Change<P>, most = 60) => ({
  ...{ type: 'number' as const, label, value: value / 1000, unit: 'm', step: 0.1, min: 0.05, max: most },
  to: (m: number) => to(tidy(m * 1000)),
});

/** How large usual parts are here, with a gearbox as one. */
export const sizeOf = (design: Design) => KITS[design.kind].arbor / KITS.machine.arbor;
/** How much larger motors and loads are here than the ones for a gearbox. Only large machines need others. */
export const bulk = (design: Pick<Design, 'kind'>) => (design.kind === 'large' ? 10 : 1);
/** Rounded for keeping, and never minus nothing. */
export const tidy = (v: number) => Number(v.toFixed(4)) + 0;

/** Moment of inertia of a wheel, kg·m². Sizes in mm. `fill` is the share of a solid disc that is left. */
export const discInertia = (radius: number, width: number, density: number, fill = 1) => {
  const r = radius / 1000;
  return 0.5 * Math.PI * r * r * (width / 1000) * density * fill * r * r;
};

/** A number for a list: three figures after the point at most. */
export const plain = (v: number) => String(Number(v.toFixed(3)));

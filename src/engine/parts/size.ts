import { type Design, KITS } from '../design';

/** Usual step and smallest value for a size in the panel. */
export const fine = (design: Design) => {
  const { step } = KITS[design.kind];
  return { unit: 'mm', step: step * 5, min: step };
};

/** How large usual parts are here, with a gearbox as one. */
export const sizeOf = (design: Design) => KITS[design.kind].arbor / KITS.machine.arbor;
export const tidy = (v: number) => Number(v.toFixed(4));

/** Moment of inertia of a wheel, kg·m². Sizes in mm. `fill` is the share of a solid disc that is left. */
export const discInertia = (radius: number, width: number, density: number, fill = 1) => {
  const r = radius / 1000;
  return 0.5 * Math.PI * r * r * (width / 1000) * density * fill * r * r;
};

/** A number for a list: three figures after the point at most. */
export const plain = (v: number) => String(Number(v.toFixed(3)));

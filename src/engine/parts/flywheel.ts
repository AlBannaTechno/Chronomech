import { addPart } from '../compose';
import { MATERIALS, type MaterialId } from '../design';
import { beyond } from './place';
import { discInertia, fine, plain, sizeOf, tidy } from './size';
import { MACHINES, type OnArbor, type SpecOf } from './types';

/** A heavy rim that keeps the arbor turning evenly. */
export interface FlywheelPart extends OnArbor {
  kind: 'flywheel';
  radius: number;
  width: number;
  material: MaterialId;
}

/** Inside of the rim, and how thick the web is, as shares of radius and width. */
export const RIM = 0.76;
export const WEB = 0.3;

const inertia = ({ radius, width, material }: FlywheelPart) => {
  const { density } = MATERIALS[material];
  const inner = radius * RIM;
  return (
    discInertia(radius, width, density) -
    discInertia(inner, width, density) +
    discInertia(inner, width * WEB, density)
  );
};

export const flywheel: SpecOf<'flywheel'> = {
  label: 'Flywheel',
  tool: {
    label: 'Flywheel',
    shelf: 'Links and couplings',
    kinds: MACHINES,
    text: 'Its weight keeps the speed even',
    words: 'inertia mass heavy smooth wheel',
  },
  add: (design, arborId) => {
    const u = sizeOf(design);
    const [radius, width] = [tidy(60 * u), tidy(16 * u)];
    const at = beyond(design, arborId, radius, width / 2);
    return addPart(design, 'Flywheel', arborId, { kind: 'flywheel', at, radius, width, material: 'steel' });
  },
  numbers: { radius: [1e-3, 1e5], width: [1e-3, 1e5] },
  choices: () => ({ material: Object.keys(MATERIALS) }),
  size: (p) => `Ø ${plain(p.radius * 2)} × ${plain(p.width)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  inertia,
  fields: (p, design) => [
    { type: 'number', ...fine(design), label: 'Radius', value: p.radius, to: (radius) => ({ radius }) },
    { type: 'number', ...fine(design), label: 'Width', value: p.width, to: (width) => ({ width }) },
    {
      type: 'choice',
      ...{ label: 'Material', value: p.material },
      options: Object.entries(MATERIALS).map(([value, m]) => ({ value, label: m.name })),
      to: (material) => ({ material: material as MaterialId }),
    },
    {
      type: 'fact',
      ...{ label: 'Moment of inertia', deep: true },
      text: `${Number((inertia(p) * 1e4).toPrecision(3))} kg·cm²`,
    },
  ],
};

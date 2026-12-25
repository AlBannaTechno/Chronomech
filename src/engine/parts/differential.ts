import { addArbor, addPart, updateArbor } from '../compose';
import { arborOf, type Design, KITS } from '../design';
import { beyond } from './place';
import { plain, tidy } from './size';
import { MACHINES, type OnArbor, type SpecOf } from './types';

/**
 * A cage that turns with its own arbor, with bevel gears inside that share the torque between two shafts.
 * The shafts can turn at different speeds. The cage always turns at their average.
 */
export interface DifferentialPart extends OnArbor {
  kind: 'differential';
  /** The shaft that leaves at the lower side, or along a lying arbor at the near side, and the other one. */
  leftId: string;
  rightId: string;
  side: number;
  spider: number;
  module: number;
}

const EFFICIENCY = 0.97;
/** Half the length and the radius of the cage. */
export const cageOf = (p: { side: number; spider: number; module: number }) => ({
  half: tidy((p.spider / 2 + 3.4) * p.module),
  radius: tidy((p.side / 2 + 3.6) * p.module),
});

function add(design: Design, arborId: string) {
  const kit = KITS[design.kind];
  const shape = { side: 16, spider: 10, module: kit.module };
  const { half, radius } = cageOf(shape);
  const at = beyond(design, arborId, radius, half);
  const cage = arborOf(design, arborId);
  const lying = cage.lying ? { lying: cage.lying } : {};
  const names = cage.lying ? ['Left shaft', 'Right shaft'] : ['Lower shaft', 'Upper shaft'];
  const free = names.some((n) => design.arbors.some((a) => a.name === n)) ? [] : names;
  const shaft = (d: Design, name?: string) =>
    addArbor(d, cage, { ...lying, diameter: cage.diameter, ...(name ? { name } : {}) });
  const left = shaft(design, free[0]);
  const right = shaft(left.design, free[1]);
  // What drives the cage rides around one of the shafts, unless it has bearings of its own to keep.
  const driven = design.parts.some(
    (p) => p.arborId === arborId && (p.kind === 'motor' || p.kind === 'crank'),
  );
  const next = driven
    ? right.design
    : updateArbor(right.design, arborId, {
        ...{ hold: 'sleeve', on: left.id, diameter: tidy(cage.diameter * 1.6) },
      });
  return addPart(next, 'Differential', arborId, {
    ...{ kind: 'differential', at, leftId: left.id, rightId: right.id },
    ...shape,
  });
}

export const differential: SpecOf<'differential'> = {
  label: 'Differential',
  tool: {
    label: 'Differential',
    shelf: 'Links and couplings',
    kinds: MACHINES,
    text: 'Shares the torque between two shafts that may turn at different speeds, as behind a car',
    words: 'car axle split two outputs bevel cage',
  },
  add,
  links: ['leftId', 'rightId'],
  numbers: { side: [3, 1000], spider: [3, 1000], module: [1e-3, 1e3] },
  size: (p) => `Side gears ${p.side}, spiders ${p.spider}, module ${plain(p.module)}`,
  halfHeight: (p) => cageOf(p).half,
  reach: (p) => cageOf(p).radius,
  span: (p, arborId) => {
    const { half } = cageOf(p);
    if (arborId === p.leftId) return { low: p.at - half, high: p.at };
    if (arborId === p.rightId) return { low: p.at, high: p.at + half };
    return { low: p.at - half, high: p.at + half };
  },
  inertia: (p) => 0.5 * 7850 * 0.5 * Math.PI * (cageOf(p).radius / 1000) ** 4 * ((2 * cageOf(p).half) / 1000),
  joints: (p) => [
    {
      ...{ id: p.id, efficiency: EFFICIENCY, part: p },
      terms: [
        { body: p.arborId, k: 2 },
        { body: p.leftId, k: -1 },
        { body: p.rightId, k: -1 },
      ],
    },
  ],
  fields: (p) => {
    const teeth = { type: 'number', whole: true, buttons: true, min: 9, max: 40, deep: true } as const;
    return [
      { type: 'fact', label: 'Torque to each shaft', text: 'half' },
      {
        type: 'number',
        ...{ label: 'Module', value: p.module, unit: 'mm', min: 0.2, max: 20, step: 0.5 },
        to: (module) => ({ module }),
      },
      { ...teeth, label: 'Teeth of the side gears', value: p.side, to: (side: number) => ({ side }) },
      { ...teeth, label: 'Teeth between them', value: p.spider, to: (spider: number) => ({ spider }) },
      {
        type: 'fact',
        label: 'Length of the cage',
        text: `${(2 * cageOf(p).half).toFixed(1)} mm`,
        deep: true,
      },
    ];
  },
};

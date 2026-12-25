import { addSpring } from '../compose';
import { fine, plain } from './size';
import { runsDown } from './store';
import { type OnArbor, type SpecOf, TIMED } from './types';

export interface SpringPart extends OnArbor {
  kind: 'spring';
  /** Torque when fully wound, N·m, and the turns the barrel makes until it has run down. */
  torque: number;
  turns: number;
  /** Share of the torque left at the end. */
  fade: number;
  radius: number;
  height: number;
}

export const spring: SpecOf<'spring'> = {
  label: 'Mainspring',
  tool: {
    label: 'Mainspring',
    shelf: 'Power',
    kinds: TIMED,
    usual: ['watch'],
    icon: 'wind',
    text: 'Stores the power, in a barrel that turns with its arbor',
    words: 'barrel coil energy power reserve',
  },
  add: addSpring,
  numbers: { torque: [0, 1e9], turns: [1e-3, 1e4], fade: [0, 1], radius: [1e-3, 1e5], height: [1e-3, 1e5] },
  size: (p) => `Ø ${plain(p.radius * 2)} × ${plain(p.height)}`,
  halfHeight: (p) => p.height / 2,
  reach: (p) => p.radius,
  ...runsDown<SpringPart>(),
  fields: (p, design) => [
    {
      type: 'number',
      ...{ label: 'Torque when wound', value: p.torque * 1000, unit: 'mN·m', min: 0.01 },
      ...{ max: 1e5, step: design.kind === 'watch' ? 0.5 : 10, to: (t: number) => ({ torque: t / 1000 }) },
    },
    {
      type: 'number',
      ...{ label: 'Turns until empty', value: p.turns, min: 0.5, max: 50, step: 0.5 },
      to: (turns) => ({ turns }),
    },
    {
      type: 'number',
      ...{ label: 'Torque left at the end', value: p.fade * 100, unit: '%', min: 10 },
      ...{ max: 100, step: 5, to: (f: number) => ({ fade: f / 100 }) },
    },
    {
      type: 'number',
      ...fine(design),
      label: 'Barrel radius',
      value: p.radius,
      to: (radius) => ({ radius }),
    },
    {
      type: 'number',
      ...fine(design),
      label: 'Barrel height',
      value: p.height,
      to: (height) => ({ height }),
    },
  ],
};

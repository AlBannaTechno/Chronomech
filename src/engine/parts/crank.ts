import { addPart } from '../compose';
import { friction } from '../joint';
import { beyond } from './place';
import { fine, plain, sizeOf, tidy } from './size';
import type { OnArbor, SpecOf } from './types';

/** A handle that somebody turns at a steady pace, as long as it is not too heavy. */
export interface CrankPart extends OnArbor {
  kind: 'crank';
  rpm: number;
  /** The most the hand can do, N·m. */
  torque: number;
  /** From the arbor to the grip. */
  length: number;
  reverse?: boolean;
}

const RAD = Math.PI / 30;

export const crank: SpecOf<'crank'> = {
  label: 'Crank handle',
  tool: {
    label: 'Crank handle',
    shelf: 'Power',
    kinds: ['machine', 'large', 'clock'],
    text: 'Turns the arbor by hand, at a steady pace',
    words: 'handle hand manual turn power',
  },
  add: (design, arborId) => {
    const u = Math.max(0.35, sizeOf(design));
    const [length, half] = [tidy(70 * u), tidy(7 * u)];
    const at = beyond(design, arborId, length + 8 * u, half);
    return addPart(design, 'Crank handle', arborId, { kind: 'crank', at, rpm: 40, torque: 8, length });
  },
  numbers: { rpm: [0, 1e7], torque: [0, 1e9], length: [1e-3, 1e5] },
  size: (p) => `Length ${plain(p.length)}`,
  halfHeight: (p) => p.length * 0.1,
  reach: (p) => p.length * 1.12,
  inertia: (p) => 0.3 * (p.length / 1000) ** 2,
  source: (p) => ({ torque: p.torque, speed: p.rpm * RAD }),
  efforts: (p, { way }) => {
    const speed = p.rpm * RAD * way(p.arborId);
    // The hand gives a little under load and holds back what runs ahead.
    const hold = friction(p.torque, Math.abs(speed) * 0.05);
    return [
      {
        ...{ terms: [{ body: p.arborId, k: 1 }], part: p, knee: speed },
        at: (v, angle) => hold(v - speed, angle),
      },
    ];
  },
  fields: (p, design) => [
    {
      type: 'number',
      ...{ label: 'Turned at', value: p.rpm, unit: 'rpm', min: 1, max: 300, step: 5 },
      to: (rpm) => ({ rpm }),
    },
    {
      type: 'number',
      ...{ label: 'The hand can do', value: p.torque, unit: 'N·m', min: 0.01, step: 1 },
      to: (torque) => ({ torque }),
    },
    { type: 'number', ...fine(design), label: 'Length', value: p.length, to: (length) => ({ length }) },
    {
      type: 'check',
      ...{ label: 'Turns the other way', value: p.reverse === true, deep: true },
      to: (reverse) => ({ reverse }),
    },
  ],
};

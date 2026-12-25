import { addBeyond, undriven } from '../compose';
import { discInertia, metres, plain, tidy } from './size';
import type { OnArbor, SpecOf } from './types';

/** The sails of a windmill, with cloth on a wooden lattice. */
export interface SailsPart extends OnArbor {
  kind: 'sails';
  /** To the tips. */
  radius: number;
  sails: number;
  /** Metres a second. */
  wind: number;
  /** Share of the lattice with cloth on it. */
  cloth: number;
  reverse?: boolean;
}

/** kg in a cubic metre. */
export const AIR = 1.225;
/** Share of the power of the wind that Dutch sails take at best. */
const GAIN = 0.2;
/** Without a load, the tips of four sails run this many times faster than the wind. */
const TIP = 5;

/** Speed of the tips over that of the wind when nothing holds the sails. More sails turn slower and pull more. */
const freeTip = (p: SailsPart) => TIP * Math.sqrt(4 / p.sails);
export const sailsRunaway = (p: SailsPart) => (freeTip(p) * p.wind) / (p.radius / 1000);
/** The most they can give, W. */
export const sailsPower = (p: SailsPart) =>
  0.5 * AIR * Math.PI * (p.radius / 1000) ** 2 * p.wind ** 3 * GAIN * p.cloth;
/** Torque while they are held still, N·m. From there it falls in a straight line. */
export const sailsStall = (p: SailsPart) => (4 * sailsPower(p)) / Math.max(1e-6, sailsRunaway(p));

export const sails: SpecOf<'sails'> = {
  label: 'Sails',
  tool: {
    label: 'Windmill sails',
    shelf: 'Power',
    kinds: ['large'],
    usual: ['large'],
    text: 'The wind turns the arbor',
    words: 'windmill wind cloth vanes power source',
  },
  add: (design, arborId) =>
    addBeyond(undriven(design, arborId), 'Sails', arborId, {
      ...{ kind: 'sails', at: 0, radius: 5000, sails: 4, wind: 7, cloth: 1 },
    }),
  numbers: { radius: [1, 1e6], sails: [2, 24], wind: [0, 200], cloth: [0, 1] },
  size: (p) => `${p.sails} sails, ${plain(p.radius / 500)} m across`,
  outside: true,
  halfHeight: (p) => p.radius * 0.045,
  reach: (p) => p.radius,
  // The long beams weigh the most.
  inertia: (p) => p.sails * 12 * (p.radius / 1000) ** 3 + discInertia(p.radius * 0.1, p.radius * 0.05, 7200),
  source: (p) => ({ torque: Math.max(1e-3, sailsStall(p)), speed: Math.max(1e-3, sailsRunaway(p)) }),
  efforts: (p, { way }) => {
    const stall = sailsStall(p);
    const slope = p.wind > 0 ? -stall / sailsRunaway(p) : 0;
    const push = stall * way(p.arborId);
    return [{ terms: [{ body: p.arborId, k: 1 }], part: p, at: (speed) => [push + slope * speed, slope] }];
  },
  fields: (p) => [
    {
      type: 'number',
      ...{ label: 'Wind', value: p.wind, unit: 'm/s', min: 0, max: 25, step: 1 },
      to: (wind) => ({ wind }),
    },
    metres('Across the sails', p.radius * 2, (d) => ({ radius: tidy(d / 2) }), 40),
    { type: 'fact', label: 'Can give', text: `${(sailsPower(p) / 1000).toFixed(1)} kW` },
    {
      type: 'choice',
      ...{ label: 'Cloth', value: p.cloth, deep: true },
      options: [
        { value: 1, label: 'All of it' },
        { value: 0.5, label: 'Half' },
        { value: 0.25, label: 'Rolled up' },
      ],
      to: (v) => ({ cloth: Number(v) }),
    },
    {
      type: 'number',
      ...{ label: 'Sails', value: p.sails, whole: true, buttons: true, min: 2, max: 12, deep: true },
      to: (count) => ({ sails: count }),
    },
    {
      type: 'check',
      ...{ label: 'Turns the other way', value: p.reverse === true, deep: true },
      to: (reverse) => ({ reverse }),
    },
  ],
};

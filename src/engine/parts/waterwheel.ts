import { addBeyond, undriven } from '../compose';
import { GRAVITY } from '../regulator';
import { discInertia, metres, plain, tidy } from './size';
import type { OnArbor, SpecOf } from './types';

/** Turned by the weight of water in its buckets, or by a stream that pushes its boards. */
export interface WaterWheelPart extends OnArbor {
  kind: 'waterwheel';
  type: 'over' | 'under';
  radius: number;
  width: number;
  /** Litres of water a second. */
  flow: number;
  /** How far the water falls before it meets an undershot wheel, mm. On an overshot one it falls with it. */
  head: number;
  reverse?: boolean;
}

const DENSITY = 1000;
/** Share of the power of the water that reaches the shaft at best. */
const GAIN = { over: 0.8, under: 0.3 };
/** An overshot wheel starts to lose water at this share of the speed at which it gives nothing any more. */
const LOSES = 0.65;
/** Slower than this share of the losing speed, its buckets are full and spill. */
const FULL = 0.4;

/** Metres that the water falls. */
export const fallOf = (p: WaterWheelPart) => (p.type === 'over' ? 2 * p.radius : p.head) / 1000;
/** The most it can give, W. */
export const waterPower = (p: WaterWheelPart) =>
  (GAIN[p.type] * DENSITY * GRAVITY * p.flow * fallOf(p)) / 1000;

/** Torque, N·m, at a speed in rad/s, and how it changes with the speed. */
export function waterTorque(p: WaterWheelPart, speed: number): [number, number] {
  const power = waterPower(p);
  if (p.type === 'under') {
    // The stream pushes less the faster the boards run ahead of it.
    const free = runaway(p);
    const still = (4 * power) / free;
    return [still * (1 - speed / free), -still / free];
  }
  const free = runaway(p);
  const loses = free * LOSES;
  const full = loses * FULL;
  if (speed <= full) return [(power / full) * (1.1 - (0.1 * speed) / full), (-0.1 * power) / full ** 2];
  if (speed <= loses) return [power / speed, -power / speed ** 2];
  // Past that the power falls in a straight line, and without a load it only drags.
  const slope = -power / (free - loses);
  if (speed > free) return [(slope * (speed - free)) / free, slope / free];
  return [(slope * (speed - free)) / speed, (slope * free) / speed ** 2];
}

/** Speed without a load, rad/s. */
export function runaway(p: WaterWheelPart): number {
  if (p.type === 'under') return Math.sqrt(2 * GRAVITY * fallOf(p)) / (p.radius / 1000);
  // Water flies out of the buckets from 31.3 rpm on for a wheel of one metre, slower for larger ones.
  return ((31.3 / Math.sqrt((2 * p.radius) / 1000)) * Math.PI) / 30 / LOSES;
}

export const waterwheel: SpecOf<'waterwheel'> = {
  label: 'Water wheel',
  tool: {
    label: 'Water wheel',
    shelf: 'Power',
    kinds: ['large'],
    usual: ['large'],
    text: 'Water turns the arbor: from above by its weight, or from below by its push',
    words: 'mill river stream overshot undershot hydro power source',
  },
  add: (design, arborId) =>
    addBeyond(undriven(design, arborId), 'Water wheel', arborId, {
      ...{ kind: 'waterwheel', at: 0, type: 'over', radius: 1800, width: 800, flow: 150, head: 800 },
    }),
  numbers: { radius: [1, 1e5], width: [1, 1e5], flow: [0, 1e6], head: [0, 1e6] },
  choices: () => ({ type: ['over', 'under'] }),
  size: (p) => `Ø ${plain(p.radius / 500)} m × ${plain(p.width / 1000)} m`,
  outside: true,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  // Most of its oak is in the rim, and an overshot wheel carries water as well.
  inertia: (p) => 2 * discInertia(p.radius, p.width, 720, 0.12) + (p.radius / 1000) ** 2 * p.flow,
  source: (p) => ({ torque: waterTorque(p, 0)[0], speed: runaway(p) }),
  efforts: (p, { way }) => {
    const turns = way(p.arborId);
    return [
      {
        ...{ terms: [{ body: p.arborId, k: 1 }], part: p },
        at: (speed) => {
          const [torque, slope] = waterTorque(p, speed * turns);
          return [torque * turns, slope];
        },
      },
    ];
  },
  fields: (p) => [
    {
      type: 'number',
      ...{ label: 'Water', value: p.flow, unit: 'l/s', min: 0, max: 5000, step: 10 },
      to: (flow) => ({ flow }),
    },
    {
      type: 'choice',
      ...{ label: 'Comes in', value: p.type },
      options: [
        { value: 'over', label: 'From above' },
        { value: 'under', label: 'From below' },
      ],
      to: (v) => ({ type: v === 'under' ? 'under' : 'over' }),
    },
    metres('Diameter', p.radius * 2, (d) => ({ radius: tidy(d / 2) }), 25),
    metres('Width', p.width, (width) => ({ width }), 6),
    ...(p.type === 'under' ? [metres<WaterWheelPart>('Fall', p.head, (head) => ({ head }), 10)] : []),
    { type: 'fact', label: 'Can give', text: `${(waterPower(p) / 1000).toFixed(1)} kW` },
    {
      type: 'check',
      ...{ label: 'Turns the other way', value: p.reverse === true, deep: true },
      to: (reverse) => ({ reverse }),
    },
  ],
};

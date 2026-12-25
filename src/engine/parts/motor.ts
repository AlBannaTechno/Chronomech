import { addMotor } from '../compose';
import { plain, tidy } from './size';
import { MACHINES, type OnArbor, type SpecOf } from './types';

export interface MotorPart extends OnArbor {
  kind: 'motor';
  /** Torque when held still, N·m, and speed without a load. */
  torque: number;
  rpm: number;
  /** How many times larger than the one for a gearbox. */
  size?: number;
  /** Turns clockwise. */
  reverse?: boolean;
}

/** Half its length and its radius, mm, at the size for a gearbox. */
export const MOTOR = { half: 31, radius: 33 };

const RAD = Math.PI / 30;

export const motor: SpecOf<'motor'> = {
  label: 'Motor',
  tool: {
    label: 'Motor',
    shelf: 'Power',
    kinds: MACHINES,
    usual: ['machine'],
    text: 'Drives the arbor',
    words: 'electric engine drive power source',
  },
  add: addMotor,
  numbers: { torque: [0, 1e9], rpm: [0, 1e7], 'size?': [1e-3, 1e3] },
  size: (p) => `${plain(p.torque)} N·m, ${plain(p.rpm)} rpm`,
  outside: true,
  halfHeight: (p) => MOTOR.half * (p.size ?? 1),
  reach: (p) => MOTOR.radius * (p.size ?? 1),
  inertia: (p) => 2.4e-4 * (p.size ?? 1) ** 5,
  source: (p) => ({ torque: p.torque, speed: p.rpm * RAD }),
  efforts: (p, { way }) => {
    // The torque falls in a straight line from standing still to the speed without a load.
    const slope = -p.torque / (p.rpm * RAD);
    const push = p.torque * way(p.arborId);
    return [{ terms: [{ body: p.arborId, k: 1 }], part: p, at: (speed) => [push + slope * speed, slope] }];
  },
  fields: (p) => [
    {
      type: 'number',
      ...{ label: 'Speed without load', value: p.rpm, unit: 'rpm', min: 1, max: 60000 },
      ...{ step: 50, to: (rpm: number) => ({ rpm }) },
    },
    {
      type: 'number',
      ...{ label: 'Torque when held still', value: p.torque, unit: 'N·m', min: 0.001, max: 1e6 },
      ...{ step: 0.1, to: (torque: number) => ({ torque }) },
    },
    {
      type: 'number',
      ...{ label: 'Radius', value: MOTOR.radius * (p.size ?? 1), unit: 'mm', min: 5, step: 5, deep: true },
      to: (radius) => ({ size: tidy(radius / MOTOR.radius) }),
    },
    {
      type: 'check',
      ...{ label: 'Turns the other way', value: p.reverse === true, deep: true },
      to: (reverse) => ({ reverse }),
    },
  ],
};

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
  /** Goes this many turns one way and then back, as the motor of a robot does. */
  turns?: number;
}

/** Half its length and its radius, mm, at the size for a gearbox. */
export const MOTOR = { half: 31, radius: 33 };

const RAD = Math.PI / 30;

/** Torque of a motor that a control lets go to and fro, slowly at both ends. `now` says which way it goes. */
function toAndFro(p: MotorPart, now: { way: 1 | -1 }, come: number, speed: number): [number, number] {
  const [all, full] = [2 * Math.PI * (p.turns ?? 1), p.rpm * RAD];
  if (come >= all) now.way = -1;
  if (come <= 0) now.way = 1;
  const near = Math.max(0, Math.min(come, all - come));
  const aim = now.way * full * Math.max(0.05, Math.min(1, Math.sqrt(near / (0.15 * all))));
  const slope = -p.torque / (0.08 * full);
  const push = slope * (speed - aim);
  return Math.abs(push) > p.torque ? [Math.sign(push) * p.torque, 0] : [push, slope];
}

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
  numbers: { torque: [0, 1e9], rpm: [0, 1e7], 'size?': [1e-3, 1e3], 'turns?': [1e-3, 1e6] },
  size: (p) => `${plain(p.torque)} N·m, ${plain(p.rpm)} rpm`,
  outside: true,
  halfHeight: (p) => MOTOR.half * (p.size ?? 1),
  reach: (p) => MOTOR.radius * (p.size ?? 1),
  inertia: (p) => 2.4e-4 * (p.size ?? 1) ** 5,
  source: (p) => ({ torque: p.torque, speed: p.rpm * RAD }),
  efforts: (p, { way, own }) => {
    // The torque falls in a straight line from standing still to the speed without a load.
    const slope = -p.torque / (p.rpm * RAD);
    const push = p.torque * way(p.arborId);
    const terms = [{ body: p.arborId, k: 1 }];
    if (p.turns === undefined) return [{ terms, part: p, at: (speed) => [push + slope * speed, slope] }];
    const now = own(p.id, () => ({ way: 1 as 1 | -1 }));
    const turns = way(p.arborId);
    return [
      {
        ...{ terms, part: p },
        at: (speed, angle) => {
          if (angle === null) return [push + slope * speed, slope];
          const [torque, change] = toAndFro(p, now, angle * turns, speed * turns);
          return [torque * turns, change];
        },
      },
    ];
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
    {
      type: 'check',
      ...{ label: 'Turns to and fro', value: p.turns !== undefined, deep: true },
      to: (v) => ({ turns: v ? 10 : undefined }),
    },
    ...(p.turns === undefined
      ? []
      : [
          {
            type: 'number' as const,
            ...{ label: 'Turns each way', value: p.turns, min: 0.1, step: 1, deep: true },
            to: (turns: number) => ({ turns }),
          },
        ]),
  ],
};

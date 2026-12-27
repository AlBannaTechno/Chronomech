import { STANDARD_PRESSURE_ANGLE } from '../../engine/gear';
import { pocket, wall, wrist } from './clocks';
import type {
  BrakeSpec,
  GearFinish,
  GearSpec,
  Machine,
  MotorSpec,
  PlanetarySpec,
  ShaftSpec,
} from './machine';

const gear = (
  id: string,
  label: string,
  shaftId: string,
  layer: number,
  teeth: number,
  module: number,
  width: number,
  finish: GearFinish,
): GearSpec => ({
  id,
  label,
  shaftId,
  layer,
  teeth,
  module,
  width,
  finish,
  pressureAngle: STANDARD_PRESSURE_ANGLE,
});

const motor = (shaftId: string): MotorSpec => ({
  shaftId,
  stallTorque: 1.2,
  noLoadRpm: 6000,
  rotorInertia: 4e-5,
});
const brake = (shaftId: string): BrakeSpec => ({ shaftId, inertia: 0.01 });

/** Places a shaft at the exact meshing distance from another, in a chosen direction. */
function beside(from: ShaftSpec, distance: number, degrees: number, id: string): ShaftSpec {
  const a = (degrees * Math.PI) / 180;
  return { id, x: from.x + distance * Math.cos(a), y: from.y + distance * Math.sin(a) };
}

const s1: ShaftSpec = { id: 's1', x: 0, y: 0 };
const s2 = beside(s1, 85, 330, 's2');
const s3 = beside(s2, 112.5, 35, 's3');
const s4 = beside(s3, 142.5, 340, 's4');

/** Three-stage 60:1 reduction, 6000 rpm motor to 100 rpm output. */
const reductionDrive: Machine = {
  name: 'Reduction gearbox',
  shafts: [s1, s2, s3, s4],
  gears: [
    gear('g1', 'Motor pinion', 's1', 0, 34, 1, 14, 'steel'),
    gear('g2', 'First wheel', 's2', 0, 136, 1, 12, 'titanium'),
    gear('g3', 'Second pinion', 's2', 1, 30, 1.5, 18, 'steel'),
    gear('g4', 'Second wheel', 's3', 1, 120, 1.5, 16, 'bronze'),
    gear('g5', 'Third pinion', 's3', 2, 40, 1.5, 20, 'steel'),
    gear('g6', 'Output wheel', 's4', 2, 150, 1.5, 18, 'umber'),
  ],
  planetaries: [],
  motor: motor('s1'),
  brake: brake('s4'),
};

const stage = (n: number): PlanetarySpec => ({
  ...{ id: `p${n}`, label: `Planetary ${n}`, sunShaftId: `s${n}`, carrierShaftId: `s${n + 1}`, layer: n - 1 },
  ...{ module: 1.5, pressureAngle: STANDARD_PRESSURE_ANGLE, sunTeeth: 20, planetTeeth: 25, planets: 3 },
  ...{ width: 16, finish: 'titanium' },
});

/** Two planetary stages in line, as in a robot joint: 20.25:1 in very little space. */
const planetaryHead: Machine = {
  name: 'Planetary gearhead',
  shafts: ['s1', 's2', 's3'].map((id) => ({ id, x: 0, y: 0 })),
  gears: [],
  planetaries: [stage(1), stage(2)],
  motor: motor('s1'),
  brake: brake('s3'),
};

/** A finished machine of the first days. */
export interface First {
  /** Also names its picture, and the example that it can be built on. */
  id: string;
  machine: Machine;
  /** One sentence for someone who has never seen one. */
  about: string;
}

export const FIVE: First[] = [
  {
    id: 'pocket',
    machine: pocket,
    about:
      'A coiled spring drives five wheels. A balance wheel, ticking five times a second, lets them move one tooth at a time.',
  },
  {
    id: 'wrist',
    machine: wrist,
    about:
      'A weight behind the movement swings with your arm and keeps the spring wound. It ticks eight times a second.',
  },
  {
    id: 'wall',
    machine: wall,
    about:
      'A falling weight drives the wheels. A pendulum decides how fast it may fall, one tick each half second.',
  },
  {
    id: 'reduction',
    machine: reductionDrive,
    about: 'Each pair of gears gives up speed and gains torque, so a small fast motor can turn a heavy load.',
  },
  {
    id: 'planetary',
    machine: planetaryHead,
    about:
      'Small gears circle inside a fixed ring and share the load. This is how robot joints fit so much torque in little space.',
  },
];

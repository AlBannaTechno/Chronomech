import { addPlanetary } from './edit';
import { STANDARD_PRESSURE_ANGLE } from './gear';
import type { BrakeSpec, GearFinish, GearSpec, Machine, MotorSpec, ShaftSpec } from './machine';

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
export const reductionDrive: Machine = {
  name: 'Three-stage reduction drive',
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

/** The smallest useful starting point: one pinion turning one wheel. */
export const starter: Machine = {
  name: 'New gearbox',
  shafts: [s1, beside(s1, 100, 0, 's2')],
  gears: [
    gear('g1', 'Pinion', 's1', 0, 20, 2.5, 16, 'steel'),
    gear('g2', 'Wheel', 's2', 0, 60, 2.5, 14, 'bronze'),
  ],
  planetaries: [],
  // Behind the gears, where they leave a clear view of the teeth.
  motor: { ...motor('s1'), side: 'back' },
  brake: { ...brake('s2'), side: 'back' },
};

const stage = (machine: Machine, shaftId: string) => addPlanetary(machine, shaftId)?.machine ?? machine;
const bare: Machine = {
  ...starter,
  name: 'Two-stage planetary gearhead',
  shafts: [s1],
  gears: [],
  motor: motor('s1'),
  brake: brake('s1'),
};

/** Two planetary stages in line, as in a robot joint: 20.25:1 in very little space. */
export const planetaryHead: Machine = stage(stage(bare, 's1'), 's2');

export const TEMPLATES: { machine: Machine; note: string }[] = [
  { machine: starter, note: 'One pinion and one wheel, ready to build on.' },
  { machine: reductionDrive, note: 'Six gears on four shafts, 60:1.' },
  { machine: planetaryHead, note: 'Two compact stages in line, 20.25:1.' },
];

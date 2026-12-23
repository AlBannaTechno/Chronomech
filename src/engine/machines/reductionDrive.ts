import { STANDARD_PRESSURE_ANGLE } from '../gear';
import type { GearFinish, GearSpec, Machine, ShaftSpec } from '../machine';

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

const gears = [
  gear('g1', 'Motor pinion', 'a', 0, 17, 2, 14, 'steel'),
  gear('g2', 'First wheel', 'b', 0, 68, 2, 12, 'titanium'),
  gear('g3', 'Second pinion', 'b', 1, 18, 2.5, 18, 'steel'),
  gear('g4', 'Second wheel', 'c', 1, 72, 2.5, 16, 'gold'),
  gear('g5', 'Third pinion', 'c', 2, 20, 3, 24, 'steel'),
  gear('g6', 'Output wheel', 'd', 2, 75, 3, 22, 'graphite'),
];

/** Places a shaft at the exact meshing distance from another, in a chosen direction. */
function beside(from: ShaftSpec, distance: number, degrees: number, id: string, label: string): ShaftSpec {
  const a = (degrees * Math.PI) / 180;
  return { id, label, x: from.x + distance * Math.cos(a), y: from.y + distance * Math.sin(a) };
}

const d: ShaftSpec = { id: 'd', label: 'Output', x: 95, y: 0 };
const c = beside(d, 142.5, 160, 'c', 'Shaft 3');
const b = beside(c, 112.5, 215, 'b', 'Shaft 2');
const a = beside(b, 85, 150, 'a', 'Motor');

/** Three-stage 60:1 reduction, 6000 rpm motor to 100 rpm output. */
export const reductionDrive: Machine = {
  name: 'Three-stage reduction drive',
  shafts: [a, b, c, d],
  gears,
  motor: { shaftId: 'a', stallTorque: 1.2, noLoadRpm: 6000, rotorInertia: 4e-5 },
  brake: { shaftId: 'd', maxTorque: 80, inertia: 0.01 },
  pillars: [
    { x: -150, y: 76 },
    { x: -10, y: -96 },
    { x: 54, y: 126 },
  ],
};

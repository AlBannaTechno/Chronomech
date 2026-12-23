import type { ToothSpec } from './gear';

/** A machine is plain data, so it can be saved, shared and edited without touching the solver. */
export interface Machine {
  name: string;
  shafts: ShaftSpec[];
  gears: GearSpec[];
  motor: MotorSpec;
  brake: BrakeSpec;
  /** Where the frame's posts stand. They must clear every gear. */
  pillars: { x: number; y: number }[];
}

export interface ShaftSpec {
  id: string;
  label: string;
  /** Position of the axis in the plane of the gears, mm. */
  x: number;
  y: number;
}

export type GearFinish = 'steel' | 'titanium' | 'gold' | 'graphite';

export interface GearSpec extends ToothSpec {
  id: string;
  label: string;
  shaftId: string;
  /** Gears only mesh with others on the same layer. */
  layer: number;
  /** Face width, mm. */
  width: number;
  finish: GearFinish;
}

/** Permanent-magnet DC motor: torque falls in a straight line from stall to no-load speed. */
export interface MotorSpec {
  shaftId: string;
  stallTorque: number;
  noLoadRpm: number;
  rotorInertia: number;
}

/** Friction-like load: resists with a set torque, whatever the speed. */
export interface BrakeSpec {
  shaftId: string;
  maxTorque: number;
  inertia: number;
}

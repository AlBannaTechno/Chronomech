import type { ToothSpec } from './gear';

/** A machine is plain data, so it can be saved, shared and edited without touching the solver. */
export interface Machine {
  name: string;
  shafts: ShaftSpec[];
  gears: GearSpec[];
  planetaries: PlanetarySpec[];
  motor: MotorSpec;
  brake: BrakeSpec;
}

export interface ShaftSpec {
  id: string;
  /** Position of the axis in the plane of the gears, mm. */
  x: number;
  y: number;
}

export type GearFinish = 'steel' | 'titanium' | 'bronze' | 'umber';

export interface GearSpec extends ToothSpec {
  id: string;
  label: string;
  shaftId: string;
  /** Gears only mesh with others on the same layer. Layer 0 is at the back. */
  layer: number;
  /** Face width, mm. */
  width: number;
  finish: GearFinish;
}

/**
 * A sun gear with planets rolling inside a fixed ring. Power enters through the sun and leaves
 * through the carrier that holds the planets, on a second shaft in line with the first.
 */
export interface PlanetarySpec {
  id: string;
  label: string;
  sunShaftId: string;
  carrierShaftId: string;
  layer: number;
  module: number;
  pressureAngle: number;
  sunTeeth: number;
  planetTeeth: number;
  planets: number;
  width: number;
  finish: GearFinish;
}

/** Which end of its shaft something is mounted on. */
export type Side = 'front' | 'back';

/** Permanent-magnet DC motor: torque falls in a straight line from stall to no-load speed. */
export interface MotorSpec {
  shaftId: string;
  stallTorque: number;
  noLoadRpm: number;
  rotorInertia: number;
  /** Preferred end. The other one is used if a planetary stage is in the way. */
  side?: Side;
}

/** Friction-like load: resists with a set torque, whatever the speed. */
export interface BrakeSpec {
  shaftId: string;
  inertia: number;
  side?: Side;
}

/** One entry in the numbered parts list. */
export interface Part {
  id: string;
  label: string;
  /** Tooth count, or the sun, planet and ring counts of a planetary stage. */
  teeth?: string;
}

export const MOTOR = 'motor';
export const BRAKE = 'brake';

export const ringTeeth = (p: PlanetarySpec) => p.sunTeeth + 2 * p.planetTeeth;

/** Everything a person can select. */
export const partsOf = (machine: Machine): Part[] => [
  { id: MOTOR, label: 'Motor' },
  ...machine.gears.map((g) => ({ id: g.id, label: g.label, teeth: String(g.teeth) })),
  ...machine.planetaries.map((p) => ({
    id: p.id,
    label: p.label,
    teeth: `${p.sunTeeth}/${p.planetTeeth}/${ringTeeth(p)}`,
  })),
  { id: BRAKE, label: 'Brake' },
];

import type { EscapementSpec } from './escapement';
import type { ToothSpec } from './gear';

/** A machine is plain data, so it can be saved, shared and edited without touching the solver. */
export interface Machine {
  /** Given to a design of one's own, under which its changes are kept. The finished machines have none. */
  id?: string;
  name: string;
  shafts: ShaftSpec[];
  gears: GearSpec[];
  planetaries: PlanetarySpec[];
  motor: MotorSpec;
  brake: BrakeSpec;
  /**
   * Makes the machine a clock. Its barrel or drum then sits on the motor shaft, and its escape wheel
   * on the brake shaft, so ratios, checks and edits work the same as in any other gear train.
   */
  clock?: ClockSpec;
}

export interface ShaftSpec {
  id: string;
  /** Position of the axis in the plane of the gears, mm. */
  x: number;
  y: number;
  /**
   * First and last layer the shaft runs through. Left out, it reaches both plates of a gearbox, and in a
   * clock just far enough for what it carries.
   */
  from?: number;
  to?: number;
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
  /** One of the four wheels under the dial that drive the hour hand. They come with the hands. */
  motion?: boolean;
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

/** A wound spring in a barrel, or a weight on a cord around a drum. Both push the first wheel. */
export type SourceSpec = {
  /** Turns of the first wheel from fully wound to run down. */
  turns: number;
  /** Torque when fully wound, N·m. */
  torque: number;
} & (
  | {
      type: 'spring';
      /** Share of the torque left just before the spring runs down. */
      fade: number;
    }
  | {
      type: 'weight';
      drumRadius: number;
      /** How far the weight can sink, mm. */
      drop: number;
    }
);

export type OscillatorSpec = {
  /** Swing to each side when fully wound, and the most it can be, radians. */
  swing: number;
  limit: number;
  /** Total angle around the middle in which it touches the pallets, radians. */
  lift: number;
  /** Radians of swing it takes to lose most of its energy. Higher keeps better time. */
  quality: number;
} & (
  | { type: 'balance'; hz: number; x: number; y: number; radius: number; layer: number }
  | { type: 'pendulum'; length: number; bobRadius: number }
);

export interface ClockSpec {
  style: 'pocket' | 'wrist' | 'wall';
  /** Real millimetres for each millimetre drawn. A watch is drawn ten times its size. */
  scale: number;
  /** Depth from one layer to the next, mm as drawn. */
  pitch: number;
  source: SourceSpec;
  escapement: EscapementSpec & { layer: number };
  /** Torque at the escape wheel that gives the full swing, N·m. */
  driveTorque: number;
  oscillator: OscillatorSpec;
  /** Shaft that carries each hand. */
  hands: { hour: string; minute: string; second?: string };
  /** Radius of the ring of numerals, outside and inside, mm. */
  dial: { outer: number; inner: number };
  /** Weight that winds the spring as the wrist moves. */
  rotor?: boolean;
}

/** One entry in the numbered parts list. */
export interface Part {
  id: string;
  label: string;
  /** Tooth count, or the sun, planet and ring counts of a planetary stage. */
  teeth?: string;
  /** Small wheels of a clock that would only crowd the picture if each carried a mark. */
  minor?: boolean;
}

export const MOTOR = 'motor';
export const BRAKE = 'brake';

export const ESCAPE = 'escape';
export const PALLETS = 'pallets';
export const HANDS = 'hands';

export const ringTeeth = (p: PlanetarySpec) => p.sunTeeth + 2 * p.planetTeeth;

const gearParts = (machine: Machine): Part[] =>
  machine.gears.map((g) => ({
    id: g.id,
    label: g.label,
    teeth: String(g.teeth),
    minor: machine.clock && (g.teeth < 16 || g.motion || g.shaftId === machine.motor.shaftId),
  }));

const clockParts = (machine: Machine, clock: ClockSpec): Part[] => [
  { id: MOTOR, label: clock.source.type === 'spring' ? 'Mainspring' : 'Weight' },
  ...gearParts(machine),
  { id: ESCAPE, label: 'Escape wheel', teeth: String(clock.escapement.teeth) },
  { id: PALLETS, label: clock.escapement.type === 'lever' ? 'Lever' : 'Anchor' },
  { id: BRAKE, label: clock.oscillator.type === 'balance' ? 'Balance wheel' : 'Pendulum' },
  { id: HANDS, label: 'Hands' },
];

export const hasBrake = (machine: Machine) => machine.motor.shaftId !== machine.brake.shaftId;

/** Everything a person can select. */
export const partsOf = (machine: Machine): Part[] =>
  machine.clock
    ? clockParts(machine, machine.clock)
    : [
        { id: MOTOR, label: 'Motor' },
        ...gearParts(machine),
        ...machine.planetaries.map((p) => ({
          id: p.id,
          label: p.label,
          teeth: `${p.sunTeeth}/${p.planetTeeth}/${ringTeeth(p)}`,
        })),
        // Until the train has two ends there is nothing for the brake to do.
        ...(hasBrake(machine) ? [{ id: BRAKE, label: 'Brake' }] : []),
      ];

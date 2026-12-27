import { palletDistance } from '../../engine/escapement';
import { STANDARD_PRESSURE_ANGLE } from '../../engine/gear';
import { Drivetrain } from './drivetrain';
import type { GearFinish, GearSpec, Machine, ShaftSpec } from './machine';

const DEG = Math.PI / 180;

type GearRow = [
  id: string,
  label: string,
  shaftId: string,
  layer: number,
  teeth: number,
  module: number,
  width: number,
  finish: GearFinish,
];
const gears = (rows: GearRow[]): GearSpec[] =>
  rows.map(([id, label, shaftId, layer, teeth, module, width, finish]) => ({
    id,
    label,
    shaftId,
    layer,
    teeth,
    module,
    width,
    finish,
    pressureAngle: STANDARD_PRESSURE_ANGLE,
    ...(shaftId === 'motion' || shaftId === 'hour' || label === 'Cannon pinion' ? { motion: true } : {}),
  }));

type Point = { x: number; y: number };
const beside = (from: Point, distance: number, degrees: number): Point => ({
  x: from.x + distance * Math.cos(degrees * DEG),
  y: from.y + distance * Math.sin(degrees * DEG),
});

/** Point at given distances from two others, on the left of the line from `a` to `b` if `side` is 1. */
function between(a: Point, ra: number, b: Point, rb: number, side: 1 | -1): Point {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const along = (d * d + ra * ra - rb * rb) / (2 * d);
  const off = Math.sqrt(ra * ra - along * along) * side;
  const [ux, uy] = [(b.x - a.x) / d, (b.y - a.y) / d];
  return { x: a.x + ux * along - uy * off, y: a.y + uy * along + ux * off };
}

const shaft = (id: string, at: Point, from?: number, to?: number): ShaftSpec => ({
  id,
  ...at,
  ...(from === undefined ? {} : { from }),
  ...(to === undefined ? {} : { to }),
});
const centre: Point = { x: 0, y: 0 };

/** Unused by clocks, but every machine has them. */
const motor = { stallTorque: 1, noLoadRpm: 1, rotorInertia: 0 };

function pocketWatch(): Machine {
  const barrel = beside(centre, 90, 122);
  const fourth = { x: 0, y: -96 };
  const third = between(centre, 76.5, fourth, 63.75, -1);
  const escapeAt = beside(fourth, 59.4, 14);
  const escapement = {
    type: 'lever' as const,
    teeth: 15,
    radius: 31,
    span: 2.5,
    axis: 62 * DEG,
    palletSwing: 10 * DEG,
    layer: 2,
  };
  const pallets = beside(escapeAt, palletDistance(escapement), 62);
  const balance = beside(pallets, 56, 62);
  const hour = centre;
  const motion = beside(centre, 36, 150);
  return {
    name: 'Vintage pocket watch',
    shafts: [
      shaft('barrel', barrel, 1, 3),
      shaft('centre', centre, 0, 6),
      shaft('third', third, 0, 3),
      shaft('fourth', fourth, 1, 6),
      shaft('escape', escapeAt, 1, 3),
      shaft('motion', motion, 4, 5),
      shaft('hour', hour, 5, 6),
    ],
    gears: gears([
      ['g1', 'Barrel', 'barrel', 1, 80, 2, 8, 'bronze'],
      ['g2', 'Centre pinion', 'centre', 1, 10, 2, 9, 'steel'],
      ['g3', 'Centre wheel', 'centre', 0, 80, 1.7, 4, 'bronze'],
      ['g4', 'Third pinion', 'third', 0, 10, 1.7, 8, 'steel'],
      ['g5', 'Third wheel', 'third', 2, 75, 1.5, 4, 'bronze'],
      ['g6', 'Fourth pinion', 'fourth', 2, 10, 1.5, 8, 'steel'],
      ['g7', 'Fourth wheel', 'fourth', 1, 80, 1.35, 4, 'bronze'],
      ['g8', 'Escape pinion', 'escape', 1, 8, 1.35, 8, 'steel'],
      ['g9', 'Cannon pinion', 'centre', 4, 15, 1.2, 7, 'steel'],
      ['g10', 'Minute wheel', 'motion', 4, 45, 1.2, 3.5, 'bronze'],
      ['g11', 'Minute pinion', 'motion', 5, 12, 1.2, 7, 'steel'],
      ['g12', 'Hour wheel', 'hour', 5, 48, 1.2, 3.5, 'bronze'],
    ]),
    planetaries: [],
    motor: { ...motor, shaftId: 'barrel' },
    brake: { shaftId: 'escape', inertia: 0 },
    clock: {
      style: 'pocket',
      scale: 0.1,
      pitch: 11,
      source: { type: 'spring', turns: 4.5, torque: 0.012, fade: 0.55 },
      escapement,
      driveTorque: 0,
      oscillator: {
        type: 'balance',
        hz: 2.5,
        ...balance,
        radius: 60,
        layer: 3,
        swing: 295 * DEG,
        limit: 325 * DEG,
        lift: 50 * DEG,
        quality: 180,
      },
      hands: { hour: 'hour', minute: 'centre', second: 'fourth' },
      dial: { outer: 192, inner: 158 },
    },
  };
}

/** Self-winding, eight beats a second. The seconds hand turns on the centre, inside the minute arbor. */
function wristWatch(): Machine {
  const barrel = beside(centre, 90, 100);
  const third = beside(centre, 76.5, 205);
  const escapeAt = beside(centre, 75.4, 318);
  const escapement = {
    type: 'lever' as const,
    teeth: 20,
    radius: 29,
    span: 3.5,
    axis: 30 * DEG,
    palletSwing: 10 * DEG,
    layer: 4,
  };
  const pallets = beside(escapeAt, palletDistance(escapement), 30);
  const balance = beside(pallets, 50, 80);
  return {
    name: 'Automatic wristwatch',
    shafts: [
      shaft('barrel', barrel, 2, 4),
      shaft('fourth', centre, 0, 7),
      shaft('centre', centre, 2, 6),
      shaft('third', third, 0, 3),
      shaft('escape', escapeAt, 1, 4),
      shaft('motion', beside(centre, 36, 160), 4, 5),
      shaft('hour', centre, 5, 6),
    ],
    gears: gears([
      ['g1', 'Barrel', 'barrel', 2, 80, 2, 8, 'bronze'],
      ['g2', 'Centre pinion', 'centre', 2, 10, 2, 9, 'steel'],
      ['g3', 'Centre wheel', 'centre', 3, 80, 1.7, 4, 'bronze'],
      ['g4', 'Third pinion', 'third', 3, 10, 1.7, 8, 'steel'],
      ['g5', 'Third wheel', 'third', 0, 75, 1.8, 4, 'bronze'],
      ['g6', 'Fourth pinion', 'fourth', 0, 10, 1.8, 8, 'steel'],
      ['g7', 'Fourth wheel', 'fourth', 1, 96, 1.45, 4, 'bronze'],
      ['g8', 'Escape pinion', 'escape', 1, 8, 1.45, 8, 'steel'],
      ['g9', 'Cannon pinion', 'centre', 4, 15, 1.2, 7, 'steel'],
      ['g10', 'Minute wheel', 'motion', 4, 45, 1.2, 3.5, 'bronze'],
      ['g11', 'Minute pinion', 'motion', 5, 12, 1.2, 7, 'steel'],
      ['g12', 'Hour wheel', 'hour', 5, 48, 1.2, 3.5, 'bronze'],
    ]),
    planetaries: [],
    motor: { ...motor, shaftId: 'barrel' },
    brake: { shaftId: 'escape', inertia: 0 },
    clock: {
      style: 'wrist',
      scale: 0.1,
      pitch: 11,
      source: { type: 'spring', turns: 6, torque: 0.009, fade: 0.6 },
      escapement,
      driveTorque: 0,
      oscillator: {
        type: 'balance',
        hz: 4,
        ...balance,
        radius: 50,
        layer: 5,
        swing: 300 * DEG,
        limit: 325 * DEG,
        lift: 50 * DEG,
        quality: 200,
      },
      hands: { hour: 'hour', minute: 'centre', second: 'fourth' },
      dial: { outer: 190, inner: 156 },
      rotor: true,
    },
  };
}

/** Length of a pendulum, mm, for a full swing there and back in `period` seconds. */
const pendulumLength = (period: number, swing: number) =>
  9810 * (period / (2 * Math.PI * (1 + swing ** 2 / 16))) ** 2;

function wallClock(): Machine {
  const great = beside(centre, 52, 196);
  const escapeAt = { x: 0, y: 60 };
  const third = between(centre, 41.6, escapeAt, 30.8, -1);
  const swing = 4.5 * DEG;
  return {
    name: 'Pendulum wall clock',
    shafts: [
      shaft('great', great, 1, 2),
      shaft('centre', centre, 0, 5),
      shaft('third', third, 0, 2),
      shaft('escape', escapeAt, 2, 3),
      shaft('motion', beside(centre, 30, 300), 3, 4),
      shaft('hour', centre, 4, 5),
    ],
    gears: gears([
      ['g1', 'Great wheel', 'great', 1, 96, 1, 5, 'bronze'],
      ['g2', 'Centre pinion', 'centre', 1, 8, 1, 10, 'steel'],
      ['g3', 'Centre wheel', 'centre', 0, 96, 0.8, 4, 'bronze'],
      ['g4', 'Third pinion', 'third', 0, 8, 0.8, 10, 'steel'],
      ['g5', 'Third wheel', 'third', 2, 80, 0.7, 4, 'bronze'],
      ['g6', 'Escape pinion', 'escape', 2, 8, 0.7, 10, 'steel'],
      ['g7', 'Cannon pinion', 'centre', 3, 15, 1, 8, 'steel'],
      ['g8', 'Minute wheel', 'motion', 3, 45, 1, 4, 'bronze'],
      ['g9', 'Minute pinion', 'motion', 4, 12, 1, 8, 'steel'],
      ['g10', 'Hour wheel', 'hour', 4, 48, 1, 4, 'bronze'],
    ]),
    planetaries: [],
    motor: { ...motor, shaftId: 'great' },
    brake: { shaftId: 'escape', inertia: 0 },
    clock: {
      style: 'wall',
      scale: 1,
      pitch: 11,
      // A 1.4 kg weight on a pulley, so half of it pulls on the cord.
      source: {
        type: 'weight',
        turns: 2.5,
        torque: 1.4 * 9.81 * 0.5 * 0.018,
        drumRadius: 18,
        drop: Math.PI * 18 * 2.5,
      },
      escapement: {
        type: 'deadbeat',
        teeth: 30,
        radius: 24,
        span: 7.5,
        axis: 90 * DEG,
        palletSwing: 3 * DEG,
        layer: 3,
      },
      driveTorque: 0,
      oscillator: {
        type: 'pendulum',
        length: pendulumLength(1, swing),
        bobRadius: 26,
        swing,
        limit: 7 * DEG,
        lift: 3 * DEG,
        quality: 900,
      },
      hands: { hour: 'hour', minute: 'centre' },
      dial: { outer: 110, inner: 88 },
    },
  };
}

/** Matches the escapement to the train, so that a full wind gives the full swing. */
function balanced(machine: Machine): Machine {
  if (!machine.clock) return machine;
  const perTorque = new Drivetrain(machine).reflectedLoad(1);
  return { ...machine, clock: { ...machine.clock, driveTorque: machine.clock.source.torque / perTorque } };
}

export const pocket = balanced(pocketWatch());
export const wrist = balanced(wristWatch());
export const wall = balanced(wallClock());

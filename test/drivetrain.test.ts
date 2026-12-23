import { describe, expect, it } from 'vitest';
import {
  Drivetrain,
  MESH_EFFICIENCY,
  PLANETARY_EFFICIENCY,
  type ShaftReading,
} from '../src/engine/drivetrain';
import { STANDARD_PRESSURE_ANGLE } from '../src/engine/gear';
import type { GearSpec, Machine } from '../src/engine/machine';
import { planetaryHead, reductionDrive } from '../src/engine/templates';

const read = (d: Drivetrain, id: string) => d.readings.get(id) as ShaftReading;
const settle = (d: Drivetrain, throttle: number, loadTorque: number, seconds = 20) => {
  for (let t = 0; t < seconds; t += 1 / 240) d.step(1 / 240, { throttle, loadTorque });
};

describe('the reduction drive', () => {
  it('finds three meshes and a 60:1 reduction that reverses direction', () => {
    const d = new Drivetrain(reductionDrive);
    expect(d.meshes).toHaveLength(3);
    expect(d.conflicts).toHaveLength(0);
    expect(d.reduction).toBeCloseTo(60, 9);
    expect(d.shaft('s4').ratio).toBeCloseTo(-1 / 60, 12);
  });

  it('settles where motor torque equals the reflected load', () => {
    const d = new Drivetrain(reductionDrive);
    settle(d, 1, 18);
    const motorTorque = 18 / 60 / MESH_EFFICIENCY ** 3;
    expect(read(d, 's4').torque).toBeCloseTo(18, 4);
    expect(read(d, 's1').torque).toBeCloseTo(motorTorque, 4);
    expect(read(d, 's1').rpm).toBeCloseTo(6000 * (1 - motorTorque / 1.2), 1);
    expect(read(d, 's4').rpm).toBeCloseTo(-read(d, 's1').rpm / 60, 6);
  });

  it('loses exactly the mesh friction between motor and output', () => {
    const d = new Drivetrain(reductionDrive);
    settle(d, 1, 18);
    expect(read(d, 's4').power / read(d, 's1').power).toBeCloseTo(MESH_EFFICIENCY ** 3, 6);
  });

  it('stalls under too much load and starts again when it is lifted', () => {
    const d = new Drivetrain(reductionDrive);
    settle(d, 1, 80);
    expect(d.stalled).toBe(true);
    expect(read(d, 's1').torque).toBeCloseTo(1.2, 6);
    expect(read(d, 's4').torque).toBeCloseTo(1.2 * 60 * MESH_EFFICIENCY ** 3, 6);
    settle(d, 1, 10);
    expect(d.stalled).toBe(false);
  });

  it('coasts to a stop with the power off and never runs backwards', () => {
    const d = new Drivetrain(reductionDrive);
    settle(d, 1, 5);
    let slowest = d.speed;
    for (let i = 0; i < 2400; i++) {
      d.step(1 / 240, { throttle: 0, loadTorque: 5 });
      expect(d.speed).toBeLessThanOrEqual(slowest);
      slowest = d.speed;
    }
    expect(d.speed).toBe(0);
    expect(read(d, 's4').torque).toBe(0);
  });

  it('reaches the same speed whatever the time step', () => {
    const fine = new Drivetrain(reductionDrive);
    const coarse = new Drivetrain(reductionDrive);
    for (let i = 0; i < 1000; i++) fine.step(0.001, { throttle: 1, loadTorque: 10 });
    for (let i = 0; i < 20; i++) coarse.step(0.05, { throttle: 1, loadTorque: 10 });
    expect(coarse.speed / fine.speed).toBeCloseTo(1, 1);
  });
});

it('drives a planetary gearhead at the textbook ratio, without reversing', () => {
  const d = new Drivetrain(planetaryHead);
  expect(d.reduction).toBeCloseTo((1 + 70 / 20) ** 2, 9);
  expect(d.path).toHaveLength(3);
  settle(d, 1, 5);
  const [input, , output] = d.path.map((s) => read(d, s.spec.id));
  expect(output?.rpm).toBeGreaterThan(0);
  expect((output?.power ?? 0) / (input?.power ?? 1)).toBeCloseTo(PLANETARY_EFFICIENCY ** 2, 6);
});

it('reports a jam when three gears all touch each other', () => {
  const side = 80;
  const g = (id: string): GearSpec => ({
    id,
    label: id,
    shaftId: id,
    layer: 0,
    teeth: 40,
    module: 2,
    width: 10,
    finish: 'steel',
    pressureAngle: STANDARD_PRESSURE_ANGLE,
  });
  const machine: Machine = {
    ...reductionDrive,
    shafts: [
      { id: 's1', x: 0, y: 0 },
      { id: 's2', x: side, y: 0 },
      { id: 's4', x: side / 2, y: (side * Math.sqrt(3)) / 2 },
    ],
    gears: [g('s1'), g('s2'), g('s4')],
  };
  const d = new Drivetrain(machine);
  expect(d.conflicts).toHaveLength(1);
  settle(d, 1, 0, 1);
  expect(d.speed).toBe(0);
});

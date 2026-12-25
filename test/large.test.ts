import { describe, expect, it } from 'vitest';
import { addArbor, addPart } from '../src/engine/compose';
import { type Design, emptyDesign, type Part } from '../src/engine/design';
import type { MillstonePart } from '../src/engine/parts/millstone';
import { stoneTorque } from '../src/engine/parts/millstone';
import { type SailsPart, sailsPower, sailsRunaway, sailsStall } from '../src/engine/parts/sails';
import { meanTorque, type SteamPart, steamPose, steamSizes, steamTorque } from '../src/engine/parts/steam';
import { shareAt, type TurbinePart, turbineTorque } from '../src/engine/parts/turbine';
import { runaway, type WaterWheelPart, waterPower, waterTorque } from '../src/engine/parts/waterwheel';
import { Train } from '../src/engine/train';

const on = { id: 'x', name: 'It', arborId: 'a1', at: 0 };
const RPM = Math.PI / 30;
const wheel: WaterWheelPart = {
  ...{ ...on, kind: 'waterwheel', type: 'over', radius: 1800, width: 800, flow: 150, head: 800 },
};
const engine: SteamPart = {
  ...{ ...on, kind: 'steam', bore: 203.2, stroke: 762, pressure: 4.15, rpm: 70, cutoff: 0.5, direction: 0 },
};
const rotor: TurbinePart = {
  ...{ ...on, kind: 'turbine', radius: 24100, shown: 1500, wind: 14, rated: 750 },
};

/** Parts on one large arbor. */
function shaft(...parts: Part[]): Design {
  let { design, id } = addArbor(emptyDesign('large'), { x: 0, y: 0 });
  for (const { id: _id, name, arborId: _arbor, ...p } of parts) design = addPart(design, name, id, p).design;
  return design;
}
const brake = (torque: number): Part => ({ ...on, kind: 'brake', torque, size: 10 });

describe('a water wheel', () => {
  it('gives four fifths of what the falling water holds', () => {
    expect(waterPower(wheel)).toBeCloseTo(0.8 * 9.81 * 150 * 3.6, 6);
    // 11 rpm: 3.68 kN·m.
    expect(waterTorque(wheel, 11 * RPM)[0]).toBeCloseTo(3680, -2);
  });
  it('loses its water when it runs too fast', () => {
    // 1.4 m across: water flies out from 2.7 rad/s on, and at 4.2 it gives nothing.
    expect(runaway({ ...wheel, radius: 700 })).toBeCloseTo(4.26, 1);
    expect(waterTorque(wheel, runaway(wheel))[0]).toBeCloseTo(0, 6);
  });
  it('gives most at half the speed of the stream when pushed from below', () => {
    const under = { ...wheel, type: 'under' as const };
    const half = runaway(under) / 2;
    expect(waterTorque(under, half)[0] * half).toBeCloseTo(waterPower(under), 6);
    expect(waterPower(under)).toBeLessThan(waterPower(wheel) / 4);
  });
});

describe('the sails of a windmill', () => {
  const mill: SailsPart = { ...on, kind: 'sails', radius: 9400, sails: 4, wind: 8, cloth: 1 };
  it('take a fifth of the wind at best', () => {
    const best = sailsRunaway(mill) / 2;
    const power = (sailsStall(mill) / 2) * best;
    expect(power).toBeCloseTo(sailsPower(mill), 6);
    expect(power / (0.5 * 1.225 * Math.PI * 9.4 ** 2 * 512)).toBeCloseTo(0.2, 6);
  });
  it('grow eight times stronger when the wind doubles', () => {
    expect(sailsPower({ ...mill, wind: 16 }) / sailsPower(mill)).toBeCloseTo(8, 9);
  });
  it('drive two stones as large as in a real mill of that size', () => {
    const stone: MillstonePart = { ...on, kind: 'millstone', radius: 700, grain: 1 };
    // About 10 kW each at a hundred turns a minute.
    expect((stoneTorque(stone) * 100 * RPM) / 1000).toBeCloseTo(10, 0);
  });
});

describe('a wind turbine', () => {
  it('follows the known curve of three blades', () => {
    const best = Array.from({ length: 1500 }, (_, i) => i / 100).reduce((a, b) =>
      shareAt(b) > shareAt(a) ? b : a,
    );
    expect(shareAt(best)).toBeCloseTo(0.48, 2);
    expect(best).toBeCloseTo(8.1, 0);
  });
  it('never gives more than its full power, and stops in a storm', () => {
    const speed = 22.1 * RPM;
    expect(turbineTorque(rotor, speed) * speed).toBeCloseTo(750_000, 0);
    expect(turbineTorque({ ...rotor, wind: 6 }, speed) * speed).toBeLessThan(200_000);
    expect(turbineTorque({ ...rotor, wind: 30 }, speed)).toBe(0);
  });
});

describe('a steam engine', () => {
  it('gives what the work of the steam comes to', () => {
    // 203 × 762 mm, 4.15 bar, half cut-off: 2562 N·m with a rod five times the crank.
    expect(meanTorque(engine)).toBeCloseTo(2562, -2);
    let most = 0;
    for (let a = 0; a < 6.28; a += 0.01) most = Math.max(most, steamTorque(engine, a));
    expect(most / meanTorque(engine)).toBeCloseTo(1.97, 1);
  });
  it('gives nothing at its dead points, and moves its piston one stroke', () => {
    expect(steamTorque(engine, 0)).toBeCloseTo(0, 6);
    expect(steamTorque(engine, Math.PI)).toBeCloseTo(0, 6);
    expect(steamPose(engine, 0).piston - steamPose(engine, Math.PI).piston).toBeCloseTo(762, 6);
    const { from, to } = steamSizes(engine);
    expect(steamPose(engine, Math.PI).piston).toBeGreaterThan(from);
    expect(steamPose(engine, 0).piston).toBeLessThan(to);
  });
  const fly: Part = { ...on, kind: 'flywheel', radius: 1100, width: 200, material: 'iron' };
  /** Least and most speed over the last turns, rpm. */
  const run = (design: Design, seconds: number) => {
    const train = new Train(design);
    const [m] = train.mechanisms;
    const seen: number[] = [];
    for (let t = 0; t < seconds; t += 1 / 240) {
      if (m) train.step(m, 1 / 240);
      if (t > seconds - 3) seen.push(Math.abs(train.speedOf('a1')) / RPM);
    }
    return [Math.min(...seen), Math.max(...seen)] as const;
  };
  it('runs evenly with a flywheel, at the speed of its governor', () => {
    const [low, high] = run(shaft(engine, fly, brake(1500)), 60);
    expect(low).toBeGreaterThan(65);
    expect(high).toBeLessThan(74);
    expect((high - low) / 70).toBeLessThan(0.06);
    const light = run(shaft(engine, { ...fly, radius: 600 } as Part, brake(1500)), 60);
    expect(light[1] - light[0]).toBeGreaterThan(2 * (high - low));
  });
  it('is held to the speed that the balance of power says', () => {
    const train = new Train(shaft(engine, fly, brake(1500)));
    expect(train.steadyOf('a1')).toBeGreaterThan(67);
    expect(train.steadyOf('a1')).toBeLessThan(72);
    expect(new Train(shaft(engine, fly, brake(9000))).steadyOf('a1')).toBe(0);
  });
});

it('lets a generator hold a rotor at its speed', () => {
  const load: Part = { ...on, kind: 'brake', type: 'generator', torque: 300_000, rpm: 22.1, size: 10 };
  const train = new Train(shaft(rotor, load));
  expect(train.steadyOf('a1')).toBeGreaterThan(21.4);
  expect(train.steadyOf('a1')).toBeLessThan(22.5);
});

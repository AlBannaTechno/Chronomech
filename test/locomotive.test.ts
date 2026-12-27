import { describe, expect, it } from 'vitest';
import { remove, updateArbor } from '../src/engine/compose';
import type { Design, Part } from '../src/engine/design';
import { adviceFor } from '../src/engine/join';
import { railsOf, rolling, wheelsOf } from '../src/engine/parts/rails';
import { changeWheels, type RailWheelPart } from '../src/engine/parts/railwheel';
import type { SteamPart } from '../src/engine/parts/steam';
import { rodsAt, valveGear, valvePose } from '../src/engine/parts/valvegear';
import { Train } from '../src/engine/train';
import { example, Hand, issues } from './hand';

/** Two axles on rails, with rods between their wheels. */
function trolley() {
  const h = new Hand('large', 0.15, 100);
  h.design = { ...h.design, pose: 'upright' };
  h.rect(6400, 900, -800);
  const axles = [h.arbor(0, 0), h.arbor(-1600, 0)] as const;
  for (const id of axles) h.on('railwheel', id);
  h.link('rod', [0, 0], [-1600, 0]);
  h.rect(6400, 900, -800);
  return { h, axles };
}
const of = <K extends Part['kind']>(design: Design, kind: K) =>
  design.parts.filter((p): p is Extract<Part, { kind: K }> => p.kind === kind);

/** Speed of every arbor after some seconds from a standstill, rpm. */
function run(design: Design, seconds: number) {
  const train = new Train(design);
  for (let i = 0; i < seconds * 240; i++) for (const m of train.mechanisms) train.step(m, 1 / 240);
  return (id: string) => train.readings.get(id)?.rpm ?? 0;
}

describe('wheels on rails', () => {
  it('come in pairs, and get rails under them', () => {
    const { h, axles } = trolley();
    const wheels = wheelsOf(h.design);
    expect(wheels.map((w) => w.side).sort()).toEqual(['back', 'back', 'front', 'front']);
    expect(railsOf(h.design)?.level).toBeCloseTo(-(wheels[0] as RailWheelPart).radius, 6);
    expect(issues(h.design)).toEqual([]);
    expect(railsOf({ ...h.design, pose: 'flat' })).toBeNull();
    expect(railsOf(remove(h.design, [...axles]))).toBeNull();
  });

  it('roll as far as their rim turns', () => {
    const { h, axles } = trolley();
    const radius = (wheelsOf(h.design)[0] as RailWheelPart).radius;
    // One turn a minute, sixty of them in an hour.
    expect(rolling(h.design, (id) => (id === axles[0] ? 1 : 0))).toBeCloseTo(
      (2 * Math.PI * radius * 60) / 1e6,
      9,
    );
  });

  it('say so when they hang in the air, and come down with one button', () => {
    const design = example('locomotive');
    const lifted = updateArbor(design, design.arbors[3]?.id ?? '', { y: 200 });
    expect(issues(lifted).join()).toContain('hangs above the rail');
    const fix = adviceFor(lifted, new Train(lifted))?.fix?.make();
    expect(fix && issues(fix.design)).toEqual([]);
  });

  it('ask for an engine, and one button puts it there', () => {
    const { h } = trolley();
    const advice = adviceFor(h.design, new Train(h.design));
    expect(advice?.title).toBe('Nothing drives the wheels yet');
    const design = advice?.fix?.make()?.design;
    expect(of(design as Design, 'steam')).toHaveLength(2);
    expect(issues(design as Design)).toEqual([]);
    expect(rolling(design as Design, run(design as Design, 5))).toBeGreaterThan(5);
  });

  it('ask for a partner when one of a pair is deleted', () => {
    const { h } = trolley();
    const [wheel] = wheelsOf(h.design) as [RailWheelPart];
    const alone = remove(h.design, [wheel.id]);
    expect(issues(alone).join()).toContain('no wheel at the other end');
  });
});

describe('the arms between the wheels', () => {
  it('make both axles turn as one', () => {
    const design = example('locomotive');
    const speed = run(design, 3);
    const [main, front, rear] = design.arbors.map((a) => speed(a.id)) as [number, number, number];
    expect(Math.abs(main)).toBeGreaterThan(5);
    expect(front).toBeCloseTo(main, 6);
    expect(rear).toBeCloseTo(main, 6);
  });

  it('stay as long as they are: the pins of all wheels are changed together', () => {
    const { h } = trolley();
    const [wheel] = wheelsOf(h.design) as [RailWheelPart];
    const changed = changeWheels(h.design, wheel, { crank: 250 });
    const same = wheelsOf(changed).filter((w) => w.side === wheel.side);
    expect(same.map((w) => w.crank)).toEqual([250, 250]);
    expect(issues(changed)).toEqual([]);
  });

  it('stand a quarter of a turn apart on the two sides, so that it can always start', () => {
    const pins = new Map(wheelsOf(example('locomotive')).map((w) => [w.side, w.pin]));
    expect(Math.abs((pins.get('front') ?? 0) - (pins.get('back') ?? 0))).toBe(90);
  });
});

describe('the locomotive', () => {
  const design = example('locomotive');

  it('picks up speed, and small wheels turn faster', () => {
    const speed = run(design, 20);
    const [main, , , small] = design.arbors.map((a) => Math.abs(speed(a.id))) as [
      number,
      number,
      number,
      number,
    ];
    expect(rolling(design, speed)).toBeGreaterThan(20);
    expect(small / main).toBeCloseTo(1400 / 800, 6);
  });

  it('works without its boiler, its train, or one of its engines', () => {
    const ids = [
      of(design, 'boiler')[0]?.id,
      of(design, 'wagons')[0]?.id,
      of(design, 'steam')[1]?.id,
    ] as string[];
    for (const id of ids) expect(rolling(design, run(remove(design, [id]), 4))).toBeGreaterThan(1);
  });

  it('moves its valve with rods that never change their length', () => {
    const { bore, stroke } = of(design, 'steam')[0] as SteamPart;
    const [crank, rod] = [stroke / 2, 2052];
    for (const way of [1, -1] as const) {
      const gear = valveGear(bore, crank, rod, way);
      const lengths = [gear.eccentric, gear.radius, gear.union, gear.lever];
      const valves: number[] = [];
      for (let a = 0; a < 360; a += 5) {
        const angle = (a * Math.PI) / 180;
        const cross = crank * Math.cos(angle) + Math.sqrt(rod ** 2 - (crank * Math.sin(angle)) ** 2);
        const pose = valvePose(gear, angle, cross);
        const now = Object.entries(rodsAt(pose)).map(([, [p, q]]) => Math.hypot(p.x - q.x, p.y - q.y));
        for (const [i, name] of ['eccentric', 'radius', 'union', 'lever'].entries())
          expect(Math.abs((now[i] ?? 0) / (lengths[i] ?? 1) - 1), `${name} at ${a}`).toBeLessThan(1e-3);
        valves.push(pose.valve);
      }
      expect(Math.max(...valves) - Math.min(...valves)).toBeGreaterThan(bore * 0.1);
    }
  });
});

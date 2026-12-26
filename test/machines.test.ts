import { describe, expect, it } from 'vitest';
import { addArbor, addPlate, updateArbor, updatePart } from '../src/engine/compose';
import { type Design, emptyDesign, type Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { fromFile, toFile } from '../src/engine/files/file';
import { bodiesOf } from '../src/engine/files/shape';
import type { Vec2 } from '../src/engine/gear';
import { adviceFor } from '../src/engine/join';
import { cutGears } from '../src/engine/orrery';
import { fillIn, PARTS } from '../src/engine/parts';
import { type CycloidalPart, cycloidSizes, discPose, lobedDisc } from '../src/engine/parts/cycloidal';
import {
  calm,
  type GovernorPart,
  isAcross,
  type Swing,
  sleeveMass,
  speedAt,
  swingOf,
} from '../src/engine/parts/governor';
import {
  cupOutline,
  efficiencyOf,
  flexStress,
  type HarmonicPart,
  ringInside,
} from '../src/engine/parts/harmonic';
import { type LeverPart, leverTorque } from '../src/engine/parts/lever';
import {
  aheadIn,
  armsOn,
  BODIES,
  daysOf,
  MOON_TURNS,
  type PlanetPart,
  YEAR,
} from '../src/engine/parts/planet';
import { reviewOf } from '../src/engine/review';
import { grounded } from '../src/engine/support';
import { Train } from '../src/engine/train';

const RPM = 30 / Math.PI;
const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;
const texts = (design: Design) => reviewOf(design, new Train(design)).map((i) => i.text);
const find = <K extends Part['kind']>(design: Design, kind: K) =>
  design.parts.find((p) => p.kind === kind) as Extract<Part, { kind: K }>;
const planets = (design: Design) => design.parts.filter((p): p is PlanetPart => p.kind === 'planet');

/** A design with an arbor and some parts on it, one after the other. */
function shaft(kinds: (keyof typeof PARTS)[], pose: Design['pose'] = 'upright') {
  const made = addArbor({ ...emptyDesign('machine'), pose }, { x: 0, y: 0 });
  let { design } = made;
  for (const kind of kinds) design = PARTS[kind].add?.(design, made.id).design ?? design;
  return { design: grounded(emptyDesign('machine'), design), id: made.id };
}
/** Lets a mechanism run for some seconds, and hands out what it does after each of them. */
function run(train: Train, arborId: string, seconds: number, each?: (second: number) => void) {
  const home = train.mechanism(arborId);
  if (!home) throw new Error('Nothing turns');
  for (let s = 1; s <= seconds; s++) {
    for (let i = 0; i < 240; i++) train.step(home, 1 / 240);
    each?.(s);
  }
}

describe('a planetarium', () => {
  it('has the true periods', () => {
    const design = example('planetarium');
    const train = new Train(design);
    const off = Object.fromEntries(
      planets(design)
        .filter((p) => p.radius > 0)
        .map((p) => [p.body, aheadIn(daysOf(design, train, p) ?? 0, BODIES[p.body].days)]),
    );
    expect(Object.keys(off)).toEqual(['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn']);
    // Degrees in a year.
    expect(off.earth).toBeCloseTo(0, 9);
    for (const v of Object.values(off)) expect(Math.abs(v)).toBeLessThan(0.5);
    for (const body of ['mars', 'jupiter', 'saturn']) expect(Math.abs(off[body] ?? 9)).toBeLessThan(0.1);
    // Counted from the teeth alone, by hand: Earth has 39:57 and Mercury 71:25.
    const teeth = (name: string) => {
      const g = design.parts.find((p) => p.name === name);
      return g?.kind === 'gear' ? g.teeth : Number.NaN;
    };
    const quick = train.ratio(find2(design, 'mercury').arborId) / train.ratio(find2(design, 'earth').arborId);
    const pairs = design.parts.flatMap((p) => (p.kind === 'gear' ? [p.teeth] : []));
    expect(teeth('Mercury wheel')).toBe(25);
    expect(pairs).toContain(71);
    expect(quick).toBeCloseTo((71 / 25) * (57 / 39), 9);
  });

  it('has a Moon that keeps its month', () => {
    // Against the stars it turns once more than against the Sun.
    expect(YEAR / (MOON_TURNS + 1)).toBeCloseTo(27.32, 2);
    expect(YEAR / MOON_TURNS).toBeCloseTo(29.53, 2);
  });

  it('puts the longest arm on the widest pipe, and the lowest', () => {
    const { design, id } = shaft(Array(7).fill('planet'), 'flat');
    const arms = planets(design).filter((p) => p.radius > 0);
    expect(arms).toHaveLength(6);
    expect(armsOn(design, id)).toHaveLength(7);
    const bore = (p: PlanetPart) => design.arbors.find((a) => a.id === p.arborId)?.diameter ?? 0;
    for (const [i, p] of arms.entries()) {
      const next = arms[i + 1];
      if (!next) break;
      expect(next.radius).toBeGreaterThan(p.radius);
      expect(bore(next)).toBeGreaterThan(bore(p));
      expect(next.at).toBeLessThan(p.at);
    }
    // All planets stand at one height, whatever the arms do.
    const heights = arms.map((p) => p.at - p.at + (p.at + p.rise));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(6);
    // In any order of the clicks: a planet that is changed into another moves to where that one belongs.
    expect(texts(design).filter((t) => t.includes('in the way'))).toEqual([]);
  });

  it('says what is wrong with a wheel, and cuts the right one', () => {
    const good = example('planetarium');
    const wheel = good.parts.find((p) => p.name === 'Mars wheel') as Part;
    // Cut by itself. The app would give its mate the teeth that this one lost.
    const wrong = {
      ...good,
      parts: good.parts.map((p) => (p === wheel ? ({ ...p, teeth: 90 } as Part) : p)),
    };
    const mars = find2(wrong, 'mars');
    expect(texts(wrong).some((t) => t === 'Nothing turns Mars yet.')).toBe(true);
    const advice = PARTS.planet.advice?.(mars, wrong, new Train(wrong));
    expect(advice?.fix).toBeDefined();
    const fixed = advice?.fix?.make()?.design as Design;
    const after = daysOf(fixed, new Train(fixed), find2(fixed, 'mars')) ?? 0;
    expect(Math.abs(aheadIn(after, mars.days))).toBeLessThan(0.5);
    expect(texts(fixed)).toEqual([]);
  });

  it('cuts all gears for arms that nothing turns, wherever the motor stands', () => {
    for (const [x, y] of [
      [60, 0],
      [-45, 45],
      [0, -75],
      [-90, 0],
      [30, 10],
    ] as const) {
      const made = shaft(Array(7).fill('planet'), 'flat');
      let design = addPlate(made.design, { type: 'round', radius: 130 }, { x: 0, y: 0 }).design;
      const drive = addArbor(design, { x, y });
      design = PARTS.motor.add?.(drive.design, drive.id).design ?? design;
      expect(adviceFor(design, new Train(design))?.fix?.label).toBe('Cut the gears for all arms');
      const cut = cutGears(design)?.design as Design;
      const train = new Train(cut);
      for (const p of planets(cut)) {
        if (p.radius === 0) continue;
        expect(Math.abs(aheadIn(daysOf(cut, train, p) ?? 0, p.days))).toBeLessThan(2);
      }
      expect(texts(cut).filter((t) => !t.includes('held'))).toEqual([]);
      // A bare motor makes them race. The next button gives the Earth a quarter of a minute.
      const slower = adviceFor(cut, train)?.fix;
      expect(slower?.label).toBe('Slow the motor down');
      const calmed = slower?.make()?.design as Design;
      const earth = new Train(calmed).steadyOf(find2(calmed, 'earth').arborId);
      expect(earth).toBeGreaterThan(3);
      expect(earth).toBeLessThan(5);
      expect(adviceFor(calmed, new Train(calmed))).toBeNull();
    }
  });
});
const find2 = (design: Design, body: PlanetPart['body']) =>
  planets(design).find((p) => p.body === body) as PlanetPart;

/** How far a point is inside of an outline, or below zero where it is outside. */
function depth(outline: Vec2[], [x, y]: Vec2) {
  let inside = false;
  let near = Number.POSITIVE_INFINITY;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length] as Vec2;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)),
    );
    near = Math.min(near, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  });
  return inside ? near : -near;
}

describe('a strain wave drive', () => {
  const p = { teeth: 60, module: 1.25, width: 20 } as HarmonicPart;
  it.each([
    [undefined, 60, -1 / 30],
    [undefined, 200, -1 / 100],
    ['ring', 60, 1 / 31],
  ])('with the output on %s and %i teeth turns by the difference of two', (out, teeth, ratio) => {
    const { design, id } = shaft(['motor', 'harmonic']);
    const made = updatePart(design, find(design, 'harmonic').id, { out, teeth } as Partial<Part>);
    const part = find(made, 'harmonic');
    const train = new Train(made);
    expect(train.ratio(part.outId) / train.ratio(id)).toBeCloseTo(ratio, 9);
    run(train, id, 2);
    expect(train.turned(part.outId) / train.turned(id)).toBeCloseTo(ratio, 6);
  });
  it('has teeth that never cut into each other', () => {
    for (const teeth of [40, 60, 100, 200])
      for (const wave of [0, 0.3, 1, 2.5]) {
        const own = { ...p, teeth };
        const ring = ringInside(own);
        const cup = cupOutline(own, (-2 * wave) / teeth, wave);
        for (const at of cup) expect(depth(ring, at)).toBeGreaterThan(-0.03 * own.module);
        // At the long ends of the oval they are in, and across from them they are out.
        const far = cup.map(([x, y]) => Math.hypot(x, y));
        expect(Math.max(...far) - Math.min(...far)).toBeGreaterThan(own.module);
      }
  });
  it('loses more with a higher ratio, and cracks when it bends too far', () => {
    expect(efficiencyOf({ teeth: 200 })).toBeLessThan(efficiencyOf({ teeth: 60 }));
    expect(flexStress({ teeth: 40, module: 1 })).toBeGreaterThan(flexStress({ teeth: 100, module: 1 }));
    const { design } = shaft(['harmonic']);
    const id = find(design, 'harmonic').id;
    expect(texts(updatePart(design, id, { teeth: 40 })).some((t) => t.includes('would crack'))).toBe(true);
    expect(texts(updatePart(design, id, { teeth: 61 })).some((t) => t.includes('even number'))).toBe(true);
  });
});

describe('a cycloidal reducer', () => {
  it.each([
    [undefined, 16, -1 / 15],
    [undefined, 30, -1 / 29],
    ['ring', 16, 1 / 16],
  ])('with the output on %s and %i pins turns by one lobe', (out, pins, ratio) => {
    const { design, id } = shaft(['motor', 'cycloidal']);
    const made = updatePart(design, find(design, 'cycloidal').id, { out, pins } as Partial<Part>);
    const part = find(made, 'cycloidal');
    const train = new Train(made);
    expect(train.ratio(part.outId) / train.ratio(id)).toBeCloseTo(ratio, 9);
  });
  it('rolls on its pins and takes the output along, at any angle', () => {
    for (const pins of [8, 12, 16, 24, 40]) {
      const p = { pins, radius: 42, width: 26 } as CycloidalPart;
      const s = cycloidSizes(p);
      for (const input of [0, 0.4, 2, 7, 33])
        for (const which of [0, 1] as const) {
          const output = -input / (pins - 1);
          const at = discPose(p, which, input, output);
          const [c, n] = [Math.cos(at.lobes), Math.sin(at.lobes)];
          const disc = lobedDisc(p).map(([x, y]): Vec2 => [at.x + x * c - y * n, at.y + x * n + y * c]);
          for (let i = 0; i < pins; i++) {
            const a = (i / pins) * 2 * Math.PI;
            const gap = -depth(disc, [p.radius * Math.cos(a), p.radius * Math.sin(a)]) - s.pin;
            // Every pin touches, or nearly.
            expect(Math.abs(gap)).toBeLessThan(0.02 * p.radius);
            expect(gap).toBeGreaterThan(-0.005 * p.radius);
          }
        }
    }
  });
  it('says what does not fit', () => {
    const { design } = shaft(['cycloidal']);
    const { id } = find(design, 'cycloidal');
    expect(texts(updatePart(design, id, { off: 9 } as Partial<Part>)).join()).toMatch(
      /off its middle|too thick/,
    );
    const thick = updateArbor(design, design.arbors[0]?.id ?? '', { diameter: 60 });
    expect(texts(thick).some((t) => t.includes('too thick'))).toBe(true);
  });
});

describe('a lever arm with a weight', () => {
  const pull = (up: number, pose: Design['pose'] = 'upright') => {
    const { design, id } = shaft(['motor', 'lever'], pose);
    const made = updatePart(design, find(design, 'lever').id, { angle: up } as Partial<Part>);
    const train = new Train(made);
    const home = train.mechanism(id);
    const effort = home?.efforts.find((e) => e.part?.kind === 'lever');
    return { torque: effort?.at(0, 0)[0] ?? 0, most: leverTorque(find(made, 'lever') as LeverPart) };
  };
  it('pulls most when it stands out level, and not at all straight up or down', () => {
    expect(pull(0).torque).toBeCloseTo(0, 9);
    expect(Math.abs(pull(90).torque)).toBeCloseTo(pull(90).most, 6);
    expect(Math.abs(pull(30).torque)).toBeCloseTo(pull(30).most / 2, 6);
    expect(pull(180).torque).toBeCloseTo(0, 6);
    expect(Math.sign(pull(90).torque)).toBe(-Math.sign(pull(-90).torque));
  });
  it('has no weight to lift in a design that lies flat, and says so', () => {
    expect(pull(90, 'flat').torque).toBe(0);
    expect(texts(shaft(['lever'], 'flat').design).some((t) => t.includes('swings level'))).toBe(true);
  });
  it('swings to and fro on the gears of a robot', () => {
    const design = example('robot');
    const train = new Train(design);
    for (const name of ['Left arm', 'Right arm']) {
      const arm = design.parts.find((p) => p.name === name) as LeverPart;
      const seen: number[] = [];
      run(train, arm.arborId, 24, () => seen.push((train.turned(arm.arborId) * 180) / Math.PI));
      const [low, high] = [Math.min(...seen), Math.max(...seen)];
      expect(high - low).toBeGreaterThan(80);
      expect(high - low).toBeLessThan(130);
      // It comes back to where it was instead of creeping away.
      expect(Math.max(...seen.slice(12)) - Math.max(...seen.slice(0, 12))).toBeLessThan(15);
    }
  });
});

describe('a governor', () => {
  const mill = example('steam-engine');
  const ball = find(mill, 'governor') as GovernorPart;
  const engine = find(mill, 'steam');
  const fan = mill.parts.find((p) => p.name === 'Mine fan') as Part;
  const speed = (design: Design, seconds = 60) => {
    const train = new Train(design);
    const seen: number[] = [];
    run(train, engine.arborId, seconds, () => seen.push(Math.abs(train.speedOf(engine.arborId)) * RPM));
    return seen;
  };
  const spread = (seen: number[]) => Math.max(...seen) - Math.min(...seen);

  it('holds the speed of the engine, with a little less under a load', () => {
    const at = (torque: number) => speed(fillIn(mill, fan.id, 'Torque at that speed', torque)).at(-1) ?? 0;
    const [light, usual, heavy] = [at(50), at(250), at(400)];
    expect(usual).toBeGreaterThan(68);
    expect(usual).toBeLessThan(72);
    expect(light).toBeGreaterThan(usual);
    expect(usual).toBeGreaterThan(heavy);
    const { open, shut } = swingOf(ball);
    const pace = 4;
    expect(light).toBeLessThan((speedAt(ball, shut) * RPM) / pace + 0.5);
    expect(heavy).toBeGreaterThan((speedAt(ball, open) * RPM) / pace - 1);
  });
  it('cannot make an engine stronger than it is', () => {
    const seen = speed(fillIn(mill, fan.id, 'Torque at that speed', 900));
    expect(seen.at(-1)).toBeLessThan(60);
  });
  it('lifts its balls by the law of the conical pendulum', () => {
    // Without a weight on the sleeve, the height of the cone is g over the square of the speed.
    const bare = { ...ball, gear: 1, rpm: 60, ball: 1, arm: 300 };
    const height = 9.81 / (60 / RPM) ** 2;
    const load = sleeveMass(bare);
    const angle = (swingOf(bare).open + swingOf(bare).shut) / 2;
    expect(speedAt(bare, angle) * RPM).toBeCloseTo(60, -1);
    expect((0.3 * Math.cos(angle)) / height).toBeCloseTo(1 + load, 0);
  });
  it('gives way as far as it is told', () => {
    for (const band of [0.04, 0.1, 0.3]) {
      const p = { ...ball, band };
      const { open, shut } = swingOf(p);
      expect((speedAt(p, shut) - speedAt(p, open)) / speedAt(p, (open + shut) / 2)).toBeCloseTo(band, 1);
    }
  });
  it('hunts without its oil, or with balls that are too heavy for it', () => {
    const still = speed(mill, 90).slice(60);
    expect(spread(still)).toBeLessThan(0.6);
    const dry = updatePart(mill, ball.id, { damping: ball.damping / 30 } as Partial<Part>);
    const train = new Train(dry);
    expect(calm(dry, train, find(dry, 'governor') as GovernorPart)).toBeLessThan(1);
    expect(spread(speed(dry, 90).slice(60))).toBeGreaterThan(3 * spread(still));
    expect(texts(dry).some((t) => t.includes('hunts'))).toBe(true);
    const fixed = adviceFor(dry, train)?.fix;
    expect(fixed?.label).toBe('Give it enough damping');
    const after = fixed?.make()?.design as Design;
    expect(texts(after)).toEqual([]);
    expect(spread(speed(after, 90).slice(60))).toBeLessThan(0.6);
    const heavy = updatePart(mill, ball.id, { ball: ball.ball * 20 } as Partial<Part>);
    expect(calm(heavy, new Train(heavy), find(heavy, 'governor') as GovernorPart)).toBeLessThan(1);
  });
  it('is calmed by a heavier flywheel', () => {
    const wheel = find(mill, 'flywheel');
    const calmer = updatePart(mill, wheel.id, { width: 360 } as Partial<Part>);
    const of = (d: Design) => calm(d, new Train(d), ball) ?? 0;
    expect(of(calmer)).toBeGreaterThan(of(mill) * 1.2);
  });
  it('keeps its balls where they are when something is changed while it runs', () => {
    const before = new Train(mill);
    run(before, engine.arborId, 30);
    const swing = before.insideOf(ball.id) as Swing;
    expect(swing.angle).toBeGreaterThan(swingOf(ball).rest);
    const after = new Train(fillIn(mill, fan.id, 'Torque at that speed', 300));
    after.adopt(before);
    expect((after.insideOf(ball.id) as Swing).angle).toBeCloseTo(swing.angle, 9);
  });
  it('holds a motor too, on an arbor in any position', () => {
    for (const pose of ['upright', 'flat'] as const) {
      const { design, id } = shaft(['motor', 'governor'], pose);
      const p = find(design, 'governor') as GovernorPart;
      expect(isAcross(design, design.arbors[0] as Design['arbors'][number])).toBe(pose === 'upright');
      const train = new Train(design);
      run(train, id, 20);
      expect(Math.abs((Math.abs(train.speedOf(id)) * RPM) / p.rpm - 1)).toBeLessThan(0.1);
    }
  });
  it('leaves an engine without one as it was', () => {
    // Saved before the part was there: the engine keeps its own range of speeds.
    const { design, id } = shaft(['steam', 'flywheel']);
    const train = new Train(design);
    const steady = Math.abs(train.steadyOf(id));
    expect(steady).toBeGreaterThan(find(design, 'steam').rpm);
    expect(steady).toBeLessThan(find(design, 'steam').rpm * 1.2);
    const labels = (d: Design) =>
      PARTS.steam.fields?.(find(d, 'steam'), d)?.map((f) => `${f.type} ${f.label}`);
    expect(labels(design)).toContain('number Speed it keeps');
    expect(labels(mill)).toContain('fact Speed it keeps');
  });
});

describe('what these parts are made of', () => {
  it('comes back from a file as it was', () => {
    for (const id of ['planetarium', 'robot', 'steam-engine']) {
      const opened = fromFile(toFile(example(id)));
      expect(opened).toEqual({ design: example(id) });
    }
  });
  it('has a body for every part, with a height and an outline', () => {
    for (const id of ['planetarium', 'robot', 'steam-engine']) {
      const design = example(id);
      for (const part of design.parts) {
        if (!['planet', 'harmonic', 'cycloidal', 'lever', 'governor'].includes(part.kind)) continue;
        const bodies = bodiesOf(design, part);
        expect(bodies.length, part.name).toBeGreaterThan(0);
        for (const b of bodies) {
          expect(b.high).toBeGreaterThan(b.low);
          expect(b.outline.length).toBeGreaterThan(2);
          expect(b.outline.flat().every(Number.isFinite)).toBe(true);
        }
      }
    }
  });
});

it('says the same speed in the end as the one it runs at, with a governor on a motor that is barely strong enough', () => {
  const { design, id } = shaft(['motor', 'brake', 'governor']);
  const train = new Train(design);
  expect(texts(design)).toEqual([expect.stringContaining('is held only by Main plate')]);
  const steady = Math.abs(train.steadyOf(id));
  run(train, id, 30);
  expect(Math.abs(train.speedOf(id)) * RPM).toBeCloseTo(steady, -1);
});

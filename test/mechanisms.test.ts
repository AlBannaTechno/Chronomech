import { describe, expect, it } from 'vitest';
import { addArbor, gearSettings, gearSpot, placeGear, updatePart } from '../src/engine/compose';
import { type Design, emptyDesign, KITS, type Kind, type Part, type SourcePart } from '../src/engine/design';
import { PARTS, specOf } from '../src/engine/parts';
import { cageOf } from '../src/engine/parts/differential';
import { type Member, type PlanetaryPart, ringOfPlanetary } from '../src/engine/parts/planetary';
import { canRun, Regulator, storesOf, usualSwing } from '../src/engine/regulator';
import { reviewOf } from '../src/engine/review';
import { strengthOf } from '../src/engine/strength';
import { grounded, withFloor } from '../src/engine/support';
import { Train } from '../src/engine/train';

const RAD = Math.PI / 30;
const STEP = 1 / 240;

/** Arbors by letter, 500 mm apart, and parts by id. Parts can say `on` for their arbor and leave the rest out. */
function build(
  arbors: string,
  parts: (Partial<Part> & { id: string; kind: Part['kind']; on: string })[],
): Design {
  const design = emptyDesign('machine');
  return {
    ...design,
    arbors: [...arbors].map((id, i) => ({
      ...{ id, name: `Arbor ${id}`, x: i * 500, y: 0, diameter: 12, hold: 'pivots' as const },
    })),
    parts: parts.map(
      ({ on, ...p }, i) => ({ name: p.id, arborId: on, at: 100 * i, ...p }) as unknown as Part,
    ),
  };
}
const motor = (on: string, more: object = {}) =>
  ({ id: 'motor', kind: 'motor', on, torque: 2, rpm: 1000, ...more }) as const;
const brake = (on: string, torque: number, more: object = {}) =>
  ({ id: `load ${on}`, kind: 'brake', on, torque, ...more }) as const;
const gears = {
  id: 'set',
  kind: 'planetary',
  sun: 20,
  planet: 20,
  planets: 4,
  module: 2,
  width: 10,
} as const;

function run(train: Train, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += STEP) {
    for (const m of train.mechanisms) train.step(m, STEP);
    each?.();
  }
}
const source = (design: Design) => design.parts.find((p) => p.id === 'motor') as SourcePart;

/** Two pairs of gears between the same arbors, with the upper gears loose and a shifter between them. */
function gearbox(position: -1 | 0 | 1): Design {
  let design = emptyDesign('machine');
  const put = (teeth: number, x: number, at: number) => {
    const settings = { ...gearSettings(design, 'spur'), teeth, module: 2 };
    const made = placeGear(design, gearSpot(design, settings, { x, y: 0 }, { reach: 1, grid: 0 }));
    design = updatePart(made.design, made.id, { at });
    return made.id;
  };
  const a = put(20, 0, 0);
  const b = put(60, 80, 0);
  put(40, 0, 60);
  const d = put(40, 80, 60);
  const [low, high] = [design.arbors[0]?.id, design.arbors[1]?.id] as [string, string];
  design = updatePart(updatePart(design, b, { loose: true }), d, { loose: true });
  const on = (id: string, arborId: string, more: object) =>
    ({ ...{ id, name: id, arborId, at: 30 }, ...more }) as unknown as Part;
  expect(a).toBeDefined();
  return {
    ...design,
    parts: [
      ...design.parts,
      on('motor', low, { kind: 'motor', torque: 2, rpm: 1000, at: -80 }),
      on('shift', high, { kind: 'shifter', width: 20, radius: 18, position }),
      on('load', high, { kind: 'brake', torque: 1, at: 200 }),
    ],
  };
}

describe('a planetary set', () => {
  // Willis: sun turns s, ring r, carrier c with s·S + r·R = c·(S + R).
  const [s, r] = [20, 60];
  it.each<[Member, string, string, number]>([
    ['ring', 'a', 'c', s / (s + r)],
    ['ring', 'c', 'a', (s + r) / s],
    ['sun', 'b', 'c', r / (s + r)],
    ['carrier', 'a', 'b', -s / r],
  ])('with its %s held, from %s to %s', (held, from, to, ratio) => {
    const design = build('abc', [
      { ...gears, on: 'a', outId: 'c', ringId: 'b', held },
      motor(from),
      brake(to, 0.1),
    ]);
    const train = new Train(design);
    expect(train.ratio(to)).toBeCloseTo(ratio, 9);
    expect(train.conflicts).toEqual([]);
    expect(train.steady(source(design))).toBeGreaterThan(700);
    // Friction takes a few parts in a hundred, and only from the torque.
    expect(train.perTorque(to)).toBeCloseTo(Math.abs(ratio) / 0.97, 6);
  });

  it('adds the speeds of two motors when nothing is held', () => {
    const design = build('abc', [
      { ...gears, on: 'a', outId: 'c', ringId: 'b', held: 'none' },
      motor('a', { torque: 50 }),
      motor('b', { id: 'second', torque: 50, rpm: 400 }),
    ]);
    const train = new Train(design);
    run(train, 3);
    const rpm = (id: string) => train.readings.get(id)?.rpm as number;
    expect(rpm('c')).toBeCloseTo((s * rpm('a') + r * rpm('b')) / (s + r), 6);
    expect(rpm('a')).toBeCloseTo(1000, 0);
    expect(rpm('b')).toBeCloseTo(400, 0);
  });

  it('takes stepped planets for a larger reduction', () => {
    const design = build('ac', [{ ...gears, step: 10, on: 'a', outId: 'c' }, motor('a')]);
    const part = design.parts[0] as PlanetaryPart;
    expect(ringOfPlanetary(part)).toBe(50);
    // First stage 20 to 20, second one 10 to 50.
    expect(1 / new Train(design).ratio('c')).toBeCloseTo(1 + (20 / 20) * (50 / 10), 9);
  });
});

describe('a differential', () => {
  const axle = (left: number, right: number) =>
    build('abc', [
      {
        ...{ id: 'diff', kind: 'differential', on: 'a', leftId: 'b', rightId: 'c' },
        side: 16,
        spider: 10,
        module: 2,
      },
      motor('a'),
      brake('b', left, { type: 'fan', rpm: 500 }),
      brake('c', right, { type: 'fan', rpm: 500 }),
    ]);

  it('gives both shafts the same torque, and the easier one more speed', () => {
    const train = new Train(axle(0.2, 0.8));
    expect(train.mechanisms[0]?.freedom).toBe(2);
    expect(train.dependsOnLoad('b')).toBe(true);
    run(train, 20);
    const at = (id: string) => train.readings.get(id) as { rpm: number; torque: number };
    expect(at('b').torque).toBeCloseTo(at('c').torque, 4);
    expect(at('b').rpm).toBeCloseTo(2 * at('c').rpm, 1);
    expect(at('b').rpm + at('c').rpm).toBeCloseTo(2 * at('a').rpm, 6);
    expect(at('a').torque * 0.97).toBeCloseTo(at('b').torque + at('c').torque, 4);
  });

  it('turns both alike when the loads are alike', () => {
    const train = new Train(axle(0.5, 0.5));
    expect(train.ratio('b')).toBeCloseTo(1, 9);
    expect(train.steadyOf('b')).toBeCloseTo(train.steadyOf('c'), 6);
  });
});

describe('several sources and mechanisms', () => {
  it('adds up two motors on one arbor', () => {
    const one = build('a', [motor('a'), brake('a', 1)]);
    const two = build('a', [motor('a'), motor('a', { id: 'second' }), brake('a', 1)]);
    const speed = (d: Design) => new Train(d).steady(source(d));
    expect(speed(one)).toBeCloseTo(1000 * (1 - 1 / 2), 3);
    expect(speed(two)).toBeCloseTo(1000 * (1 - 1 / 4), 3);
  });

  it('keeps trains apart that do not touch', () => {
    const train = new Train(build('ab', [motor('a'), motor('b', { id: 'second', rpm: 300 })]));
    run(train, 3);
    expect(train.readings.get('a')?.rpm).toBeCloseTo(1000, 0);
    expect(train.readings.get('b')?.rpm).toBeCloseTo(300, 0);
  });
});

describe('what moves', () => {
  const wheel = {
    id: 'wheel',
    kind: 'flywheel',
    on: 'a',
    radius: 120,
    width: 30,
    material: 'steel',
  } as const;

  it('brings a flywheel up to speed as fast as its inertia allows', () => {
    const design = build('a', [motor('a'), wheel]);
    const train = new Train(design);
    const inertia = train.node('a').inertia;
    // Torque falls in a line from 2 N·m to none at 1000 rpm, so speed follows 1 − e^(−t/T).
    const constant = (inertia * 1000 * RAD) / 2;
    run(train, constant);
    expect(train.readings.get('a')?.rpm).toBeCloseTo(1000 * (1 - Math.exp(-1)), -1);
    run(train, constant * 9);
    expect(train.readings.get('a')?.rpm).toBeCloseTo(1000, 0);
  });

  it('neither makes nor loses energy', () => {
    const design = build('abc', [
      { ...gears, on: 'a', outId: 'c' },
      motor('a'),
      { ...wheel, on: 'c', id: 'wheel' },
      brake('c', 1),
    ]);
    const train = new Train(design);
    const m = train.mechanisms[0];
    if (!m) throw new Error('nothing drives');
    let [into, out, lost] = [0, 0, 0];
    for (let t = 0; t < 2; t += STEP / 8) {
      const flow = m.dynamics.step(STEP / 8, m.efforts, () => null);
      m.efforts.forEach((e, i) => {
        const work =
          (flow.efforts[i]?.[0] ?? 0) * (flow.speeds.get(e.terms[0]?.body ?? '') ?? 0) * (STEP / 8);
        if (e.part?.kind === 'motor') into += work;
        else out -= work;
      });
      lost += flow.lost * (STEP / 8);
    }
    const stored = m.nodes.reduce((sum, n) => sum + 0.5 * n.inertia * m.dynamics.speed(n.id) ** 2, 0);
    expect(stored).toBeGreaterThan(1);
    expect(Math.abs(into - out - lost - stored) / into).toBeLessThan(0.01);
  });

  it('lets a freewheel run ahead and catches up again', () => {
    const hub = { id: 'hub', kind: 'freewheel', on: 'a', outId: 'b', way: 1, width: 18, radius: 24 } as const;
    const design = build('ab', [motor('a'), hub, { ...wheel, on: 'b' }]);
    const train = new Train(design);
    run(train, 30);
    expect(train.speedOf('b')).toBeCloseTo(train.speedOf('a'), 1);
    const slower = new Train(updatePart(design, 'motor', { rpm: 200 }));
    slower.adopt(train);
    run(slower, 1);
    expect(slower.speedOf('a') / RAD).toBeCloseTo(200, 0);
    expect(slower.speedOf('b') / RAD).toBeGreaterThan(990);
  });

  it('slips past the limit of a clutch', () => {
    const plate = {
      id: 'clutch',
      kind: 'clutch',
      on: 'a',
      outId: 'b',
      engaged: true,
      width: 22,
      radius: 26,
    } as const;
    const design = build('ab', [motor('a'), { ...plate, limit: 0.5 }, brake('b', 1)]);
    const train = new Train(design);
    run(train, 5);
    expect(train.speedOf('b')).toBeCloseTo(0, 0);
    // Only the limit holds the motor back: a quarter of its torque.
    expect(train.speedOf('a') / RAD).toBeCloseTo(750, 0);
    expect(reviewOf(design, train).some((i) => i.text.includes('slips'))).toBe(true);
    const strong = new Train(updatePart(design, 'clutch', { limit: 1.5 }));
    run(strong, 5);
    expect(strong.speedOf('b') / RAD).toBeCloseTo(500, 0);
  });

  it('keeps the momentum when a clutch is closed', () => {
    const plate = {
      id: 'clutch',
      kind: 'clutch',
      on: 'a',
      outId: 'b',
      engaged: false,
      width: 22,
      radius: 26,
    } as const;
    const design = build('ab', [
      motor('a'),
      { ...wheel, id: 'one' },
      { ...wheel, id: 'two', on: 'b' },
      plate,
    ]);
    const open = new Train(design);
    run(open, 60);
    const before = open.speedOf('a');
    expect(open.speedOf('b')).toBe(0);
    const closed = new Train(updatePart(design, 'clutch', { engaged: true }));
    closed.adopt(open);
    const [ia, ib] = [closed.node('a').inertia, closed.node('b').inertia];
    expect(closed.speedOf('b')).toBeCloseTo((before * ia) / (ia + ib), 6);
  });

  it('lets a hoist pull its drum back once the motor is too weak', () => {
    const lift = (mass: number) =>
      build('a', [motor('a'), brake('a', 1, { type: 'hoist', mass, drum: 20, lift: 5000 })]);
    const up = new Train(lift(5));
    run(up, 1);
    expect(up.turned('a')).toBeGreaterThan(5);
    const down = new Train(lift(50));
    down.adopt(up);
    run(down, 0.01);
    expect(down.speedOf('a')).toBeLessThan(0);
    run(down, 20);
    // It ends on the ground.
    expect(Math.abs(down.turned('a'))).toBeLessThan(2);
    expect(down.speedOf('a')).toBeCloseTo(0, 0);
  });

  it('turns a crank at a steady pace until it gets too heavy', () => {
    const crank = { id: 'motor', kind: 'crank', on: 'a', rpm: 40, torque: 8, length: 70 } as const;
    const speed = (load: number) => {
      const d = build('a', [crank, brake('a', load)]);
      return new Train(d).steady(source(d));
    };
    expect(speed(5)).toBeGreaterThan(37);
    expect(speed(9)).toBe(0);
  });
});

describe('a gearbox with a shifter', () => {
  it.each([
    [-1, 3],
    [1, 1],
  ] as const)('in position %i goes %i to one', (position, reduction) => {
    const design = gearbox(position);
    const train = new Train(design);
    const out = design.parts.find((p) => p.id === 'load')?.arborId as string;
    expect(Math.abs(1 / train.ratio(out))).toBeCloseTo(reduction, 9);
    expect(train.conflicts).toEqual([]);
    run(train, 3);
    expect(Math.abs(train.readings.get(out)?.rpm as number)).toBeCloseTo(train.steadyOf(out), 0);
  });

  it('turns nothing in neutral, and that is no fault', () => {
    const design = gearbox(0);
    const train = new Train(design);
    const out = design.parts.find((p) => p.id === 'load')?.arborId as string;
    expect(train.ratio(out)).toBe(0);
    run(train, 2);
    expect(train.speedOf(out)).toBe(0);
    expect(
      reviewOf(design, train)
        .map((i) => i.text)
        .filter((t) => t.startsWith('Nothing drives')),
    ).toEqual([]);
  });

  it('is shifted by a click while it runs', () => {
    const design = gearbox(0);
    const shift = design.parts.find((p) => p.id === 'shift') as Part;
    const next = specOf(shift).press?.(shift, design) as Design;
    expect(next.parts.find((p) => p.id === 'shift')).toMatchObject({ position: 1 });
  });
});

describe('two barrels on one train', () => {
  it('pull twice as hard at the escape wheel', () => {
    const spring = {
      kind: 'spring',
      on: 'a',
      radius: 20,
      height: 5,
      torque: 1e-5,
      fade: 0.6,
      turns: 6,
    } as const;
    const escapement = {
      ...{
        id: 'e',
        kind: 'escapement' as const,
        on: 'a',
        type: 'lever' as const,
        teeth: 15,
        radius: 5,
        hz: 2.5,
        direction: 0,
      },
      ...{ balanceDirection: 0, balanceRadius: 10, balanceAt: 0, pendulum: 100, bob: 10 },
    } as const;
    const one = build('a', [{ ...spring, id: 's1' }, escapement]);
    const two = build('a', [{ ...spring, id: 's1' }, { ...spring, id: 's2' }, escapement]);
    const swing = (d: Design) => {
      const train = new Train(d);
      const e = d.parts.find((p) => p.kind === 'escapement');
      if (e?.kind !== 'escapement') throw new Error('no escapement');
      expect(storesOf(train, e.arborId)).toHaveLength(d === one ? 1 : 2);
      expect(new Regulator(train, e, storesOf(train, e.arborId)).read().reserve).toBe(1);
      expect(canRun(e, 10)).toBe(true);
      return usualSwing(train, e);
    };
    // The energy of a swing grows with its square.
    expect(swing(two) / swing(one)).toBeCloseTo(Math.SQRT2, 6);
  });
});

describe('strength', () => {
  it('finds bending, pressure and the forces on the bearings', () => {
    const design = gearbox(-1);
    const {
      gears: strains,
      arbors,
      efficiency,
      losses,
    } = strengthOf(design, new Train(design), () => [
      { at: -20, name: 'Lower plate' },
      { at: 80, name: 'Upper plate' },
    ]);
    const [pinion, , idle] = design.parts as [Part, Part, Part];
    const s = strains.get(pinion.id);
    // The load of 1 N·m through 3:1 and two parts in a hundred of loss, at a radius of 20 mm.
    expect(s?.torque).toBeCloseTo(1 / 3 / 0.98, 3);
    expect(s?.forces.along).toBeCloseTo((1000 / 3 / 0.98 / 20) as number, 2);
    expect(s?.forces.apart).toBeCloseTo((s?.forces.along as number) * Math.tan(20 * (Math.PI / 180)), 6);
    // Nothing is taken from the idle one, so nothing in it can give way.
    expect(strains.get(idle.id)).toBeUndefined();
    const [low, high] = arbors.get(pinion.arborId)?.bearings ?? [];
    const force = Math.hypot(s?.forces.along as number, s?.forces.apart as number);
    // It sits a fifth of the way up.
    expect(low?.force).toBeCloseTo(force * 0.8, 4);
    expect(high?.force).toBeCloseTo(force * 0.2, 4);
    // A force between two bearings bends the rod by F·a²·b²/(3·E·I·L) where it acts.
    const stiff = (206_000 * Math.PI * (design.arbors[0]?.diameter as number) ** 4) / 64;
    const there = (force * 20 ** 2 * 80 ** 2) / (3 * stiff * 100);
    expect(arbors.get(pinion.arborId)?.bend).toBeGreaterThanOrEqual(there * 0.999);
    expect(arbors.get(pinion.arborId)?.bend).toBeLessThan(there * 1.6);
    expect([...efficiency.values()][0]).toBeCloseTo(0.98, 3);
    expect([...losses.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});

describe('every kind of part', () => {
  const kinds = Object.entries(PARTS).flatMap(([kind, spec]) =>
    spec.add ? (spec.tool?.kinds ?? (Object.keys(KITS) as Kind[])).map((on) => [kind, on] as const) : [],
  );
  it.each(kinds)('puts a %s on an arbor of a new %s, with lines for its panel', (kind, on) => {
    // Beside the middle, which belongs to the hands.
    const at = { x: KITS[on].plate.radius * 0.4, y: 0 };
    const { design, id } = addArbor(withFloor(emptyDesign(on), at), at);
    const made = PARTS[kind as Part['kind']].add?.(design, id);
    const part = made?.design.parts.find((p) => p.id === made.id) as Part;
    expect(part.kind).toBe(kind);
    expect(specOf(part).fields?.(part, made?.design as Design).length).toBeGreaterThan(0);
    expect(new Train(made?.design as Design).conflicts).toEqual([]);
    const held = grounded(design, made?.design as Design);
    const said = reviewOf(held, new Train(held));
    expect(said.filter((i) => i.level === 'error')).toEqual([]);
  });
});

it('gives a differential a cage that holds its gears', () => {
  const { half, radius } = cageOf({ side: 16, spider: 10, module: 2 });
  expect(half).toBeGreaterThan(10);
  expect(radius).toBeGreaterThan(16);
});

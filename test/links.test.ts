import { describe, expect, it } from 'vitest';
import { addArbor, addPart, moveBy, updateArbor, updatePart } from '../src/engine/compose';
import { type Design, emptyDesign, type Part } from '../src/engine/design';
import { PARTS } from '../src/engine/parts';
import { type BeltPart, beltWrap, slipTorque } from '../src/engine/parts/belt';
import { type CamPart, camOutline, liftAt, rollerOf, SHAPES } from '../src/engine/parts/cam';
import { type ChainPart, chainRun } from '../src/engine/parts/chain';
import { type GenevaPart, shapeOf, wheelAt } from '../src/engine/parts/geneva';
import { type RackPart, slideAt } from '../src/engine/parts/rack';
import { blockAt, type SliderPart } from '../src/engine/parts/slider';
import { averageOf, type Stroke } from '../src/engine/parts/stroke';
import { reviewOf } from '../src/engine/review';
import { Train } from '../src/engine/train';

const TAU = Math.PI * 2;
const RPM = Math.PI / 30;
const STEP = 1 / 240;

/** Arbors at these distances to the right, with a motor on the first one, straight from the library. */
function start(...places: number[]) {
  let design = emptyDesign('machine');
  const ids = places.map((x) => {
    const made = addArbor(design, { x, y: 0 });
    design = made.design;
    return made.id;
  });
  return { design, ids: ids as [string, string, string] };
}
const put = (design: Design, arborId: string, part: object) =>
  addPart(design, 'x', arborId, { at: 400, ...part } as never);
const motor = { kind: 'motor', torque: 2, rpm: 300 };
const last = <P>(design: Design, kind: Part['kind']) => design.parts.findLast((p) => p.kind === kind) as P;
const run = (train: Train, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds - 1e-9; t += STEP) {
    for (const m of train.mechanisms) train.step(m, STEP);
    each?.();
  }
};
/** Compares a rate with the difference of two close values. */
const fits = (law: (a: number) => Stroke) => {
  for (let a = 0.05; a < TAU; a += 0.37) {
    const h = 1e-5;
    const [before, now, after] = [law(a - h), law(a), law(a + h)];
    expect(now.dx).toBeCloseTo((after.x - before.x) / (2 * h), 3);
    expect(now.ddx).toBeCloseTo((after.dx - before.dx) / (2 * h), 2);
  }
};

describe('a belt', () => {
  const made = () => {
    const { design, ids } = start(0, 200);
    const next = PARTS.belt.join?.(design, ids[0], ids[1]).design as Design;
    return { design: put(next, ids[0], motor).design, ids };
  };

  it('has the length and ratio of the textbook', () => {
    const { design, ids } = made();
    const p = { ...last<BeltPart>(design, 'belt'), radius: 25, outRadius: 50 };
    const [r, R, c] = [25, 50, 200];
    const lean = Math.asin((R - r) / c);
    const open = 2 * c * Math.cos(lean) + Math.PI * (R + r) + 2 * lean * (R - r);
    expect(beltWrap(p, design)?.length).toBeCloseTo(open, 6);
    const over = Math.asin((R + r) / c);
    const crossed = 2 * c * Math.cos(over) + (Math.PI + 2 * over) * (R + r);
    expect(beltWrap({ ...p, crossed: true }, design)?.length).toBeCloseTo(crossed, 6);
    const train = new Train(updatePart(design, p.id, { radius: 25, outRadius: 50 }));
    expect(train.ratio(ids[1])).toBeCloseTo(0.5, 9);
    const back = new Train(updatePart(design, p.id, { radius: 25, outRadius: 50, crossed: true }));
    expect(back.ratio(ids[1])).toBeCloseTo(-0.5, 9);
  });

  it('runs along a line without a gap', () => {
    const { design } = made();
    for (const crossed of [false, true]) {
      const wrap = beltWrap({ ...last<BeltPart>(design, 'belt'), crossed }, design);
      if (!wrap) throw new Error('No belt');
      const n = 2000;
      for (let i = 0; i < n; i++) {
        const [a, b] = [wrap.at((i / n) * wrap.length), wrap.at(((i + 1) / n) * wrap.length)];
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan((wrap.length / n) * 1.001);
      }
    }
  });

  it('slips past what its tension holds', () => {
    const { design, ids } = made();
    const { id } = last<BeltPart>(design, 'belt');
    const loaded = put(design, ids[1], { kind: 'brake', torque: 3 }).design;
    const tight = updatePart(loaded, id, { tension: 150 });
    const loose = updatePart(loaded, id, { tension: 30 });
    const [a, b] = [new Train(tight), new Train(loose)];
    expect(slipTorque(last(tight, 'belt'), tight)).toBeGreaterThan(1.5);
    expect(a.steadyOf(ids[1])).toBeGreaterThan(20);
    expect(b.steadyOf(ids[1])).toBeLessThan(1);
    expect(reviewOf(loose, b).some((i) => i.text.includes('slips'))).toBe(true);
    expect(reviewOf(tight, a).some((i) => i.text.includes('slips'))).toBe(false);
    run(b, 1);
    expect(Math.abs(b.speedOf(ids[1]))).toBeLessThan(0.1);
    expect(Math.abs(b.speedOf(ids[0]))).toBeGreaterThan(5);
  });

  it('changes speed when it is moved to another step', () => {
    const { design, ids } = made();
    const { id } = last<BeltPart>(design, 'belt');
    let now = updatePart(design, id, { radius: 20, outRadius: 60, steps: 3, step: 0 });
    const ratios = [0, 1, 2].map(() => {
      const ratio = new Train(now).ratio(ids[1]);
      now = PARTS.belt.press?.(last(now, 'belt'), now) as Design;
      return ratio;
    });
    [1 / 3, 1, 3].forEach((r, i) => {
      expect(ratios[i]).toBeCloseTo(r, 9);
    });
    expect(last<BeltPart>(now, 'belt').step).toBe(0);
  });
});

describe('a chain', () => {
  it('keeps the count of its teeth, with a roller in every seat', () => {
    const { design, ids } = start(0, 260);
    const joined = PARTS.chain.join?.(design, ids[0], ids[1]).design as Design;
    const now = put(
      updatePart(joined, last<ChainPart>(joined, 'chain').id, { teeth: 44, outTeeth: 16 }),
      ids[0],
      motor,
    );
    const p = last<ChainPart>(now.design, 'chain');
    const train = new Train(now.design);
    expect(train.ratio(ids[1])).toBeCloseTo(44 / 16, 9);
    const chain = chainRun(p, now.design);
    if (!chain) throw new Error('No chain');
    run(train, 0.7);
    // Rollers around the second sprocket, counted on from the first one.
    const travel = chain.travel(train.angleOf(ids[0]));
    const start2 = chain.wrap.length - chain.wrap.run - (chain.wrap.arcs[1] * p.pitch * 16) / TAU;
    const s = travel + p.pitch * Math.ceil((start2 - travel) / p.pitch);
    const spot = chain.wrap.at(s);
    const angle = Math.atan2(spot.y, spot.x - 260) - train.angleOf(ids[1]);
    const seats = (angle * 16) / TAU;
    expect(Math.abs(seats - Math.round(seats))).toBeLessThan(1e-6);
    expect(chain.links % 2).toBe(0);
  });
});

describe('a belt between arbors that lie flat', () => {
  it('finds its place on both, also when they point opposite ways', () => {
    for (const angle of [0, 180]) {
      let design = emptyDesign('machine');
      const lying = (x: number, y: number, a: number) => {
        const made = addArbor(design, { x, y }, { lying: { angle: a, z: 100 } });
        design = made.design;
        return made.id;
      };
      const [a, b] = [lying(0, 0, 0), lying(35, 200, angle)];
      const joined = PARTS.belt.join?.(design, a, b).design as Design;
      const p = last<BeltPart>(joined, 'belt');
      const { low, high } = (PARTS.belt.span as NonNullable<typeof PARTS.belt.span>)(p, b) as {
        low: number;
        high: number;
      };
      const middle = (low + high) / 2;
      expect(35 + middle * (angle === 0 ? 1 : -1)).toBeCloseTo(p.at, 6);
      const train = new Train(put(joined, a, motor).design);
      expect(Math.sign(train.ratio(b))).toBe(angle === 0 ? 1 : -1);
      const moved = updateArbor(joined, b, { x: 60 });
      expect(last<BeltPart>(moved, 'belt').shift).not.toBe(p.shift);
    }
  });
});

describe('a rack', () => {
  it('slides by the pitch circle and stops at its ends', () => {
    const { design, ids } = start(0);
    const made = PARTS.rack.add?.(put(design, ids[0], { ...motor, rpm: 60 }).design, ids[0]).design as Design;
    const p = last<RackPart>(made, 'rack');
    const train = new Train(made);
    run(train, 0.5);
    const s = slideAt(p, train.turned(ids[0]));
    expect(Math.abs(s)).toBeCloseTo((Math.abs(train.turned(ids[0])) * p.teeth * p.module) / 2, 9);
    run(train, 5);
    const r = (p.teeth * p.module) / 2;
    expect(Math.abs(train.turned(ids[0]) * r)).toBeLessThan(p.travel / 2 + 2);
    expect(Math.abs(slideAt(p, train.turned(ids[0])))).toBeCloseTo(p.travel / 2, 6);
    expect(Math.abs(train.speedOf(ids[0]))).toBeLessThan(0.05);
  });
  it('asks for the force times the radius', () => {
    const { design, ids } = start(0);
    const made = PARTS.rack.add?.(put(design, ids[0], motor).design, ids[0]).design as Design;
    const p = last<RackPart>(made, 'rack');
    const flow = [...new Train(made).settle().values()][0];
    expect(flow?.through.get(ids[0])).toBeCloseTo((p.force * p.teeth * p.module) / 2000, 6);
  });
});

describe('a crank and slider', () => {
  const p = { ...PARTS.slider, radius: 30, rod: 100, angle: 40 };
  it('has the right rates', () => fits((a) => blockAt(p, a)));
  it('goes back and forth by twice the crank', () => {
    const places = Array.from({ length: 720 }, (_, i) => blockAt(p, (i / 720) * TAU).x);
    expect(Math.max(...places) - Math.min(...places)).toBeCloseTo(60, 6);
  });

  it('neither makes nor loses energy while the block speeds up and slows down', () => {
    const { design, ids } = start(0);
    const made = PARTS.slider.add?.(design, ids[0]).design as Design;
    const own = last<SliderPart>(made, 'slider');
    const free = put(updatePart(made, own.id, { force: 0, mass: 3 }), ids[0], {
      ...motor,
      torque: 1e-9,
    }).design;
    const train = new Train(free);
    const [m] = train.mechanisms;
    if (!m) throw new Error('Nothing turns');
    m.dynamics.join(new Map([[ids[0], 20]]));
    const p3 = last<SliderPart>(free, 'slider');
    const inertia = m.dynamics.inertia[0] as number;
    const energy = () => {
      const { dx } = blockAt(p3, train.angleOf(ids[0]));
      return 0.5 * (inertia + (3 * dx * dx) / 1e6) * train.speedOf(ids[0]) ** 2;
    };
    run(train, STEP);
    const first = energy();
    const speeds: number[] = [];
    run(train, 5, () => speeds.push(train.speedOf(ids[0])));
    // The speed changes a lot over a turn, and what is stored hardly after twenty turns.
    expect(Math.max(...speeds) / Math.min(...speeds)).toBeGreaterThan(1.3);
    expect(energy() / first).toBeGreaterThan(0.97);
    expect(energy() / first).toBeLessThan(1.01);
  });

  it('takes from the motor what the load gets, and the average is force times stroke', () => {
    const { design, ids } = start(0);
    const made = PARTS.slider.add?.(design, ids[0]).design as Design;
    const own = last<SliderPart>(made, 'slider');
    const heavy = put(put(made, ids[0], motor).design, ids[0], {
      kind: 'flywheel',
      radius: 100,
      width: 20,
      material: 'steel',
    });
    const { design: all } = heavy;
    const mean = averageOf({
      law: (a) => blockAt(own, a),
      out: own.force * 1.04,
      back: own.force * 0.04,
    });
    expect(mean).toBeCloseTo((own.force * 1.08 * own.radius * 2) / 1000 / TAU, 4);
    const train = new Train(all);
    run(train, 6);
    const start0 = [train.turned(ids[0]), train.speedOf(ids[0])] as const;
    let work = 0;
    const slope = 2 / (300 * RPM);
    const seconds = 4;
    run(train, seconds, () => {
      const v = Math.abs(train.speedOf(ids[0]));
      work += (2 - slope * v) * v * STEP;
    });
    const turns = Math.abs(train.turned(ids[0]) - start0[0]) / TAU;
    expect(work / (turns * TAU)).toBeGreaterThan(mean * 0.97);
    expect(work / (turns * TAU)).toBeLessThan(mean * 1.03);
    expect(train.steadyOf(ids[0]) * RPM * seconds).toBeGreaterThan(turns * TAU * 0.98);
    expect(train.steadyOf(ids[0]) * RPM * seconds).toBeLessThan(turns * TAU * 1.02);
  });
});

describe('a cam', () => {
  const p: CamPart = {
    ...{ id: 'c', name: 'c', kind: 'cam', arborId: 'a', at: 0, base: 40, lift: 20, angle: 30, width: 10 },
    ...{ force: 30, mass: 0.2, shape: 'rest' },
  };
  it('has the right rates in every shape', () => {
    for (const shape of Object.keys(SHAPES) as CamPart['shape'][]) fits((a) => liftAt({ ...p, shape }, a));
  });
  it('touches the roller at every angle', () => {
    const edge = camOutline(p, 1440);
    const r = rollerOf(p);
    for (let turn = 0; turn < TAU; turn += 0.21) {
      const height = p.base + r + liftAt(p, turn).x;
      const side = (p.angle * Math.PI) / 180 - turn;
      const [x, y] = [height * Math.cos(side), height * Math.sin(side)];
      const nearest = Math.min(...edge.map(([ex, ey]) => Math.hypot(ex - x, ey - y)));
      expect(nearest).toBeGreaterThan(r - 0.02);
      expect(nearest).toBeLessThan(r + 0.02);
    }
  });
});

describe('a Geneva drive', () => {
  const build = (slots: number) => {
    const { design, ids } = start(0, 100);
    const made = PARTS.geneva.join?.(design, ids[0], ids[1]).design as Design;
    const p = last<GenevaPart>(made, 'geneva');
    const now = put(updatePart(made, p.id, { slots }), ids[0], { ...motor, rpm: 60 }).design;
    return { design: put(now, ids[1], { kind: 'brake', torque: 0.2 }).design, ids };
  };

  it('moves one slot in each turn and rests in between', () => {
    for (const slots of [3, 4, 6]) {
      const { design, ids } = build(slots);
      const p = last<GenevaPart>(design, 'geneva');
      expect(shapeOf(p).arm).toBeCloseTo(100 * Math.sin(Math.PI / slots), 6);
      const train = new Train(design);
      expect(Math.abs(train.ratio(ids[1]))).toBeCloseTo(1 / slots, 9);
      run(train, 2);
      const [a, b] = [train.turned(ids[0]), train.turned(ids[1])];
      let [still, all, worst] = [0, 0, 0];
      while (Math.abs(train.turned(ids[0]) - a) < TAU * slots) {
        run(train, STEP);
        all++;
        if (Math.abs(train.speedOf(ids[1])) < 1e-3) still++;
        const aim = wheelAt(p, 0, train.angleOf(ids[0])).angle - train.angleOf(ids[1]);
        const step = TAU / slots;
        worst = Math.max(worst, Math.abs(aim - step * Math.round(aim / step)));
      }
      expect(Math.abs(Math.abs(train.turned(ids[1]) - b) - TAU)).toBeLessThan(0.15);
      expect(Math.sign(train.turned(ids[1]) - b)).toBe(-Math.sign(train.turned(ids[0]) - a));
      expect(still / all).toBeGreaterThan(0.5 + 1 / slots - 0.08);
      expect(still / all).toBeLessThan(0.5 + 1 / slots + 0.05);
      expect(worst).toBeLessThan(0.02);
    }
  });
  it('gives the wheel the rate that its angle has', () => {
    const p = { slots: 5, distance: 100, width: 8 } as GenevaPart;
    for (let a = -3; a < 3; a += 0.13) {
      const [before, after] = [wheelAt(p, 0.4, a - 1e-5), wheelAt(p, 0.4, a + 1e-5)];
      expect(wheelAt(p, 0.4, a).rate).toBeCloseTo((after.angle - before.angle) / 2e-5, 3);
    }
  });
  it('follows the distance of its arbors', () => {
    const { design, ids } = build(4);
    const wide = moveBy(design, { arbors: new Set([ids[1]]), plates: new Set() }, 40, 0);
    expect(last<GenevaPart>(wide, 'geneva').distance).toBeCloseTo(140, 6);
    expect(new Train(wide).ratio(ids[1])).toBe(new Train(design).ratio(ids[1]));
  });
});

import { describe, expect, it } from 'vitest';
import { updateArbor, updatePart } from '../src/engine/compose';
import type { Design, Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { fromFile, toFile } from '../src/engine/files/file';
import { partsList } from '../src/engine/files/parts';
import { reviewOf } from '../src/engine/review';
import { DAYS, hoursPerDay, strengthFor, WANTED_YEARS } from '../src/engine/strength';
import { ballLoad, rateSeat } from '../src/engine/strong/bearing';
import { remediesFor } from '../src/engine/strong/improve';
import { happens, lasting } from '../src/engine/strong/life';
import { cyclesAt, STRONG, stressFor } from '../src/engine/strong/metals';
import { bentRod, enduring, rodLife } from '../src/engine/strong/shaft';
import {
  footFactor,
  knocks,
  overlapOf,
  perHour,
  pressure,
  rateMesh,
  type Toothed,
  uneven,
} from '../src/engine/strong/teeth';
import { rateWorm } from '../src/engine/strong/worm';
import { Train } from '../src/engine/train';

const DEG = Math.PI / 180;
/** Near enough, as a share of the value from the book. */
const near = (found: number, book: number, share: number) =>
  expect(Math.abs(found / book - 1), `${found} for ${book}`).toBeLessThan(share);
const strong = (design: Design) => strengthFor(design, new Train(design));
const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;
const spur = (teeth: number, more: Partial<Toothed> = {}): Toothed => ({
  ...{ teeth, module: 2, pressureAngle: 20 * DEG, width: 20, material: 'carbon' },
  ...more,
});

describe('worked examples from textbooks', () => {
  it('Shigley 14-4: a steel pinion of 17 teeth drives a gear of 52 at 1,800 rpm with 4 hp', () => {
    const psi = 0.00689476;
    const inch = { module: 2.54, width: 38.1 };
    const [pinion, gear] = [spur(17, inch), spur(52, inch)];
    const speed = (801.1 * 0.3048) / 60;
    near(knocks(6, speed), 1.377, 0.005);
    near(uneven(38.1, 43.18, 6), 1.22, 0.005);
    const load = (164.8 * 4.44822 * 1.377 * 1.22) / 38.1;
    // The book multiplies by the root of a size factor of 1.043, which is left out here.
    near(pressure(pinion, gear, load) / psi, 70_360 / Math.sqrt(1.043), 0.01);
    // AGMA takes the notch from its own charts (J of 0.30 and 0.40), ISO from a formula. They stay close.
    const { across } = overlapOf(pinion, gear);
    near(footFactor(pinion, across), 1 / 0.3, 0.15);
    near(footFactor(gear, across), 1 / 0.4, 0.15);
  });

  it('Shigley 7-1: a shaft of 1.1 inches at a shoulder', () => {
    const [ksi, pounds] = [6.89476, 112.985];
    const metal = { tensile: 105 * ksi, yields: 82 * ksi };
    near(enduring(metal.tensile, 27.94), 29.3 * ksi, 0.01);
    const { fatigue, yielding, turns } = rodLife(
      { moment: 1260 * pounds, torque: 1100 * pounds },
      27.94,
      metal,
      { notch: { bends: 1.58, twists: 1.37 } },
    );
    near(fatigue, 1.63, 0.01);
    near(yielding, 4.5, 0.01);
    expect(turns).toBe(Number.POSITIVE_INFINITY);
  });

  it('the usual table of form and notch factors, for a load at the tip', () => {
    for (const [teeth, form, notch] of [
      [17, 2.97, 1.52],
      [20, 2.8, 1.55],
      [25, 2.62, 1.59],
      [50, 2.32, 1.7],
      [100, 2.18, 1.79],
    ] as const)
      near(footFactor(spur(teeth), 1), form * notch, 0.015);
  });

  it('a rod on two bearings with one force: F·a·b/L and F·a²·b²/(3·E·I·L)', () => {
    const bent = bentRod([{ at: 30, x: 500, y: 0 }], [], [0, 100], 12, STRONG.steel);
    expect(bent?.near).toBeCloseTo(350, 6);
    expect(bent?.far).toBeCloseTo(150, 6);
    expect(bent?.moment).toBeCloseTo(500 * 30 * 70 * 0.01, 3);
    const stiff = (206_000 * Math.PI * 12 ** 4) / 64;
    expect(bent?.bend).toBeGreaterThanOrEqual(((500 * 30 ** 2 * 70 ** 2) / (3 * stiff * 100)) * 0.999);
  });
});

describe('fatigue', () => {
  it('finds the same stress for a life as the life for a stress', () => {
    for (const { bending } of Object.values(STRONG))
      for (const n of [1e5, 1e6, 1e8, 1e9]) {
        const stress = stressFor(bending, n);
        if (stress < bending.limit * bending.most * 0.999) near(cyclesAt(bending, stress), n, 1e-6);
      }
    expect(cyclesAt(STRONG.steel.bending, 5000)).toBe(0);
  });

  it('gives a gear between two others seven tenths of the strength', () => {
    const load = { force: 2000, speed: 1, shocks: 1, dry: false };
    const [one] = rateMesh([spur(20), spur(40)], load, [duty(false), duty(false)], 1e4);
    const [two] = rateMesh([spur(20), spur(40)], load, [duty(true), duty(false)], 1e4);
    near(two.spare.bending / one.spare.bending, 0.7, 1e-6);
    expect(two.hours.bending).toBeLessThan(one.hours.bending);
  });

  it('lets wood wear and break, but not crumble', () => {
    const load = { force: 500, speed: 1, shocks: 1, dry: false };
    const oak = spur(60, { material: 'oak', module: 16, width: 120 });
    const [life] = rateMesh(
      [oak, { ...oak, teeth: 20, material: 'iron' }],
      load,
      [duty(false), duty(false)],
      1e4,
    );
    expect(life.contact).toBeNull();
    expect(life.hours.contact).toBe(Number.POSITIVE_INFINITY);
    expect(Number.isFinite(life.hours.wear)).toBe(true);
  });

  it('counts the loads on a tooth from its speed and its mates', () => {
    expect(perHour(2 * Math.PI, 2)).toBeCloseTo(7200, 6);
  });
});
const duty = (both: boolean) => ({ each: perHour((1500 * Math.PI) / 30), both });

describe('bearings and worms', () => {
  it('rates balls by ISO 281, L = (C/P)³ million turns', () => {
    const turns = (1000 * Math.PI) / 30;
    const { hours } = rateSeat(
      'balls',
      { force: 860, along: 0, turns },
      { diameter: 20, deep: 14, wanted: 1e4 },
    );
    near(hours, ((ballLoad(20) / 860) ** 3 * 1e6) / 60_000, 1e-9);
  });

  it('crushes a plain bearing past the pressure of its bronze, and wears it before', () => {
    const size = { diameter: 10, deep: 10, wanted: 1e4 };
    expect(rateSeat('bush', { force: 3000, along: 0, turns: 1 }, size).hours).toBe(0);
    const [slow, hard] = [500, 1000].map(
      (force) => rateSeat('bush', { force, along: 0, turns: 1 }, size).hours,
    ) as [number, number];
    near(slow / hard, 2, 1e-9);
  });

  it('warms a worm by what it loses', () => {
    const set = { starts: 1, teeth: 40, module: 4, thick: 10, width: 28 };
    const metals = { worm: 'case', wheel: 'bronze' } as const;
    const load = { torque: 200, turns: 157 };
    const [cool, hot] = [100, 1000].map((lost) => rateWorm({ ...set, ...metals }, { ...load, lost }));
    expect(cool?.warm).toBeGreaterThan(20);
    near(((hot?.warm ?? 0) - 20) / ((cool?.warm ?? 0) - 20), 10, 1e-6);
  });
});

/** The gearbox of the gallery with a motor and a load this many times as strong. */
function forced(times: number): Design {
  const design = example('gearbox');
  const parts = design.parts.map(
    (p): Part => (p.kind === 'motor' || p.kind === 'brake' ? { ...p, torque: p.torque * times } : p),
  );
  return { ...design, parts };
}

describe('what gives way first', () => {
  it('is quiet about every machine in the gallery', () => {
    for (const { id, design } of EXAMPLES) {
      const [first] = strong(design).weak;
      // A planetarium moves nothing but itself.
      if (id !== 'planetarium') expect(first, id).toBeDefined();
      if (first) expect(first.hours / DAYS / hoursPerDay(design), id).toBeGreaterThan(WANTED_YEARS);
      expect(reviewOf(design, new Train(design)), id).toEqual([]);
    }
  });

  it('puts what lasts least first, and says so in the check', () => {
    const design = forced(30);
    const { weak } = strong(design);
    const hours = weak.map((w) => Math.min(w.hours, 100 * DAYS * 8));
    expect(hours).toEqual([...hours].sort((a, b) => a - b));
    const [first] = weak;
    expect(first?.hours).toBe(0);
    const issues = reviewOf(design, new Train(design));
    expect(issues.some((i) => i.level === 'error' && i.text.startsWith(first?.name ?? '?'))).toBe(true);
  });

  it('counts years by the hours of a day', () => {
    const design = forced(10);
    const [first] = strong(design).weak;
    const [half] = strong({ ...design, hoursPerDay: 4 }).weak;
    expect(half?.hours).toBeCloseTo(first?.hours as number, 3);
    expect(lasting(8 * DAYS * 4, 8)).toBe('4 years');
    expect(lasting(8 * DAYS * 4, 4)).toBe('8 years');
    expect(happens({ mode: 'wears', hours: 8 * DAYS * 4 }, 8)).toBe(
      'its teeth are worn thin after about 4 years',
    );
  });

  it('bends an arbor by the pull of its chain', () => {
    const { arbors } = strong(example('bicycle'));
    const crank = example('bicycle').arbors.find((a) => a.name === 'Crank axle');
    // Nothing but the chain is on this axle, and it pulls from the side.
    expect(arbors.get(crank?.id ?? '')?.bearings.some((b) => b.force > 10)).toBe(true);
  });
});

describe('remedies', () => {
  it('have been worked out, and make the part last at least half as long again', () => {
    const design = forced(30);
    const train = new Train(design);
    let found = 0;
    for (const weak of strong(design)
      .weak.filter((w) => w.hours < 10 * DAYS * 8)
      .slice(0, 4))
      for (const { label, design: next, hours } of remediesFor(design, train, weak)) {
        found++;
        const now = strong(next).weak.find((w) => w.id === weak.id);
        expect(now?.hours, label).toBe(hours);
        expect(hours, label).toBeGreaterThan(weak.hours * 1.5);
        expect(label).toMatch(/: .*(year|month|week|day|hour)s?$/);
        const own = new Train(next);
        expect(own.conflicts).toEqual([]);
        expect(own.contacts.filter((c) => c.fault)).toEqual([]);
      }
    expect(found).toBeGreaterThan(3);
  });

  it('are not offered for what lasts for ever', () => {
    const design = example('clock');
    const [first] = strong(design).weak;
    if (first) expect(remediesFor(design, new Train(design), first)).toEqual([]);
  });

  it('lead to a gearbox that lasts, one click after another', () => {
    let design = forced(30);
    for (let i = 0; i < 20; i++) {
      const train = new Train(design);
      const [first] = strengthFor(design, train).weak;
      if (!first || first.hours > WANTED_YEARS * DAYS * 8) break;
      const [best] = remediesFor(design, train, first).sort((a, b) => b.hours - a.hours);
      expect(best, `${first.name} ${happens(first, 8)}`).toBeDefined();
      design = best?.design ?? design;
    }
    expect(strong(design).weak[0]?.hours).toBeGreaterThan(WANTED_YEARS * DAYS * 8);
    expect(reviewOf(design, new Train(design))).toEqual([]);
  });
});

describe('the fields that are new', () => {
  it('stay in a file, and in the parts list', () => {
    const design = example('planetary');
    const [arbor] = design.arbors;
    const stage = design.parts.find((p) => p.kind === 'planetary') as Part;
    const made = updateArbor(
      updatePart({ ...design, hoursPerDay: 3 }, stage.id, { material: 'case' }),
      arbor?.id ?? '',
      { material: 'alloy' },
    );
    const opened = fromFile(toFile(made));
    if (!('design' in opened)) throw new Error(opened.problem);
    const read = opened.design;
    expect(read.hoursPerDay).toBe(3);
    expect(read.arbors[0]?.material).toBe('alloy');
    expect(read.parts.find((p) => p.id === stage.id)).toMatchObject({ material: 'case' });
    const names = partsList(made).map((r) => r.material);
    expect(names).toContain('Alloy steel (42CrMo4)');
    expect(names).toContain('Case-hardened steel');
  });
});

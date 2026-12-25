import { describe, expect, it } from 'vitest';
import { addArbor, moveBy, movedBy, updateArbor } from '../src/engine/compose';
import { arborOf, type Design, find, isGear, type Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { partsList } from '../src/engine/files/parts';
import { overlap, staffsOf } from '../src/engine/frame';
import { allDiscs, innerOf, innerTrains } from '../src/engine/inner';
import { specOf } from '../src/engine/parts';
import { gaugeTeeth } from '../src/engine/parts/gauge';
import { anglesOf, type Cog, type InnerTrain } from '../src/engine/parts/inner';
import { monthOf } from '../src/engine/parts/moon';
import { SWEEP } from '../src/engine/parts/reserve';
import { AT_START, type Now } from '../src/engine/parts/types';
import { rotorRatio } from '../src/engine/parts/winder';
import { storeTurns } from '../src/engine/regulator';
import { reviewOf } from '../src/engine/review';
import { motionWork } from '../src/engine/setting';
import { Train } from '../src/engine/train';
import { unfold } from '../src/engine/unfold';

type PartOf<K extends Part['kind']> = Extract<Part, { kind: K }>;
const TAU = Math.PI * 2;
const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;
const trainOf = (design: Design, kind: 'crown' | 'rotor' | 'moon' | 'reserve') => {
  const part = find(design, kind);
  const train = part && innerOf(design, part.id);
  if (!part || !train) throw new Error(`No wheels for the ${kind}`);
  return { part, train };
};
const cog = (train: InnerTrain, name: string) => train.cogs.find((c) => c.name === name) as Cog;
const problems = (d: Design) => reviewOf(d, new Train(d)).map((i) => i.text);

/** Wheels that run into anything they have nothing to do with. */
function clashes(design: Design): string[] {
  const discs = allDiscs(design);
  return discs.flatMap((a, i) =>
    discs
      .slice(i + 1)
      .filter(
        (b) =>
          a.partId !== b.partId &&
          (a.staffId.includes('/') || b.staffId.includes('/')) &&
          !a.mates?.includes(b.partId) &&
          !b.mates?.includes(a.partId) &&
          a.inner === undefined &&
          b.inner === undefined &&
          overlap(a, b) > 1e-6 &&
          Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius - 1e-6,
      )
      .map((b) => `${a.staffId} ${b.staffId}`),
  );
}

/** What was drawn before the wheels were: larger pinions on the stem, and a moon of one level. */
function asSavedBefore(design: Design): Design {
  const crowns: Record<string, Partial<PartOf<'crown'>>> = {
    'Automatic watch with a date': { direction: 45, length: 12.92 },
    'Moon phase watch': { direction: 210, length: 13.68 },
  };
  return {
    ...design,
    parts: design.parts.map((p) =>
      p.kind === 'crown'
        ? { ...p, pinion: 16, ...crowns[design.name] }
        : p.kind === 'moon'
          ? { ...p, width: design.kind === 'watch' ? 0.2 : 2 }
          : p,
    ),
  };
}

const WATCHES = ['automatic', 'moon', 'tourbillon', 'table'];

describe('wheels inside of parts', () => {
  it('find their place in every watch of the gallery, also as it was saved before', () => {
    for (const id of WATCHES)
      for (const design of [example(id), asSavedBefore(example(id))]) {
        const own = design.parts.filter((p) => specOf(p).inner);
        expect(own.length).toBeGreaterThan(0);
        expect([...innerTrains(design).keys()].sort(), id).toEqual(own.map((p) => p.id).sort());
        expect(clashes(design), id).toEqual([]);
        expect(problems(design), id).toEqual([]);
      }
  });

  it('touch with their pitch circles, at one height and with teeth of one size', () => {
    for (const id of WATCHES)
      for (const [partId, { cogs }] of innerTrains(example(id))) {
        const design = example(id);
        for (const c of cogs) {
          const mate = c.after && cogs.find((o) => o.name === c.after?.name);
          if (mate && c.after?.how === 'with') expect([c.x, c.y]).toEqual([mate.x, mate.y]);
          if (mate && c.after?.how === 'meshes') {
            const apart = Math.hypot(c.x - mate.x, c.y - mate.y);
            expect(apart, `${id} ${c.name}`).toBeCloseTo((c.module * (c.teeth + mate.teeth)) / 2, 6);
            expect(c.at).toBeCloseTo(mate.at, 9);
            expect(c.module).toBeCloseTo(mate.module, 9);
          }
          for (const goal of design.parts.filter((p) => c.mates?.includes(p.id))) {
            const at = arborOf(design, goal.arborId);
            const radius = isGear(goal)
              ? (goal.module * goal.teeth) / 2
              : (goal as { radius: number }).radius;
            expect(Math.hypot(c.x - at.x, c.y - at.y)).toBeCloseTo((c.module * c.teeth) / 2 + radius, 6);
            expect(c.at).toBeCloseTo(goal.at, 9);
          }
        }
        expect(design.parts.some((p) => p.id === partId)).toBe(true);
      }
  });

  it('turn at the speeds that were counted before', () => {
    const still = () => 0;
    const now = (change: Partial<Now>): Now => ({ ...AT_START, ...change });

    // Rotor: 150 turns for one of the mainspring, through both reversing wheels.
    const automatic = example('automatic');
    const winds = trainOf(automatic, 'rotor').train;
    const turned = (name: string, a: Now, b: Now, t = winds) =>
      ((anglesOf(t, b, still)[name] ?? 0) - (anglesOf(t, a, still)[name] ?? 0)) / TAU;
    const [wound, swung] = [now({ wound: TAU }), now({ swing: AT_START.swing + TAU })];
    expect(rotorRatio(automatic)).toBe(150);
    const pinion = Math.abs(turned('pinion 1', AT_START, wound));
    const reverser = Math.abs(turned('reverser 1', AT_START, swung));
    expect(pinion / reverser).toBeCloseTo(150, 6);
    expect(turned('reverser 1', AT_START, swung)).toBeCloseTo(-turned('reverser 2', AT_START, swung), 9);
    expect(turned('pinion 1', AT_START, wound)).toBeCloseTo(turned('pinion 2', AT_START, wound), 9);

    // Power reserve: while the hand goes over its scale, one side of the differential turns with the barrel.
    const moon = example('moon');
    const { train: gauge } = trainOf(moon, 'reserve');
    const turns = storeTurns(find(moon, 'spring') as PartOf<'spring'>);
    const [full, empty] = [now({ left: 1 }), now({ left: 0 })];
    expect(Math.abs(turned('hand', full, empty, gauge))).toBeCloseTo((2 * SWEEP) / 360, 9);
    expect(Math.abs(turned('barrel side', full, empty, gauge)) / turns).toBeCloseTo(1, 2);
    expect(turned('winding side', full, empty, gauge)).toBeCloseTo(0, 9);

    // Moon: the pinion stands on the arbor of the star, so both turn by one seventh a day.
    for (const id of ['moon', 'table']) {
      const design = example(id);
      const { part, train } = trainOf(design, 'moon');
      const [a, b] = [now({ days: 0.4 }), now({ days: 7.4 })];
      expect(Math.abs(turned('pinion', a, b, train)), id).toBeCloseTo(1, 9);
      const star = (n: Now) => (specOf(part).motions?.(part, n).star ?? 0) / TAU;
      const side = (part as PartOf<'moon'>).faces === 'down' ? -1 : 1;
      expect(turned('pinion', a, b, train), id).toBeCloseTo(side * (star(b) - star(a)), 9);
    }
    expect(monthOf({ teeth: 135 })).toBeCloseTo(29.53125, 9);
  });

  it('pick teeth for any barrel', () => {
    for (const turns of [3, 5.5, 6, 7.2, 8, 10, 14, 16]) {
      const { first, second } = gaugeTeeth(turns);
      const ratio = (first[1] * second[1]) / (first[0] * second[0]);
      expect(ratio / (turns / 2 / ((2 * SWEEP) / 360))).toBeCloseTo(1, 1);
      for (const n of [...first, ...second]) expect(n).toBeGreaterThanOrEqual(10);
    }
  });

  it('follow what they reach when it moves', () => {
    const design = example('automatic');
    const wheel = motionWork(design)?.minute?.wheel;
    const id = wheel?.arborId as string;
    const from = arborOf(design, id);
    // Around the cannon pinion, so that it still meshes.
    const r = Math.hypot(from.x, from.y);
    const a = Math.atan2(from.y, from.x) + 0.25;
    const moved = updateArbor(design, id, { x: r * Math.cos(a), y: r * Math.sin(a) });
    const last = trainOf(moved, 'crown').train.cogs.at(-1) as Cog;
    const to = arborOf(moved, id);
    expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeGreaterThan(0.1);
    expect(Math.hypot(last.x - to.x, last.y - to.y)).toBeCloseTo(
      (last.module * (last.teeth + (wheel?.teeth ?? 0))) / 2,
      6,
    );
    expect(clashes(moved)).toEqual([]);

    // The whole watch, moved to the side, takes them along.
    const all = movedBy(
      design,
      [...design.arbors, ...design.plates].map((q) => q.id),
      false,
    );
    const aside = moveBy(design, all, 3, -2);
    const [was, is] = [trainOf(design, 'rotor').train.cogs, trainOf(aside, 'rotor').train.cogs];
    is.forEach((c, i) => {
      expect(c.x - (was[i]?.x ?? 0)).toBeCloseTo(3, 6);
      expect(c.y - (was[i]?.y ?? 0)).toBeCloseTo(-2, 6);
    });
  });

  it('make way for a gear that is put in their place', () => {
    const design = example('moon');
    const before = cog(trainOf(design, 'crown').train, 'idle 1');
    const made = addArbor(design, { x: before.x, y: before.y });
    const wheel = motionWork(design)?.minute?.wheel as PartOf<'gear'>;
    const gear = { ...wheel, id: 'new', name: 'New gear', teeth: 12, at: before.at, arborId: made.id };
    const next = { ...made.design, parts: [...made.design.parts, gear] };
    const crown = find(next, 'crown') as PartOf<'crown'>;
    const train = innerOf(next, crown.id);
    expect(train?.cogs.some((c) => Math.hypot(c.x - before.x, c.y - before.y) < 0.1)).toBe(false);
    expect(clashes(next)).toEqual([]);
    expect(problems(next).filter((t) => t.includes('Winding crown'))).toEqual([]);
  });

  it('say so and offer more room when nothing fits', () => {
    const design = example('automatic');
    const rotor = find(design, 'rotor') as PartOf<'rotor'>;
    const low = {
      ...design,
      parts: design.parts.map((p) => (p === rotor ? { ...rotor, at: rotor.at - 0.9 } : p)),
    };
    expect(innerOf(low, rotor.id)).toBeUndefined();
    const own = low.parts.find((p) => p.id === rotor.id) as PartOf<'rotor'>;
    const fields = specOf(own).fields?.(own, low) ?? [];
    const line = fields.find((f) => f.label === 'Winding train');
    expect(line).toMatchObject({ type: 'fact', bad: true });
    const act = fields.find((f) => f.type === 'act');
    const change = act?.type === 'act' ? act.to() : {};
    const fixed = typeof change === 'function' ? change(low) : low;
    expect(innerOf(fixed, rotor.id)).toBeDefined();
    expect(problems(fixed).filter((t) => t.includes('wheels'))).toEqual([]);
  });

  it('are in the parts list and in the section', () => {
    const design = example('automatic');
    const inner = partsList(design).filter((r) => r.inner);
    expect(inner.map((r) => r.name)).toContain('Reversing wheel');
    expect(inner.find((r) => r.name === 'Reversing wheel')).toMatchObject({ count: 2, teeth: 50 });
    const cogs = [...innerTrains(design).values()].flatMap((t) => t.cogs);
    for (const straight of [false, true]) {
      const { columns } = unfold(design, new Train(design), staffsOf(design), straight);
      const shown = columns.flatMap((c) => c.inner.map((i) => i.cog));
      expect(shown.length).toBe(cogs.length);
      expect(new Set(shown)).toEqual(new Set(cogs));
    }
  });
});

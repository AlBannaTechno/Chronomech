import { afterEach, describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/engine/examples';
import { plateReach } from '../src/engine/outline';
import { asked, headroom, levelsOf, partsInOrder, shortened, spineOf } from '../src/engine/spine';
import { Train } from '../src/engine/train';
import { AS_DRAWN } from '../src/engine/trial';
import { dotOf, sparse } from '../src/show/dots';
import { aboutOf, overall, stopName, tourOf } from '../src/show/story';
import { openExample } from '../src/state/player';
import { closeShow, lookAt, openShow, scaleAt, showable, tintOf, tryOut, useShow } from '../src/state/show';
import { Simulation, simulation } from '../src/state/simulation';
import { useStore } from '../src/state/store';

const example = (id: string) => {
  const found = EXAMPLES.find((e) => e.id === id);
  if (!found) throw new Error(`No example ${id}`);
  return found;
};
const trainOf = (id: string) => new Train(example(id).design);

describe('the full 3D page of a design', () => {
  it.each(EXAMPLES.map((e) => [e.id, e] as const))('has something to say about %s', (_, { design, text }) => {
    const train = new Train(design);
    const stops = spineOf(design, train);
    expect(showable(design)).toBe(true);
    expect(stops.length).toBeGreaterThan(1);
    expect(aboutOf({ ...design, id: undefined })).toContain(text.split('.')[0]);
    // Every step has words, and a part that is there.
    const steps = tourOf(design, train);
    expect(steps.length).toBeGreaterThan(1);
    for (const s of steps) {
      expect(s.title.trim()).not.toBe('');
      expect(s.text).toMatch(/\.$/);
      expect(s.text).not.toMatch(/undefined|NaN|Infinity| {2}/);
      if (s.part) expect(design.parts.some((p) => p.id === s.part)).toBe(true);
    }
    // What was left out along the way is counted in, so the whole stays the same.
    const [all, few] = [overall(stops), overall(shortened(stops, 4))];
    expect(shortened(stops, 4).length).toBeLessThanOrEqual(4);
    if (all !== null && few !== null) expect(few).toBeCloseTo(all, 6);
    expect(partsInOrder(design, train).length).toBeGreaterThan(0);
    // The dots are on the machine and not somewhere in the air.
    const spread = Math.max(
      ...design.plates.map((p) => plateReach(p) + Math.hypot(p.x, p.y)),
      ...design.arbors.map((a) => Math.hypot(a.x, a.y)),
    );
    for (const part of design.parts) {
      const dot = dotOf(design, part, 1);
      expect(dot, part.name).not.toBeNull();
      for (const n of [...(dot?.at ?? []), dot?.level]) expect(Number.isFinite(n), part.name).toBe(true);
      if (part.kind !== 'escapement')
        expect(Math.hypot(dot?.at[0] ?? 0, dot?.at[1] ?? 0), part.name).toBeLessThan(spread * 4);
    }
  });

  it('follows the power of the reduction gearbox to its load', () => {
    const { design } = example('first-reduction');
    const stops = spineOf(design, trainOf('first-reduction'));
    expect(overall(stops)).toBeCloseTo(60, 6);
    expect(stops.map((s) => s.slower)).toEqual([null, 4, 4, 3.75]);
    expect(stopName(design, stops[0] as (typeof stops)[0], 'first')).toBe('Motor');
    expect(stopName(design, stops[3] as (typeof stops)[0], 'last')).toBe('Load');
  });

  it('colours the fastest part petrol and the slowest one red', () => {
    const { design } = example('first-reduction');
    const level = levelsOf(design, trainOf('first-reduction'));
    const [first, last] = [design.arbors[0], design.arbors.at(-1)];
    expect(level(first?.id ?? '')).toBe(0);
    expect(level(last?.id ?? '')).toBe(1);
    expect(level('nothing')).toBeNull();
    expect(tintOf(design)(first?.id ?? '')).toBe(scaleAt(0));
  });

  it('keeps dots apart, and the one that is looked at above all', () => {
    const spots = [
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 5, y: 0 },
      { id: 'c', x: 100, y: 0 },
    ];
    expect([...sparse(spots, new Set())].sort()).toEqual(['a', 'c']);
    expect([...sparse(spots, new Set(), 'b')].sort()).toEqual(['b', 'c']);
  });
});

describe('trying out a design without changing it', () => {
  /** The motor speed after it has settled, rpm. */
  const settled = (trial = AS_DRAWN) => {
    const { design } = example('first-reduction');
    const motor = design.arbors[0]?.id ?? '';
    const sim = new Simulation();
    sim.trial = trial;
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 50; i++) sim.play(design, 0.02, 1);
      return sim.turned(motor);
    };
    const before = run(4);
    return (Math.abs(run(1) - before) / (Math.PI * 2)) * 60;
  };
  it('turns slower with less power and with more load, and stands still without power', () => {
    const full = settled();
    expect(full).toBeGreaterThan(4000);
    expect(settled({ ...AS_DRAWN, power: 0.6 })).toBeLessThan(full * 0.8);
    expect(settled({ ...AS_DRAWN, load: 2 })).toBeLessThan(full * 0.95);
    expect(settled({ ...AS_DRAWN, power: 0 })).toBeLessThan(1);
  });
  it('knows how much more load would stall it', () => {
    const { design } = example('first-reduction');
    const most = headroom(design, trainOf('first-reduction')) ?? 0;
    const load = design.parts.find((p) => asked(p) > 0);
    expect(load).toBeDefined();
    expect(most).toBeGreaterThan(1);
    expect(settled({ ...AS_DRAWN, load: most * 1.2 })).toBeLessThan(settled() * 0.01);
  });
});

describe('the way there and back', () => {
  afterEach(() => closeShow());
  const now = () => useStore.getState();

  it('leaves the workshop as it was', () => {
    openExample(example('first-reduction'));
    const [part] = now().design.parts;
    now().set({ selection: [part?.id ?? ''], explode: 0.4, paint: 'speed', running: false });
    const { design, past, view } = now();
    openShow();
    expect(useShow.getState().on).toBe(true);
    expect(now().running).toBe(true);
    expect(now().selection).toEqual([]);
    now().set({ explode: 1, pace: 1, cover: 'clear', angle: { to: 'back' } });
    lookAt(part?.id ?? null);
    tryOut({ load: 3 });
    expect(simulation.trial.load).toBe(3);
    closeShow();
    expect(now()).toMatchObject({
      selection: [part?.id],
      explode: 0.4,
      paint: 'speed',
      running: false,
      view,
    });
    expect(now().design).toBe(design);
    expect(now().past).toBe(past);
    expect(simulation.trial).toEqual(AS_DRAWN);
  });

  it('ends when another design is opened, or the start page', () => {
    openExample(example('watch'));
    openShow();
    openExample(example('clock'));
    expect(useShow.getState().on).toBe(false);
    openShow();
    now().set({ start: true });
    expect(useShow.getState().on).toBe(false);
  });

  it('stays closed for an empty design', () => {
    openExample(example('watch'));
    useStore.setState({ design: { ...now().design, plates: [], arbors: [], parts: [] } });
    openShow();
    expect(useShow.getState().on).toBe(false);
  });
});

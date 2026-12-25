import { describe, expect, it } from 'vitest';
import { findMovements, findTrains, type Wish } from '../src/engine/finder';

const usual: Omit<Wish, 'ratio'> = { least: 17, most: 100, modules: [2] };
const ratioOf = (pairs: { driver: number; driven: number }[]) =>
  pairs.reduce((r, p) => (r * p.driver) / p.driven, 1);

describe('finding gears for a ratio', () => {
  it('finds exact trains, and says so', () => {
    const [best] = findTrains({ ...usual, ratio: 150 / 3000 });
    expect(best?.error).toBe(0);
    expect(ratioOf(best?.pairs ?? [])).toBeCloseTo(1 / 20, 12);
  });

  it('gives five different answers within the limits', () => {
    const found = findTrains({ ...usual, ratio: 1 / 7.3 });
    expect(found).toHaveLength(5);
    expect(new Set(found.map((a) => JSON.stringify(a.pairs))).size).toBe(5);
    for (const { pairs, ratio, error } of found) {
      expect(ratioOf(pairs)).toBeCloseTo(ratio, 9);
      expect(Math.abs(error)).toBeLessThan(0.03);
      for (const t of pairs.flatMap((p) => [p.driver, p.driven])) {
        expect(t).toBeGreaterThanOrEqual(17);
        expect(t).toBeLessThanOrEqual(100);
      }
    }
  });

  it('speeds up as well as down', () => {
    const [best] = findTrains({ ...usual, ratio: 12 });
    expect(best?.error).toBe(0);
    expect(best?.pairs.every((p) => p.driver > p.driven)).toBe(true);
  });

  it('comes very close to a ratio that no train has', () => {
    const best = findTrains({ ...usual, ratio: Math.PI, stages: 3 })[0];
    expect(Math.abs(best?.error ?? 1)).toBeLessThan(1e-3);
  });

  it.each([2, 4])('leads back to the first axis with %i pairs', (stages) => {
    const found = findTrains({ ...usual, ratio: 1 / 14, inLine: true, stages });
    expect(found.length).toBeGreaterThan(0);
    for (const { pairs } of found)
      for (let i = 0; i < pairs.length; i += 2) {
        const [a, b] = [pairs[i], pairs[i + 1]] as [(typeof pairs)[0], (typeof pairs)[0]];
        expect(a.driver + a.driven).toBe(b.driver + b.driven);
      }
  });

  it('keeps to the direction, the room and even wear', () => {
    for (const a of findTrains({ ...usual, ratio: 0.1, turning: 'opposite' }))
      expect(a.pairs.length % 2).toBe(1);
    for (const a of findTrains({ ...usual, ratio: 0.1, room: 260 })) expect(a.length).toBeLessThan(260);
    const common = (a: number, b: number): number => (b === 0 ? a : common(b, a % b));
    for (const a of findTrains({ ...usual, ratio: 0.1, evenWear: true }))
      for (const p of a.pairs) expect(common(p.driver, p.driven)).toBe(1);
  });

  it('says nothing when nothing fits', () => {
    expect(findTrains({ ...usual, ratio: 1e-9 })).toEqual([]);
    expect(findTrains({ ...usual, ratio: 0 })).toEqual([]);
  });

  it('is fast enough to follow typing', () => {
    const start = performance.now();
    findTrains({ ...usual, ratio: 0.00137 });
    findTrains({ ...usual, ratio: 0.0137, inLine: true });
    expect(performance.now() - start).toBeLessThan(400);
  });
});

describe('finding the train of a movement', () => {
  const watch = { hours: 40, turns: 6, least: 7, most: 100, modules: [0.16, 0.11, 0.1, 0.09] };

  it.each([
    [18000, 15],
    [21600, 15],
    [28800, 20],
  ])('beats %i times an hour with exact hands', (beats, teeth) => {
    const found = findMovements({ ...watch, beats, escape: teeth, seconds: true });
    expect(found.length).toBeGreaterThan(0);
    for (const a of found) {
      expect(ratioOf(a.pairs.slice(a.centre, a.fourth))).toBeCloseTo(60, 10);
      expect(ratioOf(a.pairs.slice(a.centre)) * 2 * teeth).toBeCloseTo(beats, 6);
    }
  });

  it('leaves room for the arbors at every usual beat of a watch', () => {
    const modules = [0.16, 0.11, 0.1, 0.09];
    for (const [beats, teeth] of [
      [18000, 15],
      [21600, 15],
      [25200, 20],
      [28800, 20],
      [36000, 25],
    ] as const)
      expect(
        findMovements({ ...watch, beats, escape: teeth, modules, shaft: 0.36, seconds: true }),
      ).not.toEqual([]);
  });

  it('works without a seconds hand', () => {
    const [best] = findMovements({ ...watch, beats: 7200, escape: 30, seconds: false });
    expect(ratioOf(best?.pairs.slice(best.centre) ?? []) * 60).toBeCloseTo(7200, 6);
  });
});

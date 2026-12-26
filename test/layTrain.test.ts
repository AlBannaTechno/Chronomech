import { describe, expect, it } from 'vitest';
import { addArbor, addPlate } from '../src/engine/compose';
import { emptyDesign, KITS, type Kind } from '../src/engine/design';
import { findMovements, findTrains } from '../src/engine/finder';
import { layTrain } from '../src/engine/layTrain';
import { reviewOf } from '../src/engine/review';
import { grounded } from '../src/engine/support';
import { Train } from '../src/engine/train';

/** Mistakes once it is taken over, which puts the main plate under it. */
const errors = (drawn: ReturnType<typeof emptyDesign>) => {
  const design = grounded(emptyDesign(drawn.kind), drawn);
  return reviewOf(design, new Train(design))
    .filter((i) => i.level === 'error')
    .map((i) => i.text);
};

describe('putting a found train on the drawing', () => {
  it.each(['watch', 'clock', 'machine', 'large'] as Kind[])('works on an empty %s', (kind) => {
    const modules = [KITS[kind].module];
    for (const ratio of [1 / 20, 1 / 200, 12]) {
      const wish = { ratio, modules, least: kind === 'watch' ? 8 : 18, most: 100, shaft: KITS[kind].arbor };
      for (const answer of findTrains(wish)) {
        const { design, arbors } = layTrain(emptyDesign(kind), { pairs: answer.pairs, modules });
        expect(errors(design)).toEqual([]);
        expect(Math.abs(new Train(design).ratio(arbors.at(-1) as string))).toBeCloseTo(answer.ratio, 9);
      }
    }
  });

  it('brings the last arbor back in line with the first', () => {
    const modules = [2];
    for (const answer of findTrains({
      ratio: 1 / 12,
      modules,
      least: 18,
      most: 90,
      shaft: 12,
      inLine: true,
    })) {
      const { design, arbors } = layTrain(emptyDesign('machine'), {
        pairs: answer.pairs,
        modules,
        inLine: true,
      });
      const at = (i: number) => design.arbors.find((a) => a.id === arbors.at(i)) as { x: number; y: number };
      expect(Math.hypot(at(0).x - at(-1).x, at(0).y - at(-1).y)).toBeLessThan(1e-3);
      expect(errors(design)).toEqual([]);
    }
  });

  it('continues from an arbor that is there', () => {
    const base = addPlate(emptyDesign('machine'), { type: 'rect', width: 400, height: 240 }, { x: 0, y: 0 });
    const made = addArbor(base.design, { x: -120, y: 0 });
    const [answer] = findTrains({ ratio: 1 / 15, modules: [2], least: 18, most: 90, shaft: 12 });
    const { design, arbors } = layTrain(made.design, {
      pairs: answer?.pairs ?? [],
      modules: [2],
      from: made.id,
    });
    expect(arbors[0]).toBe(made.id);
    expect(design.arbors).toHaveLength(3);
    expect(errors(design)).toEqual([]);
  });

  it('makes a movement around the centre of the plate', () => {
    const modules = [0.16, 0.11, 0.1, 0.09];
    const base = addPlate(emptyDesign('watch'), { type: 'round', radius: 15 }, { x: 0, y: 0 }).design;
    const wish = {
      beats: 18000,
      escape: 15,
      seconds: true,
      hours: 40,
      turns: 6,
      least: 7,
      most: 100,
      modules,
      shaft: 0.36,
    };
    for (const answer of findMovements(wish)) {
      const { design, arbors } = layTrain(base, { pairs: answer.pairs, modules, start: answer.centre });
      expect(design.arbors.find((a) => a.id === arbors[answer.centre])).toMatchObject({ x: 0, y: 0 });
      expect(errors(design)).toEqual([]);
      const train = new Train(design);
      const turns =
        train.ratio(arbors[answer.fourth ?? 0] as string) / train.ratio(arbors[answer.centre] as string);
      expect(Math.abs(turns)).toBeCloseTo(60, 9);
    }
  });
});

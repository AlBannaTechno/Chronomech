import { describe, expect, it } from 'vitest';
import { find, type HandPart, sourceOf } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { gainOf, periodOf, Regulator, senseOf } from '../src/engine/regulator';
import { reviewOf } from '../src/engine/review';
import { Train } from '../src/engine/train';

const example = (id: string) => {
  const design = EXAMPLES.find((e) => e.id === id)?.design;
  if (!design) throw new Error(`No example "${id}"`);
  return { design, train: new Train(design) };
};

describe.each(EXAMPLES)('$id', ({ design }) => {
  it('has nothing to correct', () => {
    expect(reviewOf(design, new Train(design)).map((i) => i.text)).toEqual([]);
  });
});

describe.each(['watch', 'clock'])('%s', (id) => {
  const { design, train } = example(id);

  it('carries hands that keep time', () => {
    const hands = design.parts.filter((p): p is HandPart => p.kind === 'hand');
    expect(hands.map((h) => h.shows).sort()).toEqual(['hour', 'minute']);
    for (const h of hands) expect(Math.abs(gainOf(design, train, h) as number)).toBeLessThan(15);
  });

  it('runs for more than a day on one winding', () => {
    const [store, escapement] = [sourceOf(design), find(design, 'escapement')];
    if (!escapement || !store || store.kind === 'motor') throw new Error('Not a clock');
    const regulator = new Regulator(train, escapement, store, senseOf(design, train));
    for (let t = 0; t < 30; t += 1 / 60) regulator.step(1 / 60);
    const reading = regulator.read();
    expect(reading.running).toBe(true);
    expect(reading.remaining).toBeGreaterThan(30 * 3600);
  });
});

it('beats five times a second in the watch, once in the clock', () => {
  const beats = (id: string) => {
    const { design, train } = example(id);
    const e = find(design, 'escapement');
    if (!e) throw new Error('No escapement');
    return (2 * e.teeth) / (periodOf(design, train, e.arborId) as number);
  };
  expect(beats('watch')).toBeCloseTo(5, 3);
  expect(beats('clock')).toBeCloseTo(2, 1);
});

import { describe, expect, it } from 'vitest';
import { arborOf, type EscapementPart, find, type HandPart } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { gainOf, periodOf, Regulator, storesOf } from '../src/engine/regulator';
import { reviewOf } from '../src/engine/review';
import { supportOf } from '../src/engine/support';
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
    const escapement = find(design, 'escapement');
    if (!escapement) throw new Error('Not a clock');
    const regulator = new Regulator(train, escapement, storesOf(train, escapement.arborId));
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

describe('seconds', () => {
  const { design, train } = example('seconds');
  const hand = (shows: HandPart['shows']) =>
    design.parts.find((p): p is HandPart => p.kind === 'hand' && p.shows === shows) as HandPart;

  it('turns three hands on one axis at their true speeds', () => {
    const [hour, minute, second] = [hand('hour'), hand('minute'), hand('second')];
    for (const h of [hour, minute, second]) {
      expect(arborOf(design, h.arborId)).toMatchObject({ x: 0, y: 0 });
      // Within two seconds a day, and forwards.
      expect(Math.abs(gainOf(design, train, h) as number)).toBeLessThan(2);
      expect(train.way(h.arborId)).toBe(-1);
    }
    expect(train.ratio(second.arborId) / train.ratio(minute.arborId)).toBeCloseTo(60, 9);
    expect(train.ratio(minute.arborId) / train.ratio(hour.arborId)).toBeCloseTo(12, 9);
    expect(train.conflicts).toEqual([]);
  });

  it('drives the seconds hand with the weight, through every wheel in between', () => {
    const path = train.path(hand('second').arborId).map((node) => arborOf(design, node.id).name);
    expect(path).toEqual(['Great arbor', 'Minute pipe', 'Third arbor', 'Seconds arbor']);
  });

  it('goes on by half a second with each swing', () => {
    const escapement = find(design, 'escapement') as EscapementPart;
    const beat = (periodOf(design, train, escapement.arborId) as number) / (2 * escapement.teeth);
    expect(beat).toBeCloseTo(0.5, 3);
  });

  it('holds everything', () => {
    expect(supportOf(design)).toEqual({ arbors: new Set(), plates: [] });
  });
});

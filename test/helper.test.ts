import { describe, expect, it } from 'vitest';
import { find } from '../src/engine/design';
import { answered, askClaude, promptFor } from '../src/engine/helper/ask';
import { build, flaw } from '../src/engine/helper/build';
import { gearingOf } from '../src/engine/helper/gearbox';
import { ANY, changed, linesOf } from '../src/engine/helper/lines';
import { read } from '../src/engine/helper/read';
import { lettersOff, meant, Sentence } from '../src/engine/helper/sentence';
import { checked, settle, type Wish } from '../src/engine/helper/wish';
import { adviceFor } from '../src/engine/join';
import { gainOf, Regulator, storesOf } from '../src/engine/regulator';
import { reviewOf } from '../src/engine/review';
import { Train } from '../src/engine/train';

/** What somebody could type, and what has to come out of it. */
const SENTENCES: [string, Wish][] = [
  ['a wall clock that runs 8 days', { what: 'wall', hours: 192 }],
  ['a small automatic watch with a date', { what: 'watch', automatic: true, date: true, size: 26 }],
  ['gearbox from 3000 to 50 rpm for a heavy load', { what: 'gearbox', input: 3000, output: 50, power: 1000 }],
  ['something that turns twice as fast at a right angle', { what: 'gearbox', ratio: 2, shafts: 'corner' }],
  ['windmill that grinds grain', { what: 'windmill' }],
  ['I want a hand-wound watch without a seconds hand', { what: 'watch', automatic: false, seconds: false }],
  [
    'A pocket watch with moon phase, date and power reserve',
    { what: 'watch', moon: true, date: true, reserve: true, size: 44 },
  ],
  ['watch with 72 hours power reserve', { what: 'watch', hours: 72 }],
  ['a watch, 36 mm, 28,800 beats an hour, no date', { what: 'watch', size: 36, beats: 28800, date: false }],
  ['a 4 Hz watch with small seconds', { what: 'watch', beats: 28800, seconds: true }],
  ['automatc wach with tourbilon', { what: 'watch', automatic: true, tourbillon: true }],
  ['a watch that winds itself and shows the moon', { what: 'watch', automatic: true, moon: true }],
  ['wristwatch, 48h, only hours and minutes', { what: 'watch', hours: 48, seconds: false }],
  ['wal clok that runs for a week', { what: 'wall', hours: 168 }],
  ['grandfather clock with moon', { what: 'wall', beats: 3600, moon: true }],
  ['wall clock with a pendulum of 1 m', { what: 'wall', beats: 3600 }],
  ['a clock that ticks once a second', { what: 'wall', beats: 3600 }],
  ['two weeks wall clock 30 cm', { what: 'wall', hours: 336, size: 300 }],
  ['an eight-day table clock with date', { what: 'table', hours: 192, date: true }],
  ['a mantel clock wound once a week', { what: 'table', hours: 168 }],
  ['a clock for my desk', { what: 'table' }],
  ['the moon and the date on a small clock for the shelf', { what: 'table', moon: true, date: true, size: 150 }],
  ['reduce 1500 rpm to 75 rpm with a worm', { what: 'gearbox', input: 1500, output: 75, gears: 'worm' }],
  ['1400 rpm motor, 20 rpm output, quiet', { what: 'gearbox', input: 1400, output: 20, quiet: true }],
  ['output 75 rpm, motor 1500 rpm', { what: 'gearbox', input: 1500, output: 75 }],
  ['gear reducer 20:1', { what: 'gearbox', ratio: 0.05 }],
  ['planetary gearbox 10 to 1, 50 Nm', { what: 'gearbox', gears: 'planetary', ratio: 0.1, load: 50 }],
  [
    'speed reducer 3,000 rpm in, 100 rpm out, 5 Nm, in line',
    { what: 'gearbox', input: 3000, output: 100, load: 5, shafts: 'line' },
  ],
  ['bevel gears that halve the speed', { what: 'gearbox', gears: 'bevel', ratio: 0.5 }],
  ['helical gears, 1500 -> 300 rpm', { what: 'gearbox', gears: 'helical', input: 1500, output: 300 }],
  ['spur gearbox 900 to 300 rpm', { what: 'gearbox', gears: 'spur', input: 900, output: 300 }],
  ['turn 30 rpm into 1800 rpm', { what: 'gearbox', input: 30, output: 1800 }],
  [
    'a winch that lifts 20 kg at 30 rpm and does not run back',
    { what: 'gearbox', lift: 20, output: 30, locks: true },
  ],
  ['a self-locking hoist for 50 kilos', { what: 'gearbox', lift: 50, locks: true }],
  ['turns 20 times slower', { what: 'gearbox', ratio: 0.05 }],
  ['a drive with twenty-five turns per minute at the output', { what: 'gearbox', output: 25 }],
  ['a gearbox that turns once a minute', { what: 'gearbox', output: 1 }],
  [
    'the output should turn the opposite way at half the speed',
    { what: 'gearbox', ratio: 0.5, turning: 'opposite' },
  ],
  ['0.75 kW 1400 rpm to 35 rpm', { what: 'gearbox', power: 750, input: 1400, output: 35 }],
  [
    'one thousand five hundred rpm down to one hundred and twenty rpm, compact',
    { what: 'gearbox', input: 1500, output: 120, compact: true },
  ],
  ['water mill with two pairs of stones', { what: 'watermill', stones: 2 }],
  ['a water wheel 5 m across that grinds flour', { what: 'watermill', size: 5000 }],
  ['a mill on a river', { what: 'watermill' }],
  ['windmil with sails of 20 metres', { what: 'windmill', size: 20000 }],
  ['big dutch windmill', { what: 'windmill', size: 18000 }],
  ['something to grind my grain with the wind', { what: 'windmill' }],
];

/** Checks a design against a wish with nothing but the engine, as if the helper had said nothing about it. */
function check(asked: Wish) {
  const { wish } = settle(asked);
  const made = build(asked);
  expect(made).not.toBeNull();
  if (!made) return;
  const { design, misses } = made;
  const train = new Train(design);
  expect(reviewOf(design, train)).toEqual([]);
  expect(adviceFor(design, train)).toBeNull();
  expect(train.conflicts).toEqual([]);

  const escapement = find(design, 'escapement');
  if (wish.what === 'watch' || wish.what === 'wall' || wish.what === 'table') {
    expect(escapement).toBeDefined();
    if (!escapement) return;
    const { remaining } = new Regulator(train, escapement, storesOf(train, escapement.arborId)).read();
    expect(remaining / 3600).toBeGreaterThan((wish.hours as number) * 0.99);
    const hands = design.parts.filter((p) => p.kind === 'hand');
    expect(hands.length).toBeGreaterThanOrEqual(2);
    for (const hand of hands) expect(Math.abs(gainOf(design, train, hand) ?? 0)).toBeLessThan(30);
    expect(design.parts.some((p) => p.kind === 'date')).toBe(wish.date === true);
    expect(design.parts.some((p) => p.kind === 'moon')).toBe(wish.moon === true);
    expect(design.parts.some((p) => p.kind === 'reserve')).toBe(wish.reserve === true);
    expect(design.parts.some((p) => p.kind === 'rotor')).toBe(wish.automatic === true);
    expect(escapement.fixedTeeth !== undefined).toBe(wish.tourbillon === true);
    if (!wish.tourbillon)
      expect(hands.some((h) => h.kind === 'hand' && h.shows === 'second')).toBe(wish.seconds === true);
  } else if (wish.what === 'gearbox') {
    const [motor, load] = [find(design, 'motor'), find(design, 'brake')];
    if (!motor || !load) throw new Error('Something is missing');
    const [input, output] = [wish.input as number, wish.output as number];
    expect(train.steady(motor) / input).toBeCloseTo(1, 2);
    const off = train.steadyOf(load.arborId) / output - 1;
    // Teeth come in whole numbers, but whoever asks hears about it.
    expect(Math.abs(off)).toBeLessThan(0.03);
    if (Math.abs(off) > 0.005) expect(misses.join(' ')).toMatch(/instead of/);
    if (wish.gears) expect(gearingOf(design)).toBe(wish.gears);
    const lies = (id: string) => design.arbors.find((a) => a.id === id)?.lying !== undefined;
    if (wish.shafts === 'corner') expect(lies(motor.arborId)).not.toBe(lies(load.arborId));
    if (wish.turning === 'opposite')
      expect(train.ratio(motor.arborId) * train.ratio(load.arborId)).toBeLessThan(0);
    if (wish.locks) expect(train.contacts.some((c) => c.backward <= 0)).toBe(true);
    if (wish.lift) expect(load.mass).toBe(wish.lift);
  } else {
    const stones = design.parts.filter((p) => p.kind === 'millstone');
    expect(stones).toHaveLength(wish.stones as number);
    for (const s of stones) expect(train.steadyOf(s.arborId)).toBeGreaterThan(20);
    const across = design.parts.find((p) => p.kind === 'waterwheel' || p.kind === 'sails');
    if (across?.kind === 'waterwheel' || across?.kind === 'sails') expect(across.radius * 2).toBe(wish.size);
  }
}

describe('a sentence', () => {
  it.each(SENTENCES)('%s', (sentence, wish) => {
    const { wish: got, sure } = read(sentence);
    expect(got).toEqual(wish);
    expect(sure).toBe(true);
    check(wish);
  });
});

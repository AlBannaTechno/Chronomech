import { describe, expect, it, vi } from 'vitest';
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
import * as helper from '../src/state/helper';
import { useStore } from '../src/state/store';
import { termFor } from '../src/ui/words/terms';

/** What somebody could type, and what has to come out of it. */
const SENTENCES: [string, Wish][] = [
  ['a wall clock that runs 8 days', { what: 'wall', hours: 192 }],
  ['a small automatic watch with a date', { what: 'watch', automatic: true, date: true, size: 26 }],
  ['gearbox from 3000 to 50 rpm for a heavy load', { what: 'gearbox', input: 3000, output: 50, power: 1000 }],
  ['something that turns twice as fast at a right angle', { what: 'gearbox', ratio: 2, shafts: 'corner' }],
  ['windmill that grinds grain', { what: 'windmill' }],
  ['a wall clock that strikes the hours', { what: 'wall', strikes: true }],
  ['an alarm clock with a date', { what: 'table', alarm: true, date: true }],
  ['a stopwatch', { what: 'watch', stopwatch: true }],
  ['automatic watch with a perpetual calendar', { what: 'watch', automatic: true, perpetual: true }],
  ['a minute repeater', { what: 'watch', strikes: true }],
  ['a clock without bells', { what: 'wall', strikes: false }],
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
  [
    'the moon and the date on a small clock for the shelf',
    { what: 'table', moon: true, date: true, size: 150 },
  ],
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
    const has = (...kinds: string[]) => design.parts.some((p) => kinds.includes(p.kind));
    expect(has('strike', 'repeater')).toBe(wish.strikes === true);
    expect(has('alarm')).toBe(wish.alarm === true);
    expect(has('chronograph')).toBe(wish.stopwatch === true);
    expect(has('perpetual')).toBe(wish.perpetual === true);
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

describe('reading', () => {
  it('counts in words and puts units in order', () => {
    const rest = (text: string) => new Sentence(text).rest.trim();
    expect(rest('three thousand five hundred rpm')).toBe('3500 rpm');
    expect(rest('3,000 to twenty-five')).toBe('3000 to 25');
    expect(rest('1 1/2 hours')).toBe('1.5 hours');
    expect(rest('30mm')).toBe('30 mm');
    expect(rest('a dozen')).toBe('12');
  });

  it('puts typing errors right and leaves ordinary words alone', () => {
    expect(lettersOff('wtach', 'watch', 2)).toBe(1);
    expect(meant('gaerbox')).toBe('gearbox');
    expect(meant('planatery')).toBe('planetary');
    for (const word of ['match', 'good', 'mood', 'friend', 'how', 'watch']) expect(meant(word)).toBeNull();
    expect(read('a wach').notes.join()).toContain('“wach” as “watch”');
  });

  it('tells a wish for something from a wish to go without it', () => {
    expect(read('watch without date or moon').wish).toEqual({ what: 'watch', date: false, moon: false });
    const mixed = { what: 'watch', date: false, seconds: true };
    expect(read('watch with no date and a seconds hand').wish).toEqual(mixed);
  });

  it('tells how long it runs from how well it keeps time', () => {
    expect(read('a watch that is accurate to 5 seconds a day').wish).toEqual({ what: 'watch' });
    expect(read('power reserve of three days on a watch').wish).toEqual({ what: 'watch', hours: 72 });
  });

  it('never makes something of a sentence that it does not understand', () => {
    for (const text of [
      '',
      'a purple elephant',
      'how are you',
      'a helicopter',
      '???',
      'reloj de pared',
      '42',
    ])
      expect(read(text).wish, text).toBeNull();
  });

  it('points to the gallery for machines that it cannot make', () => {
    expect(read('steam engine')).toMatchObject({ wish: null, example: 'steam-engine' });
    expect(read('a clock for the church tower, a tower clock').example).toBe('tower-clock');
    expect(read('a car gearbox').example).toBe('car');
  });

  it('says what it leaves out, and is not sure when a number is left over', () => {
    expect(read('a clock with a cuckoo').notes.join()).toMatch(/cuckoo/);
    const odd = read('gearbox from 3000 rpm to 50 rpm with 7 whistles');
    expect(odd.sure).toBe(false);
    expect(odd.notes.join()).toContain('7 whistles');
    expect(read('watch 200 mm')).toMatchObject({ wish: { what: 'watch', size: 80 } });
    expect(read('watch 200 mm').notes.join()).toContain('took 80');
  });
});

describe('a wish', () => {
  it('keeps what was chosen apart from what was said', () => {
    const lines = linesOf({ what: 'wall', hours: 192 });
    expect(lines.find((l) => l.key === 'hours')).toMatchObject({ value: 8, unit: 'days', chosen: false });
    expect(lines.find((l) => l.key === 'beats')).toMatchObject({ value: 7200, chosen: true });
  });

  it('explains its technical lines', () => {
    for (const label of ['Beats per hour', 'Power reserve', 'Motor speed', 'Output speed', 'Output torque'])
      expect(termFor(label), label).toBeDefined();
  });

  it('changes line by line', () => {
    const half: Wish = { what: 'gearbox', ratio: 0.5 };
    expect(changed(half, 'input', 900)).toEqual({ what: 'gearbox', ratio: 0.5, input: 900 });
    expect(changed(half, 'output', 100)).toEqual({ what: 'gearbox', input: 1500, output: 100 });
    expect(changed({ what: 'gearbox', power: 1000 }, 'load', 5)).toEqual({ what: 'gearbox', load: 5 });
    expect(changed({ what: 'gearbox', gears: 'worm' }, 'gears', ANY)).toEqual({ what: 'gearbox' });
    const clock = changed({ what: 'watch', date: true, size: 30, automatic: true }, 'what', 'wall');
    expect(clock).toEqual({ what: 'wall', date: true });
  });

  it('comes as near as it can, and says where it falls short', () => {
    const month = build({ what: 'watch', hours: 720 });
    expect(month && flaw(month.design)).toBeNull();
    expect(month?.misses.join(' ')).toMatch(/not 30 days/);
    expect(build({ what: 'watch', size: 10 })?.misses.join(' ')).toMatch(/instead of 10/);
    expect(build({ what: 'gearbox', input: 1500, output: 750, locks: true })?.misses.join(' ')).toMatch(
      /worm/,
    );
    expect(build({ what: 'gearbox', input: 1000, output: 1e5, load: 200 })?.misses.join(' ')).toMatch(/load/);
  });
});

describe('asking Claude', () => {
  const sample = (answer: () => Promise<unknown>) => ({ json: answer });

  it('sends the sentence and nothing else', async () => {
    let sent: [string, unknown] | undefined;
    const json = async (prompt: string, options: unknown) => {
      sent = [prompt, options];
      return { what: 'watch', date: true };
    };
    expect(await askClaude({ json }, 'say "hi"')).toEqual({ what: 'watch', date: true });
    expect(sent).toEqual([promptFor('say "hi"'), { modelTier: 'default' }]);
    expect(sent?.[0].endsWith('Sentence: "say \\"hi\\""')).toBe(true);
  });

  it('keeps only what makes sense of the answer', () => {
    expect(
      answered({
        what: 'gearbox',
        input: '3000',
        output: 50,
        load: -4,
        gears: 'rubber',
        quiet: 1,
        evil: 'x',
      }),
    ).toEqual({ what: 'gearbox', output: 50 });
    for (const bad of [null, 'watch', [], {}, { what: null }, { what: 'rocket' }, { what: 'constructor' }])
      expect(checked(bad)).toBeNull();
    expect(checked({ what: 'watch', hours: Number.POSITIVE_INFINITY, size: 1e9 })).toEqual({ what: 'watch' });
  });

  it('stays with what was read here when it fails', async () => {
    expect(
      await askClaude(
        sample(() => Promise.reject({ code: 'rate_limited' })),
        'x',
      ),
    ).toBeNull();
    expect(
      await askClaude(
        sample(async () => 'no'),
        'x',
      ),
    ).toBeNull();
  });
});

describe('making', () => {
  it('opens a design of its own, and makes it again so that undo brings the first one back', async () => {
    vi.stubGlobal('window', globalThis);
    vi.useFakeTimers();
    helper.type('a gearbox from 1500 to 300 rpm');
    helper.make();
    vi.runAllTimers();
    const first = useStore.getState().design;
    expect(first).toMatchObject({ kind: 'machine', name: 'Gearbox 1,500 to 300 rpm' });
    expect(first.id).toBeDefined();
    expect(helper.useHelper.getState()).toMatchObject({ text: '', shown: true, busy: false });

    helper.changeNext('output', 100);
    helper.makeAgain();
    vi.runAllTimers();
    const second = useStore.getState().design;
    expect(second).toMatchObject({ id: first.id, name: 'Gearbox 1,500 to 100 rpm' });
    expect(helper.madeAs(second)?.wish.output).toBe(100);

    useStore.getState().undo();
    expect(useStore.getState().design.name).toBe(first.name);
    expect(helper.useHelper.getState().next?.output).toBe(300);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows first what it is not sure of', () => {
    const before = useStore.getState().design;
    helper.type('gearbox from 3000 rpm to 50 rpm with 7 whistles');
    helper.make();
    expect(helper.useHelper.getState()).toMatchObject({ looked: true, busy: false });
    expect(useStore.getState().design).toBe(before);
  });
});

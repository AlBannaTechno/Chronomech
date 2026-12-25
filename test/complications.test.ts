import { describe, expect, it } from 'vitest';
import { remove, updatePart } from '../src/engine/compose';
import { type Design, emptyDesign, find, type Part } from '../src/engine/design';
import { PARTS, specOf } from '../src/engine/parts';
import { dayAt, dayNumber, weekdayOf } from '../src/engine/parts/almanac';
import { stopped } from '../src/engine/parts/chronograph';
import { told } from '../src/engine/parts/repeater';
import { betterSeat, inTheWay, reseat } from '../src/engine/parts/seat';
import { strokes } from '../src/engine/parts/strike';
import { AT_START, type Note } from '../src/engine/parts/types';
import { reviewOf } from '../src/engine/review';
import { Train } from '../src/engine/train';
import { Acts } from '../src/state/acts';
import { Simulation } from '../src/state/simulation';
import { example } from './hand';

const TAU = 2 * Math.PI;
const DAY = 86400;

/** Runs a design for so many seconds of its own, in frames of a screen. */
function run(design: Design, seconds: number, pace: number, sim = new Simulation(), fps = 50) {
  for (let t = 0; t < seconds / pace - 1e-9; t += 1 / fps) sim.play(design, 1 / fps, pace);
  return sim;
}
const part = <K extends Part['kind']>(design: Design, kind: K) => {
  const found = find(design, kind);
  if (!found) throw new Error(`No ${kind}`);
  return found as Extract<Part, { kind: K }>;
};
const says = (sim: Simulation, id: string) => sim.actsOf(id).reads[0]?.text;

/** Lets one part live through some hours, with nothing but its own arbor. Tells what was heard. */
function live(p: Part, from: number, hours: number, pace: number, start: Partial<{ fps: number }> = {}) {
  const heard: { note: Note; days: number }[] = [];
  let days = from;
  const acts = new Acts((note) => heard.push({ note, days }));
  const design = { ...emptyDesign('clock'), parts: [p] };
  const look = () => ({ ...AT_START, days, turned: 0, memory: acts.memoryOf(p.id), design });
  const dt = 1 / (start.fps ?? 60);
  acts.step(design, look, 0, pace);
  for (; days < from + hours / 24; days += (dt * pace) / DAY) acts.step(design, look, dt, pace);
  return { heard, acts, design, look, memory: () => acts.memoryOf(p.id) ?? {} };
}

describe('the chronograph', () => {
  const design = example('chronograph');
  const { id } = part(design, 'chronograph');

  it.each([1, 60, 600])('stops the time at %i times the speed', (pace) => {
    const sim = run(design, 20, pace);
    sim.push(id, 'start');
    run(design, 90, pace, sim);
    sim.push(id, 'start');
    const [, minutes, seconds] = /^(\d+):(\d+\.\d)$/.exec(says(sim, id) ?? '') ?? [];
    expect(Math.abs(Number(minutes) * 60 + Number(seconds) - 90)).toBeLessThan(0.5 + pace / 50);
    const was = says(sim, id);
    run(design, 60, pace, sim);
    expect(says(sim, id)).toBe(was);
  });

  it('goes on from where it stopped, and back to zero only when it stands', () => {
    const sim = run(design, 1, 60);
    sim.push(id, 'start');
    run(design, 60, 60, sim);
    sim.push(id, 'reset');
    expect(says(sim, id)).not.toBe('0:00.0');
    expect(sim.actsOf(id).buttons.find((b) => b.key === 'reset')?.off).toBe(true);
    sim.push(id, 'start');
    sim.push(id, 'start');
    run(design, 60, 60, sim);
    sim.push(id, 'start');
    expect(says(sim, id)).toMatch(/^(1:5|2:0)/);
    sim.push(id, 'reset');
    expect(says(sim, id)).toBe('0:00.0');
    // The hands take a moment to fly back, and then stand at twelve.
    run(design, 1, 1, sim);
    const now = sim.motionOf(id);
    for (const hand of ['sweep', 'counter']) expect(Math.cos(now[hand] as number)).toBeCloseTo(1, 6);
  });

  it('shows the same on its two hands as in words', () => {
    const sim = run(design, 1, 60);
    sim.push(id, 'start');
    run(design, 12 * 60, 60, sim);
    const now = sim.motionOf(id);
    expect(((-(now.counter as number) / TAU) * 30) % 30).toBeCloseTo(12, 0);
  });

  it('writes 83.4 seconds as 1:23.4', () => {
    expect(stopped((83.4 / 60) * TAU)).toBe('1:23.4');
  });
});

describe('the alarm', () => {
  const alarm = { ...part(example('alarm'), 'alarm'), hour: 7, minute: 0 };

  it.each([1, 60, 600, 3600])('rings at seven at %i times the speed, and not before', (pace) => {
    const { heard } = live(alarm, 6.95 / 24, 0.2, pace);
    expect(heard.length).toBeGreaterThan(0);
    const first = (heard[0] as { days: number }).days * 24;
    expect(first).toBeGreaterThanOrEqual(7 - 1e-6);
    // The hammer needs a tenth of a second for its first blow, as the watcher sees it.
    expect(first - 7).toBeLessThan((pace * 0.11) / 3600 + 0.0002);
    expect(heard.every((h) => h.note.on === 'alarm')).toBe(true);
  });

  it('rings twice a day, and stops by itself', () => {
    const { heard, memory } = live(alarm, 0.01, 24.5, 1200, { fps: 30 });
    const turns = heard.map((h) => Math.round(h.days * 24 * 10) / 10);
    expect(turns.some((h) => h >= 7 && h < 14)).toBe(true);
    expect(turns.some((h) => h >= 19)).toBe(true);
    expect(memory().passed).toBeGreaterThan(0);
  });

  it('keeps quiet when it is off, and when the alarm hand itself is moved past the time', () => {
    expect(live({ ...alarm, on: false }, 6.95 / 24, 0.2, 60).heard).toEqual([]);
    const { acts, look, design, heard } = live(alarm, 6.5 / 24, 0.1, 60);
    const moved = { ...design, parts: [{ ...alarm, hour: 6 }] };
    acts.step(moved, look, 0.02, 1);
    acts.step(moved, look, 0.02, 1);
    expect(heard).toEqual([]);
  });

  it('can be tried and stopped', () => {
    const { acts, design, look } = live(alarm, 3 / 24, 0.001, 1);
    acts.push(design, alarm, look, 'ring');
    expect(acts.memoryOf(alarm.id)?.left).toBe(alarm.rings);
    acts.push(design, alarm, look, 'stop');
    expect(acts.memoryOf(alarm.id)?.left).toBe(0);
  });
});

describe('the striking work', () => {
  const chimes = part(example('chimes'), 'strike');
  const hours = { ...chimes, quarters: 'none' as const };

  it('strikes as often as the hour says', () => {
    for (const [hour, blows] of [
      [1, 1],
      [7, 7],
      [12, 12],
    ] as const)
      expect(live(hours, (hour - 0.01) / 24, 0.03, 1).heard, `${hour}`).toHaveLength(blows);
  });

  it.each(['snail', 'wheel'] as const)('counts right with a %s, however fast it runs', (counts) => {
    for (const pace of [1, 60, 600, 86400]) {
      const { memory } = live({ ...hours, counts }, 0.4219, pace > 100 ? 30 : 1, pace);
      const now = 0.4219 * 24 + (pace > 100 ? 30 : 1);
      expect(memory().said, `${pace}`).toBe(((Math.floor(now + 1e-6) + 11) % 12) + 1);
    }
  });

  it('plays more of the melody at each quarter', () => {
    const count = (quarter: number) => {
      const { all } = strokes(chimes, 4, quarter);
      return all.length;
    };
    expect(count(1)).toBeLessThan(count(2));
    expect(count(2)).toBeLessThan(count(3));
    // At the full hour come all four lines and the four blows.
    expect(count(0)).toBeGreaterThan(count(3) + 4);
  });
});

describe('the minute repeater', () => {
  const design = example('watch');
  const made = PARTS.repeater.add?.(design, part(design, 'hand').arborId);
  if (!made) throw new Error('No repeater');

  it('tells the time that the hands show', () => {
    const sim = run(made.design, 60, 60);
    sim.push(made.id, 'tell');
    // It starts at nine past ten, and a minute has gone.
    expect(says(sim, made.id)).toMatch(/^10 hours, (9|10) minutes$/);
  });
  it('strikes hours, pairs and minutes', () => {
    const { hour, quarter, minute, all } = told(7, 3, 11);
    expect([hour.length, quarter.length, minute.length]).toEqual([7, 3, 11]);
    expect(all).toHaveLength(7 + 6 + 11);
    const times = all.map((b) => b.at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
  it('has nothing in its way in a hand-wound watch', () => {
    expect(reviewOf(made.design, new Train(made.design))).toEqual([]);
  });
});

describe('the perpetual calendar', () => {
  const calendar = part(example('calendar'), 'perpetual');
  const shown = (day: number) => {
    const motions = specOf(calendar).motions?.(calendar, { ...AT_START, days: day }) ?? {};
    const steps = (name: string, of: number) =>
      (((Math.round((-(motions[name] as number) / TAU) * of) % of) + of) % of) + 1;
    return { weekday: steps('weekday', 7) - 1, day: steps('date', 31), month: steps('names', 12) };
  };

  it('is right on every day until 28 February 2100', () => {
    const start = Date.UTC(calendar.year, calendar.month - 1, calendar.day);
    const last = (Date.UTC(2100, 1, 28) - start) / (DAY * 1000);
    let wrong = 0;
    for (let n = 0; n <= last; n++) {
      const real = new Date(start + n * DAY * 1000);
      const s = shown(n + 0.5);
      if (
        s.day !== real.getUTCDate() ||
        s.month !== real.getUTCMonth() + 1 ||
        s.weekday !== (real.getUTCDay() + 6) % 7
      )
        wrong++;
    }
    expect(last).toBeGreaterThan(26000);
    expect(wrong).toBe(0);
  });

  it('counts days there and back', () => {
    for (let n = -36000; n < 36500; n += 17) expect(dayNumber(dayAt(n))).toBe(n);
    expect(weekdayOf(dayNumber({ year: 2026, month: 12, day: 25 }))).toBe(4);
  });

  it('jumps at midnight, and not in the evening before', () => {
    expect(shown(0.999)).toEqual(shown(0.5));
    expect(shown(1.0001)).toEqual(shown(1.5));
    expect(shown(1.5).day).toBe(29);
  });

  it('never asks the lever for a jump that is not seen', () => {
    // Within the jump, everything moves on from where it was to where it will be.
    const at = (s: number) =>
      specOf(calendar).motions?.(calendar, { ...AT_START, days: 2 + s / DAY }) as Record<string, number>;
    let before = at(0);
    for (let s = 0.02; s < 1.6; s += 0.02) {
      const now = at(s);
      for (const name of ['lever', 'date', 'weekday', 'cam'])
        expect(Math.abs((now[name] as number) - (before[name] as number)), name).toBeLessThan(0.12);
      before = now;
    }
  });

  it('is set to the date of today also while it runs', () => {
    const design = example('calendar');
    const sim = run(design, 3 * DAY, 20 * 3600);
    expect(says(sim, calendar.id)).toBe('Thursday 2 March 2028');
    const set = updatePart(design, calendar.id, { year: 2030, month: 5, day: 6 });
    // The history of a design that was changed is what tells the simulation to go on.
    const acts = new Acts();
    const look = (days: number) => () => ({
      ...AT_START,
      days,
      turned: 0,
      memory: acts.memoryOf(calendar.id),
    });
    acts.step(design, look(0.4), 0, 1);
    acts.step(set, look(3.4), 0, 1);
    const p = part(set, 'perpetual');
    const read = specOf(p).act?.reads?.(p, look(3.4)())[0]?.text;
    expect(read).toBe('Monday 6 May 2030');
  });
});

describe('the arbor that a part belongs on', () => {
  it('is named when it is on another one, and it can move there', () => {
    const design = example('chronograph');
    const third = design.arbors.find((a) => a.name === 'Third arbor')?.id as string;
    const wrong = PARTS.chronograph.add?.(
      { ...design, parts: design.parts.filter((p) => p.kind !== 'chronograph') },
      third,
    );
    if (!wrong) throw new Error('No chronograph');
    const p = part(wrong.design, 'chronograph');
    const train = new Train(wrong.design);
    expect(
      reviewOf(wrong.design, train)
        .map((i) => i.text)
        .join(),
    ).toMatch(/needs an arbor that turns once a minute.*Fourth arbor is right/);
    const better = betterSeat(wrong.design, train, p, 60);
    expect(better?.name).toBe('Fourth arbor');
    const add = PARTS.chronograph.add;
    if (!better || !add) throw new Error('Nowhere to go');
    const moved = reseat(wrong.design, p, better.id, add, ['name', 'counts']);
    expect(reviewOf(moved.design, new Train(moved.design))).toEqual([]);
  });

  it('is behind the dial, where no other hand may go through', () => {
    const watch = example('automatic');
    const pipe = watch.arbors.find((a) => a.name === 'Hour pipe')?.id as string;
    const made = PARTS.perpetual.add?.(watch, pipe);
    if (!made) throw new Error('No calendar');
    const p = part(made.design, 'perpetual');
    const hand = inTheWay(made.design, p);
    expect(hand?.name).toBe('Seconds hand');
    expect(
      reviewOf(made.design, new Train(made.design)).some((i) => i.text.includes('Without that hand it fits')),
    ).toBe(true);
    const next = remove(made.design, [hand?.id as string]);
    expect(reviewOf(next, new Train(next))).toEqual([]);
  });
});

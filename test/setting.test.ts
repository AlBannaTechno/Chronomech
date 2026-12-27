import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updatePart } from '../src/engine/compose';
import { type Design, find, type Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { fromFile, toFile } from '../src/engine/files/file';
import { innerOf } from '../src/engine/inner';
import { specOf } from '../src/engine/parts';
import { type CrownPart, crownRatio, SLIDER } from '../src/engine/parts/crown';
import { minutesPerTurn } from '../src/engine/parts/keyless';
import { SET_AT } from '../src/engine/parts/types';
import { periodOf } from '../src/engine/regulator';
import { goneBy, motionWork, settingRates, slipsOn } from '../src/engine/setting';
import { Train } from '../src/engine/train';
import { Simulation } from '../src/state/simulation';
import { useStore } from '../src/state/store';

const TAU = Math.PI * 2;
const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;
const crownOf = (d: Design) => find(d, 'crown') as CrownPart;
const pull = (d: Design, pulled = true) => updatePart(d, crownOf(d).id, { pulled } as Partial<Part>);
const hand = (d: Design, shows: string) =>
  d.parts.find((p) => p.kind === 'hand' && p.shows === shows) as Extract<Part, { kind: 'hand' }>;
/** The shorter way from one angle to another. */
const apart = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % TAU) - Math.PI);

/** Runs the open design as the page does, frame by frame. */
class Run extends Simulation {
  clock = 1000;
  /** Seconds that go by, in steps of a frame. */
  for(seconds: number, dt = 0.05) {
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      this.clock += dt;
      this.frame(this.clock);
    }
  }
  angleOfHand(d: Design, shows: string) {
    const h = hand(d, shows);
    return this.hand(h.shows, h.arborId, h.faces);
  }
}
const open = (design: Design, running = false) =>
  useStore.setState({ design, past: [], future: [], draft: null, start: false, running, pace: 1 });
const edit = (design: Design) => {
  const s = useStore.getState();
  useStore.setState({ design, past: [...s.past, s.design] });
};

// The store writes the history down with timers of the page.
vi.stubGlobal('window', globalThis);
let run: Run;
beforeEach(() => {
  run = new Run();
});

describe('setting the time', () => {
  it('finds what slips and what goes along, in every watch and clock with hands', () => {
    for (const { design } of EXAMPLES) {
      const work = motionWork(design);
      if (!design.parts.some((p) => p.kind === 'hand')) expect(work).toBeNull();
      const cannon = design.parts.find((p) => p.name === 'Cannon pinion');
      if (!work || !cannon) continue;
      expect(slipsOn(design, cannon.id)).toBe(true);
      expect(work.minute?.cannon.id).toBe(cannon.id);
      // Only what belongs to the hands goes along. The arbor below, and all of the train, stay.
      const train = new Train(design);
      const rates = settingRates(design, train);
      const centre = design.parts.find((p) => p.name === 'Centre wheel') ?? cannon;
      expect(rates.has(centre.arborId)).toBe(false);
      expect(rates.has(centre.id)).toBe(false);
      const hour = hand(design, 'hour');
      expect((rates.get(hour.arborId) as number) / (rates.get(cannon.id) as number)).toBeCloseTo(1 / 12, 9);
    }
  });

  it('turns the hands with the crown, both ways, while the train keeps still', () => {
    for (const id of ['automatic', 'moon', 'tourbillon']) {
      const design = pull(example(id));
      open(design);
      run.for(0.1);
      const work = motionWork(design);
      const centre = design.parts.find((p) => p.name === 'Centre wheel') as Part;
      const before = [run.angleOfHand(design, 'minute'), run.position(centre.arborId)] as const;
      const [cannon, wheel] = [work?.minute?.cannon.id ?? '', work?.minute?.wheel.arborId ?? ''];
      const was = [run.position(cannon), run.position(wheel)] as const;
      expect(run.time()).toBe(SET_AT);
      run.turnCrown(0.5);
      run.for(0.5);
      const minutes = minutesPerTurn(design, crownOf(design).id) / 2;
      expect(run.time()).toBeCloseTo(SET_AT + minutes * 60, 4);
      expect(apart(run.angleOfHand(design, 'minute'), before[0] + (minutes / 60) * TAU)).toBeLessThan(1e-6);
      expect(run.position(centre.arborId)).toBe(before[1]);
      // The teeth behind the dial stay in their gaps.
      const turned = [run.position(cannon) - was[0], run.position(wheel) - was[1]] as const;
      const { teeth } = work?.minute?.cannon ?? { teeth: 0 };
      expect(turned[0] * teeth).toBeCloseTo(-turned[1] * (work?.minute?.wheel.teeth ?? 0), 6);
      run.turnCrown(-1);
      run.for(0.8);
      expect(run.time()).toBeCloseTo(SET_AT - minutes * 60, 4);
    }
  });

  it('sets all three hands to the time now, and the seconds hand goes on from there', () => {
    const design = example('seconds');
    const turns = (shows: string) => run.angleOfHand(design, shows) / TAU;
    open(design, true);
    run.for(20);
    const before = run.position(hand(design, 'second').arborId);
    open(design);
    run.setTime(7 * 3600 + 20 * 60 + 45, true);
    run.for(3);
    expect(turns('second') * 60).toBeCloseTo(45, 6);
    expect(((turns('minute') + 1) % 1) * 60).toBeCloseTo(20.75, 6);
    expect(((turns('hour') + 1) % 1) * 12).toBeCloseTo(7 + 20.75 / 60, 6);
    // Only the hand was pushed around on its arbor.
    expect(run.position(hand(design, 'second').arborId)).toBe(before);
    useStore.setState({ running: true });
    run.for(10);
    expect(Math.abs(turns('second') * 60 - 55)).toBeLessThan(0.6);
  });

  it('turns its own wheels as the stem does', () => {
    const design = pull(example('moon'));
    const crown = crownOf(design);
    open(design);
    run.for(0.1);
    const [first] = innerOf(design, crown.id)?.cogs ?? [];
    const before = run.motionOf(crown.id);
    run.turnCrown(1);
    run.for(1);
    const after = run.motionOf(crown.id);
    const by = (name: string) => Math.abs((after[name] ?? 0) - (before[name] ?? 0)) / TAU;
    expect(by('stem')).toBeCloseTo(1, 6);
    expect(by('setting')).toBeCloseTo(SLIDER / (first?.teeth ?? 0), 6);
    expect(by('winding')).toBe(0);
    expect(by('ratchet')).toBe(0);
  });

  it('winds when it is pushed in, and slips when it is turned back', () => {
    const design = example('moon');
    const crown = crownOf(design);
    const spring = find(design, 'spring')?.id as string;
    open(design, true);
    // An hour first, so that there is something to wind.
    useStore.setState({ pace: 3600 });
    run.for(2);
    useStore.setState({ running: false });
    const left = run.woundOf(spring) as number;
    run.turnCrown(-2);
    run.for(1);
    expect(run.woundOf(spring)).toBe(left);
    expect(run.motionOf(crown.id).ratchet).toBeCloseTo(0, 9);
    const time = run.time();
    run.turnCrown(crownRatio(crown) * 0.1);
    run.for(1);
    expect(run.woundOf(spring)).toBeCloseTo(left + 0.1, 6);
    expect(run.time()).toBe(time);
  });

  it('keeps running, and keeps the time it was set to', () => {
    // On the table, so that the rotor does not wind it.
    const worn = pull(example('automatic'));
    const design = updatePart(worn, find(worn, 'rotor')?.id ?? '', { worn: false } as Partial<Part>);
    open(design, true);
    run.for(0.5);
    const [wound, second] = [
      run.woundOf(find(design, 'spring')?.id as string),
      run.angleOfHand(design, 'second'),
    ];
    run.setTime(15 * 3600 + 20 * 60);
    run.for(4);
    const at = run.time() as number;
    expect(at).toBeGreaterThan(15 * 3600 + 20 * 60);
    expect(at).toBeLessThan(15 * 3600 + 20 * 60 + 6);
    // The seconds hand and the spring went on as if nothing had happened.
    expect(apart(run.angleOfHand(design, 'second'), second + (4 / 60) * TAU)).toBeLessThan(0.03);
    expect(run.woundOf(find(design, 'spring')?.id as string)).toBeLessThan(wound as number);
    const hour = ((at % 43200) / 43200) * TAU;
    expect(apart(run.angleOfHand(design, 'hour'), hour)).toBeLessThan(1e-3);
    run.for(10);
    expect((run.time() as number) - at).toBeCloseTo(10, 0);
  });

  it('moves the date on at midnight, and back again', () => {
    const design = pull(example('automatic'));
    const date = find(design, 'date') as Part;
    open(design);
    run.for(0.1);
    const ring = () => run.motionOf(date.id).ring ?? 0;
    const today = ring();
    const day = 24 * 60;
    const turns = day / minutesPerTurn(design, crownOf(design).id);
    run.turnCrown(turns);
    run.for(turns / 4 + 0.5);
    expect(Math.abs(ring() - today)).toBeCloseTo(TAU / 31, 6);
    run.turnCrown(-turns);
    run.for(turns / 4 + 0.5);
    expect(ring()).toBeCloseTo(today, 6);
    // Typing a time stays within the day.
    run.setTime(60);
    run.for(3);
    expect(run.time()).toBeCloseTo(60, 3);
  });

  it('survives an edit, and starts afresh with another design', () => {
    const design = example('automatic');
    open(design, true);
    run.for(0.2);
    run.setTime(8 * 3600);
    run.for(3);
    const before = run.time() as number;
    const minute = run.angleOfHand(design, 'minute');
    edit(pull(design));
    run.for(0.05);
    expect((run.time() as number) - before).toBeLessThan(0.1);
    edit(updatePart(useStore.getState().design, hand(design, 'minute').id, { length: 9 } as Partial<Part>));
    run.for(0.05);
    expect(apart(run.angleOfHand(design, 'minute'), minute)).toBeLessThan(1e-3);
    open(example('moon'));
    run.for(0.05);
    expect(run.time()).toBe(SET_AT);
  });

  it('works without a crown', () => {
    for (const id of ['clock', 'table', 'tower-clock', 'watch']) {
      const design = example(id);
      expect(find(design, 'crown')).toBeUndefined();
      open(design);
      run.for(0.1);
      run.setTime(6 * 3600);
      run.for(3);
      expect(run.time(), id).toBeCloseTo(6 * 3600, 3);
      expect(apart(run.angleOfHand(design, 'hour'), Math.PI), id).toBeLessThan(1e-4);
      expect(apart(run.angleOfHand(design, 'minute'), 0), id).toBeLessThan(1e-4);
    }
  });

  it('counts the time by the minute hand', () => {
    const design = example('watch');
    const minute = hand(design, 'minute');
    const period = periodOf(design, new Train(design), minute.arborId);
    expect(period).toBeCloseTo(3600, 0);
    expect(goneBy(minute, minute.faces === 'up' ? -TAU : TAU)).toBeCloseTo(3600, 9);
  });

  it('is saved with the design', () => {
    const design = pull(example('moon'));
    const opened = fromFile(toFile(design));
    expect('design' in opened && crownOf(opened.design).pulled).toBe(true);
  });

  it('is a switch in its panel', () => {
    const design = example('moon');
    const crown = crownOf(design);
    const [field] = specOf(crown).fields?.(crown, design) ?? [];
    expect(field).toMatchObject({ type: 'choice', switch: true, value: 0 });
    const change = field?.type === 'choice' ? field.to(1) : {};
    expect(change).toEqual({ pulled: true });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Design } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { beatsOf, type Motion } from '../src/state/beats';
import {
  jump,
  leave,
  openExample,
  pause,
  playAll,
  playExample,
  SPEEDS,
  usePlayer,
} from '../src/state/player';
import { useStore } from '../src/state/store';
import { plain } from './hand';

const example = (id: string) => EXAMPLES.find((e) => e.id === id) as (typeof EXAMPLES)[number];
const store = () => useStore.getState();
const player = () => usePlayer.getState();
const versions = () => [...store().past, store().design, ...store().future];

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  leave();
  vi.useRealTimers();
});

/** Lets the player go on until something is true. */
async function until(done: () => boolean, seconds = 600) {
  for (let t = 0; t < seconds * 10 && !done(); t++) await vi.advanceTimersByTimeAsync(100);
  expect(done()).toBe(true);
}

describe('what is shown of each example', () => {
  it.each(EXAMPLES.map((e) => [e.id, e] as const))('%s', (_, e) => {
    openExample(e);
    const beats = beatsOf(versions());
    // One after the other, and nothing is left out.
    expect(beats[0]?.from).toBe(0);
    expect(beats.at(-1)?.to).toBe(versions().length - 1);
    for (const [i, b] of beats.entries()) {
      if (i > 0) expect(b.from).toBe(beats[i - 1]?.to);
      expect(b.motions.length, b.text).toBeGreaterThan(0);
      expect(b.text).not.toBe('');
      expect(b.how).not.toBe('');
      expect(`${b.text} ${b.how}`).not.toMatch(/undefined|NaN|\[object/);
    }
    expect(beats[0]?.chapter).toBeDefined();
  });
});

describe('the player', () => {
  it('plays an example from an empty sheet to the end, and then it runs', async () => {
    playExample(example('gearbox'));
    expect(store().design.parts).toEqual([]);
    expect([store().playing, player().going]).toEqual([true, true]);
    await until(() => !player().going);
    expect(player().at).toBe(player().beats.length);
    expect(plain(store().design)).toEqual(plain(example('gearbox').design));
    expect(store().running).toBe(true);
    leave();
    expect([store().playing, store().running]).toEqual([false, true]);
  });

  it('shows the hand at every place that was clicked', async () => {
    const seen: Motion[] = [];
    const stop = usePlayer.subscribe((s) => {
      if (s.motion && seen.at(-1) !== s.motion) seen.push(s.motion);
    });
    playExample(example('planetary'));
    const wanted = player().beats.flatMap((b) => b.motions);
    await until(() => !player().going);
    stop();
    expect(seen).toEqual(wanted);
  });

  it('goes faster when asked to', async () => {
    const time = async (speed: number) => {
      usePlayer.setState({ speed });
      playExample(example('planetary'));
      const start = Date.now();
      await until(() => !player().going);
      leave();
      return Date.now() - start;
    };
    const [slow, fast] = [await time(1), await time(SPEEDS.at(-1) as number)];
    usePlayer.setState({ speed: 1 });
    expect(slow / fast).toBeGreaterThan(6);
  });

  it('jumps to any step, and leaves the design whole', () => {
    playExample(example('watch'));
    pause();
    const all = versions();
    const { beats } = player();
    for (const at of [beats.length, 0, 5, 3]) {
      jump(at);
      expect(store().design).toBe(all[beats[at - 1]?.to ?? 0]);
      expect(versions()).toEqual(all);
    }
    leave();
    expect(store().design).toBe(all.at(-1));
    expect(versions()).toEqual(all);
  });

  it('can be left at a step to build on from there, and what came later is kept', () => {
    playExample(example('watch'));
    pause();
    jump(4);
    const [all, here] = [versions(), store().design];
    leave(true);
    expect(store().design).toBe(here);
    const arbor = { ...here.arbors[0], name: 'Mine' } as Design['arbors'][number];
    store().edit({ ...here, arbors: [arbor, ...here.arbors.slice(1)] });
    expect(store().past.length).toBeGreaterThan(all.length - 1);
  });

  it('does not let anything be changed meanwhile', () => {
    playExample(example('watch'));
    pause();
    jump(6);
    const { design } = store();
    store().edit({ ...design, name: 'Other' });
    expect(store().design).toBe(design);
    expect(store().notice).toMatch(/played/);
  });

  it('plays one example after the other', async () => {
    usePlayer.setState({ speed: 8 });
    playAll();
    expect(store().design.name).toBe(EXAMPLES[0]?.design.name);
    await until(() => store().design.name === EXAMPLES[1]?.design.name);
    expect(player().next.length).toBe(EXAMPLES.length - 2);
    usePlayer.setState({ speed: 1 });
  });

  it('ends when another design is opened', () => {
    playExample(example('watch'));
    store().open(example('clock').design);
    expect(player().on).toBe(false);
    expect(store().design.name).toBe(example('clock').design.name);
  });
});

import { create } from 'zustand';
import { wholeBounds } from '../engine/base';
import { isOfDesign } from '../engine/build';
import { gearSettings } from '../engine/compose';
import type { Design, Point } from '../engine/design';
import { EXAMPLES, type Example } from '../engine/examples';
import { analyse } from './analysis';
import { type Beat, beatsOf, type Motion } from './beats';
import { usePanels } from './panels';
import { write } from './steps';
import { useStore } from './store';

/** How a design came about, played from the first click to the last. */
interface Player {
  /** Whether the player is on the screen. */
  on: boolean;
  beats: Beat[];
  /** How many of them have been shown. */
  at: number;
  /** It goes on by itself. */
  going: boolean;
  /** What the hand does right now, how long it takes, and whether it is pressed down. */
  motion: Motion | null;
  /** Counts the movements, so that the same one twice is two. */
  count: number;
  takes: number;
  pressed: boolean;
  /** Where the tool in the hand is over the drawing, which shows there what it would make. */
  aim: Point | null;
  speed: number;
  /** Examples that come afterwards. */
  next: Example[];
  /** The corners of everything that will be there in the end, for the drawing. */
  bounds: ReturnType<typeof wholeBounds>;
}

export const SPEEDS = [0.5, 1, 2, 4, 8];
/** How long things take at the usual speed, in milliseconds. */
const TIME = {
  ...{ move: 520, aim: 260, press: 170, type: 420, drag: 700 },
  /** Between names that are given, or places that something is dragged over. */
  quick: 260,
  /** To see what has just been made, and for each letter of the line about it. */
  look: 420,
  letter: 14,
  chapter: 900,
  /** The finished machine runs for so long before the next example. */
  end: 7000,
};

const off = {
  ...{
    on: false,
    beats: [],
    at: 0,
    going: false,
    motion: null,
    takes: 0,
    pressed: false,
    aim: null,
    next: [],
  },
  bounds: null,
};
export const usePlayer = create<Player>()(() => ({ ...off, count: 0, speed: 1 }));
const { getState: now, setState: put } = usePlayer;

/** All versions of the design that is played, and the one that was open before. */
let all: Design[] = [];
let home = 0;

// ---------------------------------------------------------------- examples

const versions = new WeakMap<Example, Design[]>();
/** Every version of an example, with what was done to get there. */
function versionsOf(example: Example): Design[] {
  const known = versions.get(example);
  if (known) return known;
  const made = example.steps.map(({ design, acts, chapter }) =>
    write(design, { acts, ...(chapter ? { chapter } : {}) }),
  );
  versions.set(example, made);
  return made;
}

/** Opens an example, with every step that it was built with. */
export function openExample(example: Example) {
  const past = versionsOf(example).slice(0, -1);
  useStore.getState().open(versionsOf(example).at(-1) as Design, { past, future: [] });
}

/** Opens an example and shows how it was built, and then others. */
export function playExample(example: Example, next: Example[] = []) {
  openExample(example);
  play(next);
}
export const playAll = () => {
  const [first, ...rest] = EXAMPLES;
  if (first) playExample(first, rest);
};

// ---------------------------------------------------------------- the player

/** Everything that is waited for belongs to one run. Another one, or a stop, makes the older ones end. */
let run = 0;
class Stopped extends Error {}

/** Waits as long as it takes at the speed that is chosen, also when that changes on the way. */
async function rest(own: number, ms: number) {
  for (let left = ms; left > 0; ) {
    const { speed } = now();
    const start = Date.now();
    await new Promise((done) => globalThis.setTimeout(done, Math.min(left / speed, 60)));
    if (own !== run) throw new Stopped();
    // A slow computer shows fewer pictures, but does not take longer.
    left -= Math.max(1, Date.now() - start) * speed;
  }
}

/** Shows a version, without keeping anything. */
function show(index: number, chosen: string | null) {
  const design = all[index];
  if (!design) return;
  useStore.setState({
    ...{ design, past: all.slice(0, index), future: all.slice(index + 1), draft: null },
    ...{ selection: chosen ? [chosen] : [], hovered: null, first: null, notice: null },
  });
}

/** Plays the design that is open from its first step. */
export function play(next: Example[] = []) {
  const { design, past, future, fitted, opening } = useStore.getState();
  all = [...past, design, ...future];
  home = past.length;
  if (all.length < 2) return;
  const beats = beatsOf(all);
  usePanels.getState().set({ sheet: null, finder: false, tour: null, graphs: false });
  useStore.setState({
    ...{ playing: true, running: false, tool: 'select', view: 'all', flipped: false, cover: 'solid' },
    ...{ cut: null, explode: 0, paint: 'metal', fitted: fitted + 1, opening: opening + 1 },
  });
  put({ ...off, on: true, beats, next, bounds: wholeBounds(all.at(-1) as Design) });
  show(0, null);
  resume();
}

export function resume() {
  const { on, at, beats } = now();
  if (!on) return;
  if (at >= beats.length) jump(0);
  const own = ++run;
  put({ going: true });
  useStore.setState({ running: false });
  void go(own).catch((error) => {
    if (!(error instanceof Stopped)) throw error;
  });
}

/** Stops the hand where it is. What it was about to do is done again when it goes on. */
export function pause() {
  run++;
  put({ going: false, motion: null, pressed: false, aim: null });
}
export const toggle = () => (now().going ? pause() : resume());

/** Goes to the place after so many beats. It goes on from there when it was going. */
export function jump(to: number) {
  const { beats, going } = now();
  const at = Math.max(0, Math.min(beats.length, to));
  pause();
  put({ at });
  const last = beats[at - 1];
  useStore.setState({ running: false, tool: 'select' });
  show(last?.to ?? 0, last?.chosen ?? null);
  if (going && at < beats.length) resume();
}

/** Goes to the beat that made a version. */
export const showVersion = (index: number) =>
  jump(now().beats.findIndex((b) => b.to >= index) + (index > 0 ? 1 : 0));

/** Leaves the player, with the design as it was before or at the step that is shown. */
export function leave(here = false) {
  const { on, beats, at, motion } = now();
  if (!on) return;
  pause();
  put({ ...off });
  if (here && motion) show(beats[at - 1]?.to ?? 0, null);
  else if (!here) show(home, null);
  const { fitted } = useStore.getState();
  useStore.setState({ playing: false, tool: 'select', selection: [], fitted: fitted + 1 });
}

async function go(own: number) {
  // The empty sheet is looked at for a moment first.
  if (now().at === 0) await rest(own, TIME.look);
  for (let { at, beats } = now(); at < beats.length; at++) {
    await perform(own, beats[at] as Beat);
    put({ at: at + 1, motion: null, pressed: false, aim: null });
  }
  const { train } = analyse(useStore.getState().design);
  const running = train.root !== null && train.conflicts.length === 0;
  useStore.setState({ tool: 'select', selection: [], running });
  const [first, ...others] = now().next;
  if (first) {
    await rest(own, TIME.end * Math.sqrt(now().speed));
    playExample(first, others);
  } else put({ going: false });
}

async function perform(own: number, beat: Beat) {
  const { chapter, motions, from, to, chosen, text } = beat;
  const { set } = useStore.getState();
  if (chapter) await rest(own, TIME.chapter + chapter.text.length * TIME.letter * 1.6);
  const [first] = motions;
  if (first?.to === 'field' && first.id) {
    // What is changed is selected first, so that its panel is there.
    set({ tool: 'select', selection: [first.id] });
    await rest(own, TIME.press);
  }
  // The panel of the whole design shows when nothing is selected.
  if (first?.to === 'button' && isOfDesign(first.label)) set({ tool: 'select', selection: [] });
  for (const motion of motions) {
    put({ motion, count: now().count + 1, takes: TIME.move, pressed: false });
    await rest(own, TIME.move);
    if (motion.to === 'spot') {
      put({ aim: motion.at });
      await rest(own, TIME.aim);
    }
    const takes = motion.to === 'drag' ? TIME.drag : motion.to === 'field' ? TIME.type : TIME.press;
    put({ pressed: true, takes });
    await rest(own, takes);
    if (motion.to === 'tool') pickUp(motion);
    if (motion.to === 'field' && motion.gear) set({ gear: motion.gear });
  }
  for (let i = from + 1; i <= to; i++) {
    show(i, chosen);
    if (i < to) await rest(own, Math.min(TIME.quick, 900 / (to - from)));
  }
  put({ pressed: false, aim: null });
  const next = now().beats[now().at + 1]?.motions[0];
  if (next?.to === 'tool' || (next?.to === 'field' && next.id)) set({ tool: 'select' });
  await rest(own, TIME.look + text.length * TIME.letter);
}

function pickUp({ tool, type }: Extract<Motion, { to: 'tool' }>) {
  const { design, selection } = useStore.getState();
  useStore.setState({
    ...{ tool, first: null, selection: selection.slice(0, 1) },
    ...(type ? { gear: gearSettings(design, type) } : {}),
  });
}

// Going to the start page, or opening something else, ends it.
useStore.subscribe((s) => {
  if (!now().on) return;
  if (s.start) leave();
  else if (!s.playing) {
    pause();
    put({ ...off });
  }
});
if (import.meta.env?.DEV) Object.assign(globalThis, { player: usePlayer });

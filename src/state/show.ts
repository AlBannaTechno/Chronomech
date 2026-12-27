import { create } from 'zustand';
import { bodyOf, type Design } from '../engine/design';
import { levelsOf } from '../engine/spine';
import { AS_DRAWN, type Trial } from '../engine/trial';
import { analyse } from './analysis';
import { mix } from './flow';
import { simulation } from './simulation';
import { useStore } from './store';

/**
 * The design that is open, on show in the whole window: a large model between a few panels, to look at and to
 * try out. Nothing of the design is changed there, and the workshop is afterwards as it was.
 */
interface Show {
  on: boolean;
  /** The model turns slowly by itself. */
  turntable: boolean;
  xray: boolean;
  /** Coloured dots on the parts. */
  dots: boolean;
  /** Hides the panels, so that the model has the whole window. */
  wide: boolean;
  /** Step of the tour through the machine, or null when it is closed. */
  tour: number | null;
  trial: Trial;
}
const FRESH: Omit<Show, 'on'> = {
  ...{ turntable: true, xray: false, dots: true, wide: false, tour: null },
  trial: AS_DRAWN,
};
export const useShow = create<Show>()(() => ({ on: false, ...FRESH }));

/** What is set another way while a design is on show, and put back afterwards. */
const LENT = [
  ...(['selection', 'explode', 'cut', 'cover', 'paint', 'angle', 'around'] as const),
  ...(['flipped', 'running', 'pace'] as const),
];
type Lent = Pick<ReturnType<typeof useStore.getState>, (typeof LENT)[number]>;
let before: Lent | null = null;

/** Whether there is anything to put on show. */
export const showable = (design: Design) => design.plates.length + design.arbors.length > 0;

export function openShow() {
  const s = useStore.getState();
  if (useShow.getState().on || s.start || s.playing || !showable(s.design)) return;
  before = Object.fromEntries(LENT.map((key) => [key, s[key]])) as Lent;
  const { train } = analyse(s.design);
  s.set({
    ...{ tool: 'select', draft: null, notice: null, hovered: null, selection: [] },
    ...{ explode: 0, cut: null, paint: 'metal', angle: { to: 'free' }, around: 'screen' },
    // Something that runs says more than something that stands still.
    running: train.root !== null && train.conflicts.length === 0,
  });
  useShow.setState({ on: true, ...FRESH });
}

/** Back to the workshop, with everything there as it was. */
export function closeShow() {
  if (!useShow.getState().on) return;
  end();
  if (before) useStore.getState().set({ ...before, hovered: null });
  before = null;
}
function end() {
  simulation.trial = AS_DRAWN;
  useShow.setState({ on: false, ...FRESH });
}

// Another design, or the start screen, takes its place.
useStore.subscribe((s, was) => {
  if (useShow.getState().on && (s.start || s.opening !== was.opening)) {
    before = null;
    end();
  }
});

/** Tries out less power, another load or a faster beat. */
export function tryOut(patch: Partial<Trial>) {
  const trial = { ...useShow.getState().trial, ...patch };
  simulation.trial = trial;
  useShow.setState({ trial });
}

/** Selects one part and goes close to it, or goes back to all of it. That ends the tour. */
export function lookAt(id: string | null) {
  if (useShow.getState().tour !== null) useShow.setState({ tour: null });
  useStore.getState().set({ selection: id ? [id] : [] });
}

/** From fast and light to slow and strong: petrol, ochre, sienna. */
const [FAST, MIDDLE, SLOW] = ['#0f7a83', '#a98544', '#b0472a'] as const;
export const scaleAt = (t: number) =>
  t < 0.5 ? mix(FAST, MIDDLE, Math.max(0, t) * 2) : mix(MIDDLE, SLOW, Math.min(1, t) * 2 - 1);

/** The colour of the dot on a part, or of an arbor. Null for what does not turn. */
export function tintOf(design: Design): (id: string) => string | null {
  const level = levelsOf(design, analyse(design).train);
  return (id) => {
    const part = design.parts.find((p) => p.id === id);
    const t = level(part ? bodyOf(part) : id);
    return t === null ? null : scaleAt(t);
  };
}

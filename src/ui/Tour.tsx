import { useEffect, useState } from 'react';
import { analyse } from '../state/analysis';
import { usePanels } from '../state/panels';
import { useStore } from '../state/store';

type State = ReturnType<typeof useStore.getState>;

interface Pointer {
  /** What on screen it points at. */
  at: string;
  /** Where the note stands: inside what it points at, to the left of it, or else below it. */
  side?: 'inside' | 'left';
  title: string;
  text: string;
  /** Goes on by itself once this is true. */
  done?: (s: State) => boolean;
}

const gears = (s: State) => s.design.parts.filter((p) => p.kind === 'gear').length;

/** The first pair of gears, in five pointers on the real screen. */
const STEPS: Pointer[] = [
  {
    ...{ at: '[data-tour="gear spur"]', title: 'Pick a gear' },
    text: 'Spur is the plain kind. A click picks it up.',
    done: (s) => s.tool === 'gear',
  },
  {
    ...{ at: '.plan-place', side: 'inside', title: 'Put it on the drawing' },
    text: 'Click in the middle of this sheet.',
    done: (s) => gears(s) > 0,
  },
  {
    ...{ at: '.plan-place', side: 'inside', title: 'Add one that meshes' },
    text: 'Move beside the first gear. When the note below says “Meshes with”, click.',
    done: (s) => analyse(s.design).train.contacts.some((c) => !c.fault),
  },
  {
    ...{ at: '[data-tour="run"]', title: 'Run it' },
    text: 'Nothing drives them yet, so the app turns the first gear by hand.',
    done: (s) => s.running,
  },
  {
    ...{ at: '.properties', side: 'left', title: 'Make it yours' },
    text: 'Click a gear to change its teeth here. Undo takes back every step. Words with dots below them are explained when you point at them.',
  },
];

/** Shows how the first gears are made, for whoever wants that. It never covers what has to be clicked. */
export function Tour() {
  const store = useStore();
  const { tour, toured, finder, set } = usePanels();
  const empty = store.design.arbors.length + store.design.plates.length === 0;
  const step = tour === null ? undefined : STEPS[tour];
  const passed = step?.done?.(store) ?? false;
  const last = tour === STEPS.length - 1;
  const end = () => set({ tour: null, toured: true });

  useEffect(() => {
    if (!passed || tour === null) return;
    set({ tour: tour + 1 });
    // With the pair complete the tool is put down, so that a click selects again.
    if (STEPS[tour + 1]?.at.includes('run')) useStore.getState().set({ tool: 'select' });
  }, [passed, tour, set]);

  const box = useBox(step?.at);
  if (!step) {
    if (toured || finder || !empty || store.tool !== 'select') return null;
    return (
      <div className="offer">
        <span>New here?</span>
        <button type="button" className="act" onClick={() => set({ tour: 0 })}>
          Show me how
        </button>
        <button type="button" className="link" onClick={() => set({ toured: true })}>
          No, thanks
        </button>
      </div>
    );
  }
  if (!box) return null;
  // In a narrow window the switches above the drawing take two lines.
  const under = box.width < 380 ? 96 : 70;
  const place = step.side
    ? { left: step.side === 'left' ? box.left - 276 : box.left + 40, top: box.top + under }
    : { left: Math.max(8, Math.min(window.innerWidth - 268, box.left - 20)), top: box.bottom + 12 };
  const room = step.side ? 0 : 3;
  const ring = {
    ...{ left: box.left - room, top: box.top - room },
    ...{ width: box.width + room * 2, height: box.height + room * 2 },
  };
  return (
    <>
      <div className="ring" style={ring} />
      <div className="pointer" role="status" style={place}>
        <small>
          {(tour ?? 0) + 1} of {STEPS.length}
        </small>
        <b>{step.title}</b>
        <p>{step.text}</p>
        <div>
          {last ? (
            <button type="button" className="main" onClick={end}>
              Done
            </button>
          ) : (
            <>
              <button type="button" className="link" onClick={end}>
                Leave
              </button>
              <button type="button" className="link" onClick={() => set({ tour: (tour ?? 0) + 1 })}>
                Skip this one
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** Where something is on screen, kept up to date while the window changes. */
function useBox(selector: string | undefined): DOMRect | null {
  const [box, setBox] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!selector) return setBox(null);
    let frame = 0;
    const look = () => {
      const now = document.querySelector(selector)?.getBoundingClientRect() ?? null;
      setBox((was) =>
        was && now && was.left === now.left && was.top === now.top && was.width === now.width ? was : now,
      );
      frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [selector]);
  return box;
}

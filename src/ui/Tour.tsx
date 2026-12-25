import { useEffect, useState } from 'react';
import { analyse } from '../state/analysis';
import { usePanels } from '../state/panels';
import { useStore } from '../state/store';

type State = ReturnType<typeof useStore.getState>;

interface Pointer {
  /** What on screen it points at. */
  at: string;
  /** Where the note stands: beside the drawing, to the left of what it points at, or else below it. */
  side?: 'right' | 'left';
  title: string;
  text: string;
  /** Goes on by itself once this is true. */
  done?: (s: State) => boolean;
}

const gears = (s: State) => s.design.parts.filter((p) => p.kind === 'gear').length;

const meshes = (s: State) => analyse(s.design).train.contacts.some((c) => !c.fault);
const motor = (s: State) => s.design.parts.find((p) => p.kind === 'motor');

const RUN: Pointer = {
  ...{ at: '[data-tour="run"]', title: 'Run it' },
  text: 'Everything that is joined starts to turn. The same button stops it.',
  done: (s) => s.running,
};
const OWN: Pointer = {
  ...{ at: '.properties', side: 'left', title: 'Make it yours' },
  text: 'Click a part to change its size and teeth here. Every step you make is kept under History. Words with dots below them are explained when you point at them.',
};
const PICK: Pointer = {
  ...{ at: '[data-tour="gear spur"]', title: 'Pick a gear' },
  text: 'Spur is the plain kind. A click picks it up.',
  done: (s) => s.tool === 'gear',
};

/** A motor that turns two gears, in seven pointers on the real screen. */
const DRIVEN: Pointer[] = [
  {
    ...{ at: '[data-tour="motor"]', title: 'Pick a motor' },
    text: 'It turns everything else. A click picks it up.',
    done: (s) => s.tool === 'motor' || motor(s) !== undefined,
  },
  {
    ...{ at: '.plan-place', side: 'right', title: 'Put the motor on the sheet' },
    text: 'Click in the left half of this sheet.',
    done: (s) => motor(s) !== undefined,
  },
  PICK,
  {
    ...{ at: '.plan-place', side: 'right', title: 'Put the gear on the motor' },
    text: 'Click the motor itself. Both share one axle now, so the motor turns the gear.',
    done: (s) => s.design.parts.some((p) => p.kind === 'gear' && p.arborId === motor(s)?.arborId),
  },
  {
    ...{ at: '.plan-place', side: 'right', title: 'Add a gear beside it' },
    text: 'Point at the edge of the first gear. When the note below says “Meshes with”, click. Teeth that touch pass the turn on.',
    done: meshes,
  },
  RUN,
  OWN,
];

/** The first pair of gears, where a motor is not what usually drives them. */
const PAIR: Pointer[] = [
  PICK,
  {
    ...{ at: '.plan-place', side: 'right', title: 'Put it on the drawing' },
    text: 'Click in the middle of this sheet.',
    done: (s) => gears(s) > 0,
  },
  {
    ...{ at: '.plan-place', side: 'right', title: 'Add one that meshes' },
    text: 'Point at the edge of the first gear. When the note below says “Meshes with”, click. Teeth that touch pass the turn on.',
    done: meshes,
  },
  { ...RUN, text: 'Nothing drives them yet, so the app turns the first gear by hand.' },
  OWN,
];

/** Shows how the first gears are made, for whoever wants that. It never covers what has to be clicked. */
export function Tour() {
  const store = useStore();
  const { tour, set } = usePanels();
  const STEPS = store.design.kind === 'machine' ? DRIVEN : PAIR;
  const step = tour === null ? undefined : STEPS[tour];
  const passed = step?.done?.(store) ?? false;
  const last = tour === STEPS.length - 1;
  const end = () => set({ tour: null });

  useEffect(() => {
    if (!passed || tour === null) return;
    set({ tour: tour + 1 });
    // With the pair complete the tool is put down, so that a click selects again.
    if (STEPS[tour + 1]?.at.includes('run')) useStore.getState().set({ tool: 'select' });
  }, [passed, tour, set, STEPS]);

  const box = useBox(step?.at);
  if (!step || !box) return null;
  // In a narrow window the switches above the drawing take two lines.
  const under = box.width < 380 ? 96 : 70;
  // Beside the drawing, so that nothing on it is covered, as long as another view stands there.
  const beside = box.right + 276 < window.innerWidth ? box.right + 12 : box.left + 40;
  const place = step.side
    ? { left: step.side === 'left' ? box.left - 276 : beside, top: box.top + under }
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

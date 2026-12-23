import type { Drivetrain } from '../engine/drivetrain';
import { useStore } from '../state/store';
import { analyse, useAnalysis } from '../state/useTrain';
import { type Step, tourOf } from './guide';
import { Icon } from './Icon';

function show(step: Step, index: number) {
  const { camera, set } = useStore.getState();
  set({
    tour: index,
    selected: step.part,
    explode: step.explode ?? 0,
    look: step.look ?? 'solid',
    pace: step.pace ?? 1,
    slowdown: step.slowdown ?? 120,
    camera: step.view ? { preset: step.view } : camera,
    running: true,
    slice: 0,
    wide: false,
  });
}

export function startTour(train: Drivetrain) {
  const { pace, slowdown, set } = useStore.getState();
  set({ before: { pace, slowdown } });
  const [first] = tourOf(train);
  if (first) show(first, 0);
}

export function moveTour(by: 1 | -1) {
  const { tour, machine } = useStore.getState();
  const steps = tourOf(analyse(machine).train);
  const next = (tour ?? 0) + by;
  const step = steps[next];
  if (step) show(step, next);
  else if (by > 0) endTour();
}

export function endTour() {
  const { select, set } = useStore.getState();
  select(null);
  set({ camera: { preset: 'overview' } });
}

/** Steps through how a machine works. The camera, the speed and the model follow the text. */
export function Tour() {
  const { train } = useAnalysis();
  const index = useStore((s) => s.tour) ?? 0;
  const steps = tourOf(train);
  const step = steps[index];
  if (!step) return null;
  return (
    <aside className="inspector card tour" aria-label="How it works" data-part="true">
      <header>
        <p>
          Step {index + 1} of {steps.length}
        </p>
        <button type="button" className="round" aria-label="End the tour" onClick={endTour}>
          <Icon name="close" />
        </button>
      </header>
      <div aria-live="polite">
        <h2>{step.title}</h2>
        <p className="about">{step.text}</p>
      </div>
      <div className="steps" aria-hidden="true">
        {steps.map((s, i) => (
          <i key={s.title} data-done={i <= index} />
        ))}
      </div>
      <div className="turnpage">
        <button type="button" disabled={index === 0} onClick={() => moveTour(-1)}>
          Back
        </button>
        <button type="button" className="main" onClick={() => moveTour(1)}>
          {index === steps.length - 1 ? 'Finish' : 'Next'}
        </button>
      </div>
    </aside>
  );
}

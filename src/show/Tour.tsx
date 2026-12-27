import { Back } from '../first/ui/Back';
import { analyse } from '../state/analysis';
import { lookAt, useShow } from '../state/show';
import { useStore } from '../state/store';
import { type Step, tourOf } from './story';

const steps = (): Step[] => {
  const { design } = useStore.getState();
  return tourOf(design, analyse(design).train);
};

function go(step: Step, index: number) {
  const { set, angle } = useStore.getState();
  useShow.setState({ tour: index, wide: false, xray: step.xray ?? false });
  set({
    ...{ selection: step.part ? [step.part] : [], explode: step.explode ?? 0, cut: null, running: true },
    // The last step shows all of it again.
    angle: step.part ? angle : { to: 'free' },
  });
}

export function startTour() {
  const [first] = steps();
  if (first) go(first, 0);
}

export function moveTour(by: 1 | -1) {
  const next = (useShow.getState().tour ?? 0) + by;
  const step = steps()[next];
  if (step) go(step, next);
  else if (by > 0) endTour();
}

export function endTour() {
  lookAt(null);
  useStore.getState().set({ explode: 0, angle: { to: 'free' } });
}

/** Steps through how a machine works. The camera and the model follow the text. */
export function Tour() {
  const index = useShow((s) => s.tour) ?? 0;
  const all = steps();
  const step = all[index];
  if (!step) return null;
  return (
    <aside className="inspector card tour" aria-label="How it works" data-part="true">
      <Back label="Leave the tour" onClick={endTour} />
      <header>
        <p>
          Step {index + 1} of {all.length}
        </p>
      </header>
      <div aria-live="polite">
        <h2>{step.title}</h2>
        <p className="about">{step.text}</p>
      </div>
      <div className="steps" aria-hidden="true">
        {all.map((s, i) => (
          <i key={s.title} data-done={i <= index} />
        ))}
      </div>
      <div className="turnpage">
        <button type="button" disabled={index === 0} onClick={() => moveTour(-1)}>
          Previous
        </button>
        <button type="button" className="main" onClick={() => moveTour(1)}>
          {index === all.length - 1 ? 'Finish' : 'Next'}
        </button>
      </div>
    </aside>
  );
}

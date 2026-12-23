import { mend } from '../state/build';
import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { Icon } from './Icon';
import { nextStep } from './nextStep';

/** Bottom bar while building: history, the next step, and the way to run it. */
export function DesignDock() {
  const { machine, past, future, undo, redo, set, edit } = useStore();
  const { issues, train } = useAnalysis();
  const step = nextStep(train, issues);
  const { action } = step;
  const errors = issues.filter((i) => i.level === 'error');
  const loose = issues.filter((i) => i.level === 'note' && i.text.startsWith('Nothing drives'));

  const help = () => {
    if (!action) return;
    const next = action.apply?.(machine);
    if (next) edit(next, null);
    else if (action.apply || !mend(machine)) set({ notice: action.otherwise });
  };

  return (
    <section className="design-dock" aria-label="Build tools">
      <div className="history">
        <button type="button" disabled={past.length === 0} onClick={undo}>
          Undo
        </button>
        <button type="button" disabled={future.length === 0} onClick={redo}>
          Redo
        </button>
      </div>
      <div className="next" data-fault={errors.length > 0}>
        <div>
          <h3 role="status">{step.title}</h3>
          {step.text && <p>{step.text}</p>}
          <ul>
            {[...errors, ...loose].slice(0, 2).map((i) => (
              <li key={i.text}>
                <button type="button" onClick={() => set({ selected: i.parts[0] ?? null })}>
                  {i.text}
                </button>
              </li>
            ))}
          </ul>
        </div>
        {action && (
          <button type="button" className={errors.length > 0 ? 'help fix' : 'help'} onClick={help}>
            {action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        className="main go"
        data-ready={step.ready}
        onClick={() =>
          set({ mode: 'run', running: true, selected: null, slice: 0, camera: { preset: 'overview' } })
        }
      >
        <Icon name="play" />
        Run it
      </button>
    </section>
  );
}

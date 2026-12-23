import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { SeparateLayers } from './Slider';

/** Bottom bar in design mode: history, faults and a look between the layers. */
export function DesignDock() {
  const { past, future, undo, redo, set } = useStore();
  const { issues } = useAnalysis();
  const errors = issues.filter((i) => i.level === 'error');
  const listed = [...errors, ...issues.filter((i) => i.level === 'note')];

  return (
    <section className="design-dock" aria-label="Design tools">
      <div className="history">
        <button type="button" disabled={past.length === 0} onClick={undo}>
          Undo
        </button>
        <button type="button" disabled={future.length === 0} onClick={redo}>
          Redo
        </button>
      </div>
      <div className="checks">
        <h3 data-ok={errors.length === 0}>
          {errors.length === 0
            ? 'Ready to run'
            : `${errors.length} ${errors.length === 1 ? 'problem' : 'problems'} to fix`}
        </h3>
        <ul>
          {listed.map((i) => (
            <li key={i.text} data-level={i.level}>
              {i.parts[0] ? (
                <button type="button" onClick={() => set({ selected: i.parts[0] ?? null })}>
                  {i.text}
                </button>
              ) : (
                i.text
              )}
            </li>
          ))}
          {listed.length === 0 && <li>Every gear meshes and nothing collides.</li>}
        </ul>
      </div>
      <SeparateLayers />
    </section>
  );
}

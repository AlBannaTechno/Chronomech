import { partsOf } from '../engine/machine';
import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';

export function PartsList() {
  const { machine, selected, set } = useStore();
  const { issues } = useAnalysis();
  const faulty = new Set(issues.filter((i) => i.level === 'error').flatMap((i) => i.parts));
  return (
    <nav className="parts" aria-label="Parts">
      <p aria-hidden="true">
        <span>Part</span>
        <span>Teeth</span>
      </p>
      <ol>
        {partsOf(machine).map((part, i) => (
          <li key={part.id}>
            <button
              type="button"
              aria-pressed={selected === part.id}
              data-fault={faulty.has(part.id)}
              onClick={() => set({ selected: selected === part.id ? null : part.id })}
            >
              <span className="number">{i + 1}</span>
              <span className="label">{part.label}</span>
              {part.teeth && (
                <span className="count">
                  {part.teeth}
                  <span className="sr"> teeth</span>
                </span>
              )}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

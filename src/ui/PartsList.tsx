import { partsOf } from '../engine/machine';
import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { partColor } from './partColor';

export function PartsList() {
  const { machine, selected, hovered, set, select } = useStore();
  const { train, issues } = useAnalysis();
  const faulty = new Set(issues.filter((i) => i.level === 'error').flatMap((i) => i.parts));
  return (
    <nav className="parts" aria-label="Parts">
      <p aria-hidden="true">
        <span>Part</span>
        <span>Teeth</span>
      </p>
      <ol className="scroll">
        {partsOf(machine).map((part) => (
          <li key={part.id}>
            <button
              type="button"
              aria-pressed={selected === part.id}
              data-fault={faulty.has(part.id)}
              data-hovered={hovered === part.id}
              onPointerEnter={() => set({ hovered: part.id })}
              onPointerLeave={() => set({ hovered: null })}
              onClick={() => select(selected === part.id ? null : part.id)}
            >
              <i style={{ background: partColor(train, part.id) }} />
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

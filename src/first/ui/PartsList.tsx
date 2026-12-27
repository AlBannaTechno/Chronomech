import { partsOf } from '../engine/machine';
import { useStore } from '../store';
import { useTrain } from '../train';
import { partColor } from './partColor';

export function PartsList() {
  const { machine, selected, hovered, set, select } = useStore();
  const train = useTrain();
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

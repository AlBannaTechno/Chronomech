import { type Machine, partsOf } from '../engine/machine';
import { useStore } from '../state/store';

export function PartsList({ machine }: { machine: Machine }) {
  const { selected, set } = useStore();
  const teeth = new Map(machine.gears.map((g) => [g.id, g.teeth]));
  return (
    <nav className="parts" aria-label="Parts">
      <ol>
        {partsOf(machine).map((part, i) => (
          <li key={part.id}>
            <button
              type="button"
              aria-pressed={selected === part.id}
              onClick={() => set({ selected: selected === part.id ? null : part.id })}
            >
              <span className="number">{i + 1}</span>
              {part.label}
              {teeth.has(part.id) && (
                <span className="count">
                  {teeth.get(part.id)}
                  <span className="sr"> teeth</span>
                </span>
              )}
            </button>
          </li>
        ))}
      </ol>
      <p>Numbers on the right are tooth counts.</p>
    </nav>
  );
}

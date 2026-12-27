import { isGear, type Part } from '../engine/design';
import { partsInOrder } from '../engine/spine';
import { analyse } from '../state/analysis';
import { lookAt, tintOf } from '../state/show';
import { useStore } from '../state/store';

const teethOf = (part: Part) => (isGear(part) ? part.teeth : null);

/** All parts in the order in which the power reaches them. */
export function Parts() {
  const { design, selection, hovered, set } = useStore();
  const { train } = analyse(design);
  const tint = tintOf(design);
  const [selected] = selection;
  return (
    <nav className="parts" aria-label="Parts">
      <p aria-hidden="true">
        <span>Part</span>
        <span>Teeth</span>
      </p>
      <ol className="scroll">
        {partsInOrder(design, train).map((part) => (
          <li key={part.id}>
            <button
              type="button"
              aria-pressed={selected === part.id}
              data-hovered={hovered === part.id}
              onPointerEnter={() => set({ hovered: part.id })}
              onPointerLeave={() => set({ hovered: null })}
              onClick={() => lookAt(selected === part.id ? null : part.id)}
            >
              <i style={{ background: tint(part.id) ?? undefined }} />
              <span className="label">{part.name}</span>
              {teethOf(part) !== null && (
                <span className="count">
                  {teethOf(part)}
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

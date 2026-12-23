import { useStore } from '../state/store';
import { Icon } from './Icon';
import { toolsFor } from './tools';

/** Everything that can be put on the drawing. */
export function Ribbon() {
  const { design, tool, gear, snap, follow, pick, set } = useStore();
  return (
    <nav className="ribbon" aria-label="Tools">
      {toolsFor(design.kind).map((group) => (
        <fieldset key={group.name}>
          <legend>{group.name}</legend>
          {group.tools.map((t) => (
            <button
              type="button"
              key={t.label}
              title={t.text}
              aria-pressed={tool === t.tool && (!t.type || gear.type === t.type)}
              onClick={() => pick(t.tool, t.type)}
            >
              <Icon name={design.kind === 'clock' && t.icon === 'balance' ? 'pendulum' : t.icon} />
              {t.label}
            </button>
          ))}
        </fieldset>
      ))}
      <fieldset>
        <legend>While moving</legend>
        <button
          type="button"
          title="Stop at grid lines, at round angles and in line with other arbors"
          aria-pressed={snap}
          onClick={() => set({ snap: !snap })}
        >
          <Icon name="snap" />
          Snap
        </button>
        <button
          type="button"
          title="An arbor takes along everything that it drives"
          aria-pressed={follow}
          onClick={() => set({ follow: !follow })}
        >
          <Icon name="follow" />
          Train follows
        </button>
      </fieldset>
    </nav>
  );
}

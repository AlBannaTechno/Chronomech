import { useEffect } from 'react';
import { usePanels } from '../state/panels';
import { useStore } from '../state/store';
import { explained } from './Hint';
import { Icon } from './Icon';
import { keyOf, type Shelf, type ToolEntry, toolsFor } from './tools';

/** Shelves that stand together on the toolbar, under one name. */
const TOGETHER: { name: string; shelves: Shelf[] }[] = [
  { name: 'Edit', shelves: ['Edit'] },
  { name: 'Frame', shelves: ['Frame'] },
  { name: 'Arbors and gears', shelves: ['Arbors and gears', 'Links and couplings', 'Special motions'] },
  { name: 'Power and output', shelves: ['Power', 'Timekeeping', 'Dial and displays', 'Output'] },
];

/** The parts that are used most for this kind of drawing, and the way to all the others. */
export function Ribbon() {
  const { design, tool, gear, snap, follow, set } = useStore();
  const { recent, sheet, finder, set: open, use } = usePanels();
  const tools = toolsFor(design.kind);
  const usual = tools.filter((t) => t.usual?.includes(design.kind));
  const later = (recent[design.kind] ?? [])
    .map((key) => tools.find((t) => keyOf(t) === key))
    .filter((t): t is ToolEntry => t !== undefined);

  // However a part was picked, it stays at hand from then on.
  const current = tool === 'gear' ? keyOf({ tool, type: gear.type }) : tool;
  const extra = !usual.some((t) => keyOf(t) === current);
  useEffect(() => {
    if (extra) use(design.kind, current);
  }, [extra, current, design.kind, use]);

  return (
    <nav className="ribbon" aria-label="Tools">
      {TOGETHER.map((group) => {
        const own = usual.filter((t) => group.shelves.includes(t.shelf));
        return own.length === 0 ? null : (
          <fieldset key={group.name}>
            <legend>{group.name}</legend>
            {own.map((t) => (
              <Tool key={keyOf(t)} entry={t} />
            ))}
          </fieldset>
        );
      })}
      <fieldset>
        <legend>{later.length > 0 ? 'Used lately' : 'More'}</legend>
        <span className="lately">
          {later.map((t) => (
            <Tool key={keyOf(t)} entry={t} />
          ))}
        </span>
        <button
          type="button"
          data-tour="library"
          title="Every tool there is, with a picture that moves and what it is for"
          aria-expanded={sheet === 'library'}
          aria-pressed={sheet === 'library'}
          onClick={() => open({ sheet: sheet === 'library' ? null : 'library' })}
        >
          <Icon name="library" />
          All tools
        </button>
      </fieldset>
      <fieldset>
        <legend>Help</legend>
        <button
          type="button"
          title="Say how fast it should turn, and get gears that do it"
          aria-pressed={finder}
          onClick={() => open({ finder: !finder })}
        >
          <Icon name="finder" />
          Find gears
        </button>
      </fieldset>
      <fieldset className="quiet-names">
        <legend>While moving</legend>
        <button
          type="button"
          aria-label="Snap"
          title="Snap: stop at grid lines, at round angles and in line with other arbors"
          aria-pressed={snap}
          onClick={() => set({ snap: !snap })}
        >
          <Icon name="snap" />
          <span>Snap</span>
        </button>
        <button
          type="button"
          aria-label="Train follows"
          title="Train follows: an arbor takes along everything that it drives"
          aria-pressed={follow}
          onClick={() => set({ follow: !follow })}
        >
          <Icon name="follow" />
          <span>Train follows</span>
        </button>
      </fieldset>
    </nav>
  );
}

function Tool({ entry: t }: { entry: ToolEntry }) {
  const { design, tool, gear, pick } = useStore();
  const touring = usePanels((s) => s.tour !== null);
  return (
    <button
      type="button"
      {...(touring ? {} : explained({ tool: t }, 600))}
      data-tour={keyOf(t)}
      aria-pressed={tool === t.tool && (!t.type || gear.type === t.type)}
      onClick={() => pick(t.tool, t.type)}
    >
      <Icon name={design.kind !== 'watch' && t.icon === 'balance' ? 'pendulum' : t.icon} />
      {t.label}
    </button>
  );
}

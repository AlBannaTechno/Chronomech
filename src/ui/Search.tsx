import { useEffect, useRef, useState } from 'react';
import type { Design } from '../engine/design';
import { usePanels } from '../state/panels';
import { useStore } from '../state/store';
import { commands } from './commands';
import { Icon, type IconName } from './Icon';
import { type Findable, search } from './search';
import { toolsFor } from './tools';

interface Hit extends Findable {
  key: string;
  icon: IconName;
  note: string;
  run: () => void;
}

const ICONS = {
  ...{ motor: 'motor', spring: 'wind', weight: 'weight', brake: 'load', escapement: 'balance' },
  ...{ hand: 'hands', planetary: 'planetary' },
} as Record<string, IconName>;

/** Everything on the drawing that has a name. */
function things(design: Design): Hit[] {
  const { set } = useStore.getState();
  const hit = (p: { id: string; name: string }, icon: IconName, words: string): Hit => ({
    ...{ key: p.id, label: p.name, icon, words, note: 'On this drawing' },
    run: () => set({ selection: [p.id], tool: 'select' }),
  });
  return [
    ...design.parts.map((p) =>
      hit(p, p.kind === 'gear' ? p.type : (ICONS[p.kind] ?? 'spur'), p.kind === 'gear' ? 'gear' : p.kind),
    ),
    ...design.arbors.map((a) => hit(a, 'arbor', 'shaft axle')),
    ...design.plates.map((p) => hit(p, p.role === 'bridge' ? 'bridge' : 'plate', 'frame')),
    ...design.groups.map((g) => hit(g, 'group', 'group')),
  ];
}

const LIMIT = 9;

/** One field that finds parts to add, things on the drawing, and everything the app can do. */
export function Search() {
  const { design, pick } = useStore();
  const { set } = usePanels();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const close = () => set({ sheet: null });

  const all: Hit[] = [
    ...commands().map((c) => ({ ...c, key: c.label, note: c.keys ?? '' })),
    ...toolsFor(design.kind).map(
      (t): Hit => ({
        ...{ key: `${t.tool} ${t.type}`, label: t.label, text: t.text, icon: t.icon, note: 'Add a part' },
        ...(t.words ? { words: t.words } : {}),
        run: () => pick(t.tool, t.type),
      }),
    ),
    ...things(design),
  ];
  const found = search(all, query).slice(0, LIMIT);
  const take = (hit?: Hit) => {
    if (!hit) return;
    close();
    hit.run();
  };
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  return (
    <div className="over">
      <button type="button" className="away" tabIndex={-1} aria-label="Close the search" onClick={close} />
      <search className="finding">
        <label className="seek">
          <Icon name="search" />
          <input
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="found"
            aria-activedescendant={found[at] ? `found-${at}` : undefined}
            ref={(e) => e?.focus()}
            aria-label="Search"
            placeholder="Find a part, a command, or something on the drawing"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              const way = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
              if (way) setAt((at + way + found.length) % Math.max(1, found.length));
              else if (e.key === 'Enter') take(found[at]);
              else if (e.key === 'Escape') close();
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
          />
        </label>
        <div id="found" role="listbox" aria-label="Found" ref={list}>
          {found.map((hit, i) => (
            <div
              key={hit.key}
              id={`found-${i}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === at}
              onPointerMove={() => setAt(i)}
              onPointerDown={(e) => {
                e.preventDefault();
                take(hit);
              }}
            >
              <Icon name={hit.icon} />
              <span>{hit.label}</span>
              <small>{hit.note}</small>
            </div>
          ))}
        </div>
        {found.length === 0 && <p className="none">Nothing goes by that name.</p>}
      </search>
    </div>
  );
}

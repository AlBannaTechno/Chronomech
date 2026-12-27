import { useEffect, useRef, useState } from 'react';
import { type Design, KITS, type Kind } from '../engine/design';
import { EXAMPLES } from '../engine/examples';
import { useFirst } from '../state/first';
import { usePanels } from '../state/panels';
import { openExample, playAll } from '../state/player';
import { useStore } from '../state/store';
import { commands } from './commands';
import { Explained } from './Hint';
import { Icon, type IconName } from './Icon';
import { type Findable, search } from './searching';
import { keyOf, madeBy, onlyFor, TOOLS, type ToolEntry } from './tools';
import { MEANINGS } from './words/parts';
import { TERMS } from './words/terms';

interface Hit extends Findable {
  key: string;
  icon: IconName;
  note: string;
  /** Its key among the explanations. */
  explained?: string | undefined;
  /** What a click does. Something that is only explained has none. */
  run?: () => void;
}

const ICONS = {
  ...{ motor: 'motor', spring: 'wind', weight: 'weight', brake: 'load', escapement: 'balance' },
  ...{ hand: 'hands', planetary: 'planetary' },
} as Record<string, IconName>;

/** Everything on the drawing that has a name. */
function things(design: Design): Hit[] {
  const { set } = useStore.getState();
  const hit = (p: { id: string; name: string }, icon: IconName, words: string): Hit => ({
    ...{ key: p.id, label: p.name, icon, words, note: 'On this drawing', explained: madeBy(design, p.id) },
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

const terms = (): Hit[] =>
  TERMS.map((t) => ({ ...t, key: `word ${t.label}`, icon: 'word', note: 'What it means' }));

function toolHit(t: ToolEntry, kind: Kind | null): Hit {
  const { what = '', does = '', seen = '' } = MEANINGS[keyOf(t)] ?? {};
  const usable = kind !== null && (!t.kinds || t.kinds.includes(kind));
  return {
    ...{ key: `tool ${keyOf(t)}`, label: t.name ?? t.label, icon: t.icon, explained: keyOf(t) },
    ...{ text: `${t.text} ${what} ${does} ${seen}`, ...(t.words ? { words: t.words } : {}) },
    note: usable ? 'Use this tool' : kind === null ? 'What it is' : onlyFor(t),
    ...(usable ? { run: () => useStore.getState().pick(t.tool, t.type) } : {}),
  };
}

/** What the start screen has to offer. */
function starters(): Hit[] {
  const { begin } = useStore.getState();
  return [
    ...(Object.keys(KITS) as Kind[]).map(
      (kind): Hit => ({
        ...{ key: `new ${kind}`, label: `Empty ${KITS[kind].label.toLowerCase()}`, icon: 'plus' },
        ...{ words: 'new blank start begin create design drawing', note: 'Start it', run: () => begin(kind) },
      }),
    ),
    ...EXAMPLES.map(
      (e): Hit => ({
        ...{ key: `example ${e.id}`, label: e.design.name, text: e.text, icon: 'finder', note: 'Example' },
        run: () => (e.first ? useFirst.setState({ shown: e.first.id }) : openExample(e)),
      }),
    ),
    {
      ...{ key: 'play all', label: 'See how every example is built', icon: 'play', note: 'Play' },
      ...{ words: 'play all examples history film watch learn', run: playAll },
    },
  ];
}

const LIMIT = 9;
/** What the search offers before anything is typed. */
const FIRST = ['Run', 'Find gears for a ratio', 'New empty design', 'Show me how'];

/** Looks like a field, and opens the search. */
export function Finding() {
  const start = useStore((s) => s.start);
  const set = usePanels((s) => s.set);
  return (
    <button
      type="button"
      className="finder-field"
      title="Press / to search from anywhere"
      onClick={() => set({ sheet: 'search' })}
    >
      <Icon name="search" />
      <span>
        Find<i> {start ? 'an example or a word' : 'a tool or a word'}</i>
      </span>
      <kbd>/</kbd>
    </button>
  );
}

/** One field that finds tools, words, things on the drawing, and everything the app can do. */
export function Search() {
  const { design, start } = useStore();
  const { set } = usePanels();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const close = () => set({ sheet: null });

  const kind = start ? null : design.kind;
  const all: Hit[] = [
    ...(start
      ? starters()
      : commands().map((c): Hit => ({ ...c, key: `do ${c.label}`, note: c.keys ?? 'Do it' }))),
    ...TOOLS.map((t) => toolHit(t, kind)),
    ...terms(),
    ...(start ? [] : things(design)),
  ];
  const usual = TOOLS.filter((t) => t.shelf !== 'Edit' && t.usual?.includes(design.kind)).slice(0, 5);
  const first = start
    ? all
    : [...usual.map((t) => toolHit(t, kind)), ...all.filter((h) => FIRST.includes(h.label))];
  // What this drawing has no use for comes last.
  const later = (h: Hit) => Number(!start && h.explained !== undefined && !h.run);
  const matches = query.trim() ? search(all, query).sort((a, b) => later(a) - later(b)) : first;
  const found = matches.slice(0, LIMIT);
  const hit = found[at];
  const take = (chosen?: Hit) => {
    if (!chosen?.run) return;
    close();
    chosen.run();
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
            aria-activedescendant={hit ? `found-${at}` : undefined}
            ref={(e) => e?.focus()}
            aria-label="Search"
            placeholder={
              start
                ? 'Find an example, a part, or what a word means'
                : 'Find a tool, a word, or something on the drawing'
            }
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              const way = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
              if (way) setAt((at + way + found.length) % Math.max(1, found.length));
              else if (e.key === 'Enter') take(hit);
              else if (e.key === 'Escape') close();
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
          />
        </label>
        <div className="hits">
          <div id="found" role="listbox" aria-label="Found" ref={list}>
            {found.map((h, i) => (
              <div
                key={h.key}
                id={`found-${i}`}
                role="option"
                tabIndex={-1}
                aria-selected={i === at}
                onPointerMove={() => setAt(i)}
                onPointerDown={(e) => {
                  e.preventDefault();
                  take(h);
                }}
              >
                <Icon name={h.icon} />
                <span>{h.label}</span>
                <small>{h.note}</small>
              </div>
            ))}
            {found.length === 0 && (
              <p className="none">Nothing goes by that name. Try another word, such as shaft or slow.</p>
            )}
          </div>
          {hit && (
            <aside className="about scroll" aria-live="polite">
              {hit.explained ? (
                <Explained of={hit.explained} title={<h2>{hit.label}</h2>} />
              ) : (
                <div className="explained">
                  <h2>{hit.label}</h2>
                  {hit.text && <p>{hit.text}</p>}
                </div>
              )}
            </aside>
          )}
        </div>
        {!start && (
          <button type="button" className="link all" onClick={() => set({ sheet: 'library' })}>
            See all tools and words
          </button>
        )}
      </search>
    </div>
  );
}

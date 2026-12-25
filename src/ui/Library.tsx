import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { usePanels } from '../state/panels';
import { useStore } from '../state/store';
import { Icon } from './Icon';
import { search } from './search';
import { keyOf, shelvesOf, type ToolEntry, toolsFor } from './tools';

/** Moves the focus through the buttons of a list as they lie on screen. */
function step(e: KeyboardEvent<HTMLElement>) {
  const buttons = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-card]')];
  const now = buttons.indexOf(document.activeElement as HTMLElement);
  const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
  if (!way) return;
  const typing = document.activeElement instanceof HTMLInputElement;
  if (typing && way[1] !== 1) return;
  e.preventDefault();
  const from = buttons[now]?.getBoundingClientRect();
  if (!from) {
    buttons[0]?.focus();
    return;
  }
  if (way[0]) {
    buttons[now + (way[0] as number)]?.focus();
    return;
  }
  // The nearest one in the next row up or down.
  const down = way[1] as number;
  const rows = buttons
    .map((b) => ({ b, box: b.getBoundingClientRect() }))
    .filter(({ box }) => (box.top - from.top) * down > 4)
    .sort(
      (p, q) =>
        Math.abs(p.box.top - from.top) - Math.abs(q.box.top - from.top) ||
        Math.abs(p.box.left - from.left) - Math.abs(q.box.left - from.left),
    );
  if (rows[0]) rows[0].b.focus();
  else if (down < 0) e.currentTarget.querySelector('input')?.focus();
}

/** All parts by shelf, each with a small drawing and one line on what it is for. */
export function Library() {
  const { design, pick } = useStore();
  const { set } = usePanels();
  const [query, setQuery] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const close = () => set({ sheet: null });
  const all = toolsFor(design.kind).filter((t) => t.shelf !== 'Edit');
  const found = search(all, query);
  const shelves = query ? [{ name: 'Found', tools: found }] : shelvesOf(all);
  const take = (t: ToolEntry) => {
    pick(t.tool, t.type);
    close();
  };
  // A new search starts at the top again.
  useEffect(() => {
    if (query !== undefined) body.current?.scrollTo({ top: 0 });
  }, [query]);

  return (
    <div className="over">
      <button type="button" className="away" tabIndex={-1} aria-label="Close the parts" onClick={close} />
      <section
        className="library"
        role="dialog"
        aria-label="All parts"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            if (query) setQuery('');
            else close();
          } else step(e);
        }}
      >
        <header>
          <h1>Parts</h1>
          <label className="seek">
            <Icon name="search" />
            <input
              type="text"
              // The library is opened to look for something.
              ref={(e) => e?.focus()}
              aria-label="Search the parts"
              placeholder="Search, for example shaft or power"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query && found[0]) take(found[0]);
              }}
            />
          </label>
          <button type="button" className="plain" onClick={close}>
            <Icon name="close" /> Close
          </button>
        </header>
        <div className="shelves">
          {!query && (
            <nav aria-label="Groups">
              {shelves.map((s) => (
                <button
                  type="button"
                  key={s.name}
                  onClick={() =>
                    body.current
                      ?.querySelector(`[data-shelf="${s.name}"]`)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                >
                  {s.name}
                </button>
              ))}
            </nav>
          )}
          <div className="scroll" ref={body}>
            {shelves.map((s) => (
              <section key={s.name} data-shelf={s.name}>
                <h2>{s.name}</h2>
                {s.tools.length === 0 && (
                  <p className="none">No part goes by that name. Try another word, or clear the search.</p>
                )}
                <ul>
                  {s.tools.map((t) => (
                    <li key={keyOf(t)}>
                      <button type="button" data-card onClick={() => take(t)}>
                        <Icon name={design.kind === 'clock' && t.icon === 'balance' ? 'pendulum' : t.icon} />
                        <b>{t.label}</b>
                        <span>{t.text.replace(/ \([A-Z]\)$/, '')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

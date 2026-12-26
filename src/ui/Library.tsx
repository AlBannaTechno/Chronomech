import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { Kind } from '../engine/design';
import { usePanels } from '../state/panels';
import { useStore } from '../state/store';
import { commands } from './commands';
import { Explained } from './Hint';
import { Icon, type IconName } from './Icon';
import { search } from './searching';
import { findTools, keyOf, onlyFor, shelvesOf, TOOLS, type ToolEntry, toolsFor } from './tools';
import { findTerms, TERMS } from './words/terms';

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

/** One entry of the list: a tool, or something else that the app can do. */
interface Card {
  key: string;
  label: string;
  icon: IconName;
  text: string;
  /** Its key among the explanations. */
  explained?: string;
  /** Why it cannot be used on this drawing. */
  not?: string;
  take?: () => void;
}

interface Shelf {
  name: string;
  cards: Card[];
}

const ELSEWHERE = 'On other drawings';
const WORDS = 'Words explained';
/** How long the pointer has to rest on a card, so that it can cross others on its way to the explanation. */
const REST = 110;

const cardOf = (kind: Kind, t: ToolEntry, take?: () => void): Card => ({
  ...{ key: keyOf(t), explained: keyOf(t), label: t.name ?? t.label },
  icon: kind !== 'watch' && t.icon === 'balance' ? 'pendulum' : t.icon,
  text: t.text.replace(/ \([A-Z]\)$/, ''),
  ...(take ? { take } : { not: onlyFor(t) }),
});

/** All tools by shelf, with a moving picture and an explanation of the one that the pointer is on. */
export function Library() {
  const { design, pick, tool, gear } = useStore();
  const { set } = usePanels();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState<Card>();
  const body = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const close = () => set({ sheet: null });

  const { kind } = design;
  const mine = toolsFor(kind);
  const others = TOOLS.filter((t) => !mine.includes(t));
  const usable = (t: ToolEntry) =>
    cardOf(kind, t, () => {
      close();
      pick(t.tool, t.type);
    });
  const more = commands().flatMap((c): Card[] => {
    const { label, icon, text, run } = c;
    if (!text) return [];
    const take = () => {
      close();
      run();
    };
    return [{ key: label, label, icon, text, take }];
  });
  const shelves: Shelf[] = query
    ? [
        { name: 'Found', cards: findTools(mine, query).map(usable) },
        { name: 'Help and checks', cards: search(more, query) },
        { name: ELSEWHERE, cards: findTools(others, query).map((t) => cardOf(kind, t)) },
      ].filter((s) => s.cards.length > 0)
    : [
        ...shelvesOf(mine).map((s) => ({ name: s.name, cards: s.tools.map(usable) })),
        { name: 'Help and checks', cards: more },
        { name: ELSEWHERE, cards: others.map((t) => cardOf(kind, t)) },
      ];
  const terms = query ? findTerms(query) : TERMS;
  const [first] = shelves.flatMap((s) => s.cards);
  const all = shelves.flatMap((s) => s.cards);
  const inHand =
    tool === 'select' ? undefined : keyOf(tool === 'gear' ? { tool, type: gear.type } : { tool });
  const now =
    all.find((c) => c.key === shown?.key) ??
    (query ? undefined : all.find((c) => c.key === inHand || (!inHand && c.key === 'gear spur'))) ??
    first;

  const show = (card: Card, wait: number) => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShown(card), wait);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  // A new search starts at the top again.
  useEffect(() => {
    if (query === undefined) return;
    body.current?.scrollTo({ top: 0 });
    setShown(undefined);
  }, [query]);

  return (
    <div className="over">
      <button type="button" className="away" tabIndex={-1} aria-label="Close the tools" onClick={close} />
      <section
        className="library"
        role="dialog"
        aria-label="All tools"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            if (query) setQuery('');
            else close();
          } else step(e);
        }}
      >
        <header>
          <h1>All tools</h1>
          <label className="seek">
            <Icon name="search" />
            <input
              type="text"
              // The list is opened to look for something.
              ref={(e) => e?.focus()}
              aria-label="Search the tools and words"
              placeholder="Try shaft, bicycle or slow down"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query) first?.take?.();
              }}
            />
          </label>
          <button type="button" className="plain" onClick={close}>
            <Icon name="close" /> Close
          </button>
        </header>
        <div className="shelves">
          {!query && (
            <nav className="scroll" aria-label="Groups">
              {[...shelves.map((s) => s.name), WORDS].map((name) => (
                <button
                  type="button"
                  key={name}
                  onClick={() =>
                    body.current
                      ?.querySelector(`[data-shelf="${name}"]`)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                >
                  {name}
                </button>
              ))}
            </nav>
          )}
          <div className="cards scroll" ref={body}>
            {query && all.length + terms.length === 0 && (
              <p className="none empty">Nothing goes by that name. Try another word, or clear the search.</p>
            )}
            {shelves.map((s) => (
              <section key={s.name} data-shelf={s.name}>
                <h2>{s.name}</h2>
                <ul>
                  {s.cards.map((c) => (
                    <li key={c.key}>
                      <button
                        type="button"
                        data-card
                        data-shown={now?.key === c.key}
                        aria-disabled={c.take === undefined}
                        onPointerEnter={() => show(c, REST)}
                        onPointerLeave={() => clearTimeout(timer.current)}
                        onFocus={() => show(c, 0)}
                        onClick={() => (c.take ? c.take() : show(c, 0))}
                      >
                        <Icon name={c.icon} />
                        <b>{c.label}</b>
                        <span>{c.not ?? c.text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {terms.length > 0 && (
              <section data-shelf={WORDS}>
                <h2>{WORDS}</h2>
                <dl className="terms">
                  {terms.map((t) => (
                    <div key={t.label}>
                      <dt>{t.label}</dt>
                      <dd>{t.text}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>
          {now && (
            <aside className="about scroll" aria-label={`About ${now.label}`}>
              {now.explained ? (
                <Explained of={now.explained} title={<h2>{now.label}</h2>} />
              ) : (
                <div className="explained">
                  <span className="large">
                    <Icon name={now.icon} />
                  </span>
                  <h2>{now.label}</h2>
                  <p>{now.text}</p>
                </div>
              )}
              {now.take ? (
                <button type="button" className="main" onClick={now.take}>
                  {now.explained ? 'Use it' : 'Open it'}
                </button>
              ) : (
                <p className="none">{now.not}. Home starts one.</p>
              )}
            </aside>
          )}
        </div>
      </section>
    </div>
  );
}

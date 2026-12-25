import { type FocusEvent, type PointerEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { Demo } from './Demo';
import type { ToolEntry } from './tools';
import { keyOf } from './tools';
import { MEANINGS } from './words/parts';
import { termFor } from './words/terms';

/** What a note is about: a tool, or a word in a panel. */
export type Subject = { tool: ToolEntry } | { word: string };

interface Hint {
  subject: Subject | null;
  /** Where the thing is that it explains. */
  at: DOMRect | null;
}
const useHint = create<Hint>()(() => ({ subject: null, at: null }));

let timer = 0;
let closed = 0;
/** How long the pointer rests before a note opens. Going on from one note to the next takes no wait. */
const WAIT = 350;

function open(subject: Subject, target: Element, wait: number) {
  clearTimeout(timer);
  const next = performance.now() - closed < 300 || useHint.getState().subject ? 60 : wait;
  timer = window.setTimeout(() => useHint.setState({ subject, at: target.getBoundingClientRect() }), next);
}
export function closeHint() {
  clearTimeout(timer);
  if (useHint.getState().subject) closed = performance.now();
  useHint.setState({ subject: null, at: null });
}

/** What makes a note open beside something while the pointer rests on it. */
export const explained = (subject: Subject, wait = WAIT) => ({
  onPointerEnter: (e: PointerEvent) => e.pointerType !== 'touch' && open(subject, e.currentTarget, wait),
  onPointerLeave: closeHint,
  onPointerDown: closeHint,
  // The keyboard gets there too, but a click that moves the focus does not count.
  onFocus: (e: FocusEvent) =>
    e.currentTarget.matches(':focus-visible') && open(subject, e.currentTarget, wait * 2),
  onBlur: closeHint,
});

/** The name of a line in a panel. A technical one is underlined with dots and has a note. */
export function Known({ children, htmlFor }: { children: string; htmlFor?: string }) {
  const known = termFor(children);
  if (!known) return htmlFor ? <label htmlFor={htmlFor}>{children}</label> : <span>{children}</span>;
  const own = { className: 'known', ...explained({ word: children }) };
  return htmlFor ? (
    <label htmlFor={htmlFor} {...own}>
      {children}
    </label>
  ) : (
    <span {...own}>{children}</span>
  );
}

/** What a tool or part is, with a picture that moves. */
export function Explained({ of, title }: { of: string; title?: ReactNode }) {
  const meaning = MEANINGS[of];
  if (!meaning) return null;
  return (
    <div className="explained">
      <Demo of={of} />
      {title}
      <p>{meaning.what}</p>
      <p>{meaning.does}</p>
      {meaning.seen && (
        <p className="seen">
          <small>Where you know it from</small>
          {meaning.seen}
        </p>
      )}
    </div>
  );
}

/** The note that is open now, if any. It lies beside a panel or below the toolbar, never on what it explains. */
export function Note() {
  const { subject, at } = useHint();
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number }>();
  useLayoutEffect(() => {
    const own = box.current;
    if (!own || !at) return setPlace(undefined);
    const { offsetWidth: w, offsetHeight: h } = own;
    const beside = subject !== null && 'word' in subject;
    const left = beside ? (at.left > w + 24 ? at.left - w - 20 : at.right + 16) : at.left;
    const top = beside ? at.top - 8 : at.bottom + 26;
    setPlace({
      left: Math.max(8, Math.min(window.innerWidth - w - 8, left)),
      top: Math.max(8, Math.min(window.innerHeight - h - 8, top)),
    });
  }, [subject, at]);
  if (!subject) return null;
  const term = 'word' in subject ? termFor(subject.word) : undefined;
  return (
    <div
      className="note"
      role="tooltip"
      ref={box}
      data-of={'tool' in subject ? 'tool' : 'word'}
      style={place ?? { left: 0, top: 0, visibility: 'hidden' }}
    >
      {'tool' in subject ? (
        <Explained of={keyOf(subject.tool)} title={<b>{subject.tool.name ?? subject.tool.label}</b>} />
      ) : (
        <>
          <b>{term?.label}</b>
          <p>{term?.text}</p>
        </>
      )}
    </div>
  );
}

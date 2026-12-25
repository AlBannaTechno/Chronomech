import { useEffect, useMemo, useRef } from 'react';
import { type Change, changeBetween } from '../engine/changes';
import type { Design } from '../engine/design';
import { madeAt } from '../state/steps';
import { useStore } from '../state/store';
import { Icon } from './Icon';

interface Line extends Change {
  /** The version it led to. */
  index: number;
  at: number | null;
}

/** Steps of one kind that follow each other within this time are one line. */
const TOGETHER = 60_000;

const known = new WeakMap<Design, { before: Design; change: Change }>();
/** Two versions never change, so what is between them is worked out once. */
function changeOf(before: Design, after: Design): Change {
  const found = known.get(after);
  if (found?.before === before) return found.change;
  const change = changeBetween(before, after);
  known.set(after, { before, change });
  return change;
}

/** One line for every step, the oldest first. The version that is open always has a line of its own. */
export function linesOf(all: Design[], now: number): Line[] {
  const lines: (Line & { from: number })[] = [];
  all.forEach((design, index) => {
    const before = all[index - 1];
    const at = madeAt(design);
    if (!before) {
      const empty = design.plates.length + design.arbors.length === 0;
      const text = empty ? 'Empty sheet' : design.id ? 'How it was before' : 'The example';
      lines.push({ index, at, from: index, text, key: '' });
      return;
    }
    const { text, key } = changeOf(before, design);
    const last = lines.at(-1);
    const joins =
      last && key !== '' && key === last.key && last.index !== now && (at ?? 0) - (last.at ?? 0) < TOGETHER;
    if (!joins) lines.push({ index, at, from: index - 1, text, key });
    else {
      const whole = changeOf(all[last.from] as Design, design);
      Object.assign(last, { index, at, text: whole.key === key ? whole.text : text });
    }
  });
  return lines;
}

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
/** The time of today's steps, and the day of the others. */
function when(at: number | null): string {
  if (at === null) return '';
  const day = new Date(at);
  return day.toDateString() === new Date().toDateString() ? clock.format(day) : date.format(day);
}

/** Every step made in this design, the last one on top. A click goes there, and back again. */
export function History() {
  const { design, past, future, goTo } = useStore();
  const lines = useMemo(
    () => linesOf([...past, design, ...future], past.length).reverse(),
    [past, design, future],
  );
  const list = useRef<HTMLOListElement>(null);
  const now = past.length;
  useEffect(() => {
    if (now >= 0) list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [now]);
  if (lines.length < 2)
    return (
      <p className="none">Every step you make in this design is listed here. Click one to go back to it.</p>
    );
  return (
    <>
      <p className="none">
        {future.length > 0
          ? 'The grey steps are undone. Click one to have it back. They go away once you change something.'
          : 'Click a step to go back to it.'}
      </p>
      <ol className="history" ref={list}>
        {lines.map((l) => (
          <li key={l.index} data-undone={l.index > now}>
            <button
              type="button"
              aria-current={l.index === now ? 'step' : undefined}
              title={l.text}
              onClick={() => goTo(l.index)}
            >
              <i>{l.index === now && <Icon name="check" />}</i>
              <span>{l.text}</span>
              <small>{when(l.at)}</small>
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

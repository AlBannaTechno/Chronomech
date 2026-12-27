import { useEffect, useMemo, useRef } from 'react';
import type { Change } from '../engine/changes';
import type { Design } from '../engine/design';
import { changeOf, TOGETHER } from '../state/beats';
import { play, showVersion } from '../state/player';
import { madeAt, noteOf, origin } from '../state/steps';
import { useStore } from '../state/store';
import { Icon } from './Icon';
import { PlayThis } from './Player';

interface Line extends Change {
  /** The version it led to. */
  index: number;
  at: number | null;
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
    if (noteOf(design).back) {
      const to = origin(all, index);
      const line = lines.find((l) => l.index >= to);
      lines.push({ index, at, from: index - 1, text: `Back to: ${line?.text}`, key: '' });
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
  const { design, past, future, playing, goTo } = useStore();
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
      {!playing && <PlayThis onPlay={() => play()} />}
      <p className="none">
        {future.length > 0
          ? 'The grey steps came later. Click one to go there. Nothing is lost when you change something here.'
          : 'Click a step to go back to it.'}
      </p>
      <ol className="history" ref={list}>
        {lines.map((l) => (
          <li key={l.index} data-undone={l.index > now}>
            <button
              type="button"
              aria-current={l.index === now ? 'step' : undefined}
              title={l.text}
              onClick={() => (playing ? showVersion(l.index) : goTo(l.index))}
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

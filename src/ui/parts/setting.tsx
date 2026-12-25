import { type PointerEvent, useEffect, useId, useRef, useState } from 'react';
import type { CrownPart, Design, Part } from '../../engine/design';
import { minutesPerTurn } from '../../engine/parts/keyless';
import { motionWork } from '../../engine/setting';
import { simulation } from '../../state/simulation';
import { useStore } from '../../state/store';
import { Known } from '../Hint';
import './setting.css';

const DAY = 86400;
/** Hours and minutes of a moment, as a field for a time wants them. */
const clockText = (seconds: number) => {
  const minutes = Math.floor((((seconds % DAY) + DAY) % DAY) / 60 + 1e-6);
  return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':');
};
const secondsOf = (text: string) => {
  const [h, m] = text.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? ((h as number) * 60 + (m as number)) * 60 : null;
};

/** The time of the day that the hands show. Another one can be typed. */
function HandsShow() {
  const id = useId();
  // The readings come several times a second while anything moves.
  useStore((s) => s.readings);
  const [draft, setDraft] = useState<string | null>(null);
  const time = simulation.time();
  const commit = () => {
    const to = draft === null ? null : secondsOf(draft);
    if (to !== null) simulation.setTime(to);
    setDraft(null);
  };
  return (
    <>
      <div className="field">
        <Known htmlFor={id}>The hands show</Known>
        <span className="entry timed">
          <input
            id={id}
            type="time"
            value={draft ?? (time === null ? '' : clockText(time))}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              if (e.key !== 'Escape') return;
              setDraft(null);
              e.stopPropagation();
            }}
          />
        </span>
      </div>
      <button
        type="button"
        className="link"
        onClick={() => {
          const now = new Date();
          simulation.setTime((now.getHours() * 60 + now.getMinutes()) * 60 + now.getSeconds());
        }}
      >
        Set them to the time now
      </button>
    </>
  );
}

/** Turns of the crown for a pointer that goes this far, px. */
const TURN = 220;
/** Turns in a second while a button is held, and for one short press. */
const HELD = 0.8;
const SHORT = 1 / 12;

/** The crown from the side, to be turned with the pointer, and a button for each way round. */
function Fingers({ crown }: { crown: CrownPart }) {
  const strip = useRef<HTMLButtonElement>(null);
  const from = useRef<number | null>(null);
  // Its ribs move with the crown of the drawings.
  useEffect(
    () =>
      simulation.watch(() => {
        const turned = simulation.motionOf(crown.id).stem ?? 0;
        const way = simulation.crownWay();
        strip.current?.style.setProperty('--turned', `${((turned * way) / (2 * Math.PI)) * TURN}px`);
      }),
    [crown.id],
  );
  const drag = (e: PointerEvent<HTMLButtonElement>) => {
    if (from.current === null) return;
    simulation.turnCrown((e.clientX - from.current) / TURN);
    from.current = e.clientX;
  };
  const done = () => {
    from.current = null;
  };
  return (
    <div className="fingers">
      <Hold label="Back" way={-1} />
      <button
        ref={strip}
        type="button"
        className="ribs"
        aria-label="The crown. Drag it, or use the arrow keys, to turn it."
        title="Drag to turn"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          from.current = e.clientX;
        }}
        onPointerMove={drag}
        onPointerUp={done}
        onPointerCancel={done}
        onKeyDown={(e) => {
          const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
          if (!way) return;
          e.preventDefault();
          simulation.turnCrown(way * SHORT);
        }}
      />
      <Hold label="Ahead" way={1} />
    </div>
  );
}

/** Turns the crown a little with a click, and on and on while it is held. */
function Hold({ label, way }: { label: string; way: 1 | -1 }) {
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const stop = () => clearInterval(timer.current);
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        simulation.turnCrown(way * SHORT);
        const began = performance.now();
        stop();
        timer.current = setInterval(() => {
          if (performance.now() - began > 350) simulation.turnCrown(way * HELD * 0.04);
        }, 40);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      // A key has no pointer.
      onClick={(e) => e.detail === 0 && simulation.turnCrown(way * SHORT)}
    >
      {label}
    </button>
  );
}

/** What turning the crown does now, in words. */
function said(design: Design, crown: CrownPart): string {
  if (!crown.pulled) return 'Pushed in: ahead winds the mainspring. Back, it slips and does nothing.';
  if (!motionWork(design)) return 'There are no hands to set yet.';
  const minutes = Math.round(minutesPerTurn(design, crown.id));
  const date = design.parts.some((p) => p.kind === 'date');
  return `Pulled out: one turn moves the hands by ${minutes} minutes${date ? ', and the date at midnight' : ''}. The wheels of the train keep running.`;
}

/** Winds and sets a watch or clock: in the panel of its crown, of its hands, and of the whole design. */
export function Setting({ design, part }: { design: Design; part?: Part }) {
  const crown = part?.kind === 'crown' ? part : undefined;
  if (part && !crown && !(part.kind === 'hand' && part.shows !== 'second')) return null;
  const hands = motionWork(design) !== null;
  if (!crown && !hands) return null;
  return (
    <section>
      <h2>{crown ? 'Turn the crown' : 'Time'}</h2>
      {crown && <Fingers crown={crown} />}
      {crown && <p className="none">{said(design, crown)}</p>}
      {hands && <HandsShow />}
    </section>
  );
}

import { useEffect, useLayoutEffect, useState } from 'react';
import type { Beat } from '../state/beats';
import { jump, leave, playExample, SPEEDS, toggle, usePlayer } from '../state/player';
import { useStore } from '../state/store';
import { targetOf } from './find';
import { Icon } from './Icon';
import './player.css';

/** The keys while a design is played. True for those that mean something. */
export function onPlayerKey(e: KeyboardEvent): boolean {
  const { at } = usePlayer.getState();
  if (e.code === 'Space') toggle();
  else if (e.code === 'ArrowLeft') jump(at - 1);
  else if (e.code === 'ArrowRight') jump(at + 1);
  else if (e.code === 'Home') jump(0);
  else if (e.code === 'Escape') leave();
  else return false;
  return true;
}

/** Shows how a design was built: what is being done, and where one is on the way. */
export function Player() {
  const { on, beats, at, going, speed, next } = usePlayer();
  const { design } = useStore();
  if (!on) return null;
  const done = at >= beats.length;
  // While it goes, that is what the hand is about to do. Otherwise it is what has just been done.
  const beat: Beat | undefined = beats[going || at === 0 ? at : at - 1];
  const reached = beat ? beats.indexOf(beat) : beats.length - 1;
  const chapters = beats.flatMap((b, i) => (b.chapter ? [{ ...b.chapter, i }] : []));
  const chapter = chapters.findLast((c) => c.i <= reached);
  return (
    <>
      <section className="player" aria-label="How it was built">
        <div className="told" aria-live="polite">
          {done ? (
            <>
              <b>
                {design.name}, built in {beats.at(-1)?.to} steps from an empty sheet
              </b>
              <p>
                This is the finished design, and you can change it.{' '}
                {next[0] && `Next comes: ${next[0].text}.`}
              </p>
            </>
          ) : (
            <>
              <b>{chapter?.title ?? design.name}</b>
              <p>{chapter?.text ?? 'Every step that was made in this design, one after the other.'}</p>
            </>
          )}
        </div>
        <div className="doing-now">
          <b>{done ? 'Done' : beat?.text}</b>
          <small>{done ? 'Now it runs' : beat?.how}</small>
        </div>
        <div className="player-ends">
          {next[0] && (
            <button
              type="button"
              className="act"
              onClick={() => next[0] && playExample(next[0], next.slice(1))}
            >
              Next example
            </button>
          )}
          {!done && at > 0 && (
            <button
              type="button"
              className="act"
              title="Stop here, and build on from this step"
              onClick={() => leave(true)}
            >
              Go on from here
            </button>
          )}
          <button type="button" className={done ? 'main' : 'act'} onClick={() => leave()}>
            {done ? 'Use it' : 'Leave'}
          </button>
        </div>
        <div className="player-keys">
          <button
            type="button"
            className="round"
            aria-label="From the start"
            title="From the start"
            onClick={() => jump(0)}
          >
            <Icon name="first" />
          </button>
          <button
            type="button"
            className="round"
            aria-label="Step back"
            title="Step back (left arrow)"
            disabled={at === 0}
            onClick={() => jump(at - 1)}
          >
            <Icon name="previous" />
          </button>
          <button type="button" className="main" title="Space does the same" onClick={toggle}>
            <Icon name={going ? 'pause' : done ? 'turn' : 'play'} />{' '}
            {going ? 'Pause' : done ? 'Again' : 'Play'}
          </button>
          <button
            type="button"
            className="round"
            aria-label="Step forward"
            title="Step forward (right arrow)"
            disabled={done}
            onClick={() => jump(at + 1)}
          >
            <Icon name="next" />
          </button>
          <span className="way">
            {chapters.map((c) => (
              <button
                type="button"
                key={c.i}
                className="mark"
                style={{ left: `${(c.i / beats.length) * 100}%` }}
                title={c.title}
                aria-label={`Go to: ${c.title}`}
                onClick={() => jump(c.i)}
              />
            ))}
            <input
              type="range"
              aria-label="Step"
              aria-valuetext={`Step ${at} of ${beats.length}`}
              {...{ min: 0, max: beats.length, step: 1, value: at }}
              onChange={(e) => jump(Number(e.target.value))}
              onKeyDown={(e) => e.stopPropagation()}
            />
          </span>
          <output>
            {at} of {beats.length}
          </output>
          <label>
            <span className="sr">Speed of the player</span>
            <select value={speed} onChange={(e) => usePlayer.setState({ speed: Number(e.target.value) })}>
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
      {going && <Pointing />}
    </>
  );
}

/** The hand that shows where each click goes, and what is typed. */
function Pointing() {
  const { motion, count, pressed, takes, speed } = usePlayer();
  const [place, setPlace] = useState<ReturnType<typeof targetOf>>(null);
  // What it goes to may only be there once the page has been drawn again.
  useLayoutEffect(() => {
    if (!motion) return;
    const look = () => setPlace(targetOf(motion, pressed) ?? null);
    look();
    const frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [motion, count, pressed]);
  const [late, setLate] = useState(false);
  // The ring comes when the hand has nearly arrived.
  useEffect(() => {
    setLate(false);
    if (!motion) return;
    const wait = window.setTimeout(() => setLate(true), 300 / speed);
    return () => window.clearTimeout(wait);
  }, [motion, count, speed]);
  if (!place) return null;
  const { box, x, y } = place;
  return (
    <>
      {motion && box && late && (
        <div
          className="ring"
          style={{ left: box.left - 2, top: box.top - 2, width: box.width + 4, height: box.height + 4 }}
        />
      )}
      <div
        className="show-hand"
        data-pressed={pressed}
        aria-hidden="true"
        style={{
          translate: `${x}px ${y}px`,
          transitionDuration: `${(motion?.to === 'drag' ? takes : takes * 0.85) / speed}ms`,
        }}
      >
        <i />
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 2.5 19 11l-6.6 1.7L8.8 19z" />
        </svg>
        {motion?.to === 'field' && pressed && <b>{motion.value}</b>}
      </div>
    </>
  );
}

/** Plays the design that is open. */
export const PlayThis = ({ onPlay }: { onPlay: () => void }) => (
  <button type="button" className="act play-this" onClick={onPlay}>
    <Icon name="play" /> Play how it was built
  </button>
);

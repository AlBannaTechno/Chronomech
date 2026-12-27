import { Fragment, useEffect, useRef, useState } from 'react';
import { seatAs } from '../engine/build';
import { isGear, type Kind, nameOf, type Point } from '../engine/design';
import { WANTED_YEARS } from '../engine/strength';
import { enter } from '../scene/stage';
import type { Viewport } from '../scene/Viewport';
import { camera } from '../state/files';
import { flowOf, type Paint, SPARE } from '../state/flow';
import { type Angle, type Cover, centreOnSelection, useStore } from '../state/store';
import { duration, significant, torque } from './format';
import { useHands } from './Hands';
import { Icon } from './Icon';
import { Loading } from './Loading';

const ANGLES: { to: Angle; label: string }[] = [
  { to: 'free', label: 'Angle' },
  { to: 'top', label: 'Top' },
  { to: 'front', label: 'Front' },
  { to: 'side', label: 'Side' },
];

/** Hosts the 3D view. React owns its lifetime and nothing else; the scene draws itself. */
export function Model() {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  /** Goes up when the graphics were lost and are started again. */
  const [tries, setTries] = useState(0);
  const { angle, design, flipped, tool, view, set } = useStore();
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const hands = useHands(viewport);
  const [at, setAt] = useState<Point | null>(null);

  // Another try starts it anew.
  useEffect(() => {
    if (!host.current) return;
    setStatus('loading');
    const leave = enter(host.current, {
      ready: (viewport) => {
        if (import.meta.env.DEV) Object.assign(window, { viewport });
        setStatus('ready');
        setViewport(viewport);
        camera.take = () => viewport.picture();
        camera.film = (film) => viewport.shoot(film);
      },
      lost: (again) => {
        setViewport(null);
        if (again) setTries((n) => n + 1);
        else setStatus('failed');
      },
      failed: (error) => {
        console.error(error);
        setStatus('failed');
      },
    });
    return () => {
      camera.take = null;
      camera.film = null;
      setViewport(null);
      leave();
    };
  }, [tries]);

  // On a phone there are no other views.
  useEffect(() => {
    if (viewport)
      viewport.covered = view !== 'all' && view !== 'model' && host.current?.closest('.views') !== null;
  }, [viewport, view]);

  return (
    <div className="pane model">
      <div
        className="canvas"
        ref={host}
        data-status={status}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setAt(e.buttons === 0 ? { x: e.clientX - box.left, y: e.clientY - box.top } : null);
        }}
        onPointerLeave={() => setAt(null)}
      />
      {hands.ink}
      {at && tool === 'select' && <Named {...at} />}
      <div className="pane-tools">
        {ANGLES.map((a) => (
          <button
            type="button"
            key={a.to}
            className={a.to === 'side' || a.to === 'front' ? 'spare' : undefined}
            aria-pressed={angle.to === a.to}
            onClick={() => set({ angle: { to: a.to } })}
          >
            {a.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={flipped}
          title={TURN[design.kind]}
          onClick={() => set({ flipped: !flipped })}
        >
          Turn over
        </button>
      </div>
      <div className="model-foot">
        {hands.words}
        <Legend />
        <Around />
        <Look />
      </div>
      {status === 'loading' && <Loading>Preparing the 3D view…</Loading>}
      {status === 'failed' && (
        <p className="empty">
          The 3D view could not start. Turn on hardware acceleration in your browser settings, then reload.
          The drawings work without it.
        </p>
      )}
    </div>
  );
}

const TURN: Record<Kind, string> = {
  watch: 'Show the dial side, or the side of the bridges',
  clock: 'Show the back, or the dial',
  machine: 'Show it from below, or from above',
  large: 'Show it from below, or from above',
};

/** What a drag turns the view around. It is only a question once something is selected. */
function Around() {
  const { design, selection, around, set } = useStore();
  const [one, ...others] = selection;
  if (!one) return null;
  const what = others.length > 0 ? `${selection.length} parts` : nameOf(design, one);
  return (
    <div className="pane-tools low around">
      <span title="Drag in the picture to turn it">Turn around</span>
      <button type="button" aria-pressed={around === 'screen'} onClick={() => set({ around: 'screen' })}>
        Screen centre
      </button>
      <button
        type="button"
        className="chosen-one"
        aria-pressed={around === 'chosen'}
        title={`Turn around ${what}, wherever it is in the picture`}
        onClick={() => set({ around: 'chosen' })}
      >
        <span>{what}</span>
      </button>
      <button
        type="button"
        title={`Move ${what} to the middle of the picture (C, or double-click it)`}
        onClick={centreOnSelection}
      >
        <Icon name="centre" /> Centre it
      </button>
    </div>
  );
}

/** What the 3D view shows of the design: how much of the frame, a cut, colours, and distance between levels. */
function Look() {
  const { cover, cut, paint, explode, design, set, edit } = useStore();
  const [more, setMore] = useState(false);
  const flat = design.pose === 'flat';
  return (
    <div className="pane-tools low" data-more={more}>
      <label title="Bridges, covers and walls can be made clear or taken away, to see the wheels">
        <span>Frame</span>
        <select value={cover} onChange={(e) => set({ cover: e.target.value as Cover })}>
          <option value="solid">Solid</option>
          <option value="clear">See-through</option>
          <option value="hidden">Hidden</option>
        </select>
      </label>
      <span className="pair">
        <button
          type="button"
          aria-pressed={cut !== null}
          title="Cut the model open. The slider moves the cut."
          onClick={() => set({ cut: cut === null ? 0.5 : null })}
        >
          <Icon name="cut" /> Cut open
        </button>
        {cut !== null && (
          <input
            type="range"
            aria-label="Where it is cut"
            {...{ min: 0, max: 1, step: 0.005, value: cut }}
            onChange={(e) => set({ cut: Number(e.target.value) })}
          />
        )}
      </span>
      <button
        type="button"
        className="more"
        aria-pressed={more}
        title="Colours, pull apart, stand up"
        onClick={() => setMore(!more)}
      >
        More
      </button>
      <span className="rest">
        <label title="Pulls the levels apart, so that each wheel can be seen">
          <span>Pull apart</span>
          <input
            type="range"
            {...{ min: 0, max: 1, step: 0.01, value: explode }}
            onChange={(e) => set({ explode: Number(e.target.value) })}
          />
        </label>
        <label title="Colour every part by how fast it turns, how much torque it carries, or how strong it is">
          <span>Colours</span>
          <select value={paint} onChange={(e) => set({ paint: e.target.value as Paint })}>
            <option value="metal">Metal</option>
            <option value="speed">Speed</option>
            <option value="torque">Torque</option>
            <option value="strength">Strength</option>
          </select>
        </label>
        <button type="button" onClick={() => edit(seatAs(design, flat ? 'upright' : 'flat'))}>
          {flat ? 'Stand up' : 'Lay flat'}
        </button>
      </span>
    </div>
  );
}

/** The scale for the colours, from the least to the most there is in this design. */
function Legend() {
  const { design, paint } = useStore();
  if (paint === 'metal') return null;
  if (paint === 'strength')
    return (
      <figure className="legend">
        <figcaption>How many times its load a part could take, for {WANTED_YEARS} years</figcaption>
        <div className="scale">
          {SPARE.map((s) => (
            <Fragment key={s.label}>
              <i style={{ background: s.colour }} />
              <span>{s.label}</span>
            </Fragment>
          ))}
        </div>
      </figure>
    );
  const { range, steps } = flowOf(design, paint);
  const say = (v: number) => {
    if (paint === 'torque') return torque(v).join(' ');
    // A slow arbor says more by the time that one turn takes.
    return v < 1 ? `a turn in ${duration(60 / v)}` : `${significant(v)} rpm`;
  };
  if (!range) return <p className="legend">Nothing turns yet, so there is nothing to colour.</p>;
  return (
    <figure className="legend">
      <figcaption>{paint === 'speed' ? 'Speed' : 'Torque, with the source at its strongest'}</figcaption>
      <i style={{ background: `linear-gradient(90deg, ${steps.join(', ')})` }} />
      <span>{say(range[0])}</span>
      <span>{say(range[1])}</span>
    </figure>
  );
}

/** Name of what is under the pointer. */
function Named({ x, y }: Point) {
  const { design, hovered } = useStore();
  if (!hovered) return null;
  const part = design.parts.find((p) => p.id === hovered);
  return (
    <output className="named-tag" style={{ left: x + 14, top: y + 16 }}>
      {nameOf(design, hovered)}
      {part && isGear(part) ? `, ${part.teeth} ${part.type === 'worm' ? 'starts' : 'teeth'}` : ''}
    </output>
  );
}

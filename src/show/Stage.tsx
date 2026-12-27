import { useEffect, useRef, useState } from 'react';
import type { Design, Part } from '../engine/design';
import { partsInOrder } from '../engine/spine';
import { targetOf } from '../first/ui/Own';
import { enter } from '../scene/stage';
import type { Viewport } from '../scene/Viewport';
import { analyse } from '../state/analysis';
import { lookAt, tintOf, useShow } from '../state/show';
import { simulation } from '../state/simulation';
import { useStore } from '../state/store';
import { Loading } from '../ui/Loading';
import { type Dot, dotOf, sparse } from './dots';

/** Hosts the 3D view of the workshop in the whole window, with a dot on each part. */
export function Stage() {
  const host = useRef<HTMLDivElement>(null);
  const clear = useRef<HTMLDivElement>(null);
  const markers = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [viewport, setViewport] = useState<Viewport | null>(null);
  /** Goes up when the graphics were lost and are started again. */
  const [tries, setTries] = useState(0);
  const { design, selection, hovered, set } = useStore();
  const dots = useShow((s) => s.dots);
  const [selected] = selection;

  // Another try starts it anew.
  useEffect(() => {
    if (!host.current || !clear.current) return;
    setStatus('loading');
    const leave = enter(
      host.current,
      {
        ready: (found) => {
          if (import.meta.env.DEV) Object.assign(window, { viewport: found });
          setViewport(found);
          setStatus('ready');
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
      },
      { clear: clear.current },
    );
    return () => {
      setViewport(null);
      leave();
    };
  }, [tries]);

  useEffect(() => {
    if (!viewport) return;
    viewport.click = (e) => {
      const id = viewport.hit(e)?.id ?? null;
      lookAt(id === useStore.getState().selection[0] ? null : id);
      return true;
    };
    viewport.drawn = placer(viewport, design, () => markers.current);
    viewport.drawn();
    return () => {
      viewport.click = null;
      viewport.drawn = null;
    };
  }, [viewport, design]);

  const { train } = analyse(design);
  const tint = tintOf(design);
  // Close up, the other dots would only get in the way.
  const crowd = dots && selected === undefined;
  return (
    <>
      <div className="clear" ref={clear} />
      <div className="stage" ref={host}>
        <div className="markers" ref={markers} hidden={status !== 'ready'}>
          {partsInOrder(design, train).map((part) => {
            const named = selected === part.id || hovered === part.id;
            return (
              <button
                type="button"
                key={part.id}
                data-part={part.id}
                hidden={!named && !crowd}
                aria-pressed={selected === part.id}
                aria-label={part.name}
                // The parts list offers the same choice to keyboards, in a sensible order.
                tabIndex={-1}
                onPointerEnter={() => set({ hovered: part.id })}
                onPointerLeave={() => set({ hovered: null })}
                onClick={() => lookAt(selected === part.id ? null : part.id)}
              >
                <span style={{ background: tint(part.id) ?? undefined }} />
                {named && <b>{part.name}</b>}
              </button>
            );
          })}
        </div>
        {status === 'loading' && <Loading>Setting up the model…</Loading>}
        {status === 'failed' && (
          <p className="stage-note">
            The 3D view could not start. Turn on hardware acceleration in your browser settings, then reload.
          </p>
        )}
      </div>
    </>
  );
}

/** Puts the dots where their parts are in the picture, after each picture. */
function placer(viewport: Viewport, design: Design, holder: () => HTMLElement | null) {
  const parts = new Map(design.parts.map((p) => [p.id, p]));
  let side: 1 | -1 | 0 = 0;
  let known = new Map<string, Dot | null>();
  let shown = new Set<string>();
  const find = (part: Part, front: 1 | -1) => {
    // Hands go round, and everything else has its dot in one place.
    if (part.kind === 'hand')
      return dotOf(design, part, front, simulation.hand(part.shows, part.arborId, part.faces));
    const dot = known.get(part.id) ?? dotOf(design, part, front);
    known.set(part.id, dot);
    return dot;
  };
  return () => {
    const front = viewport.side;
    if (front !== side) {
      side = front;
      known = new Map();
    }
    const spots: { id: string; x: number; y: number; at: HTMLElement }[] = [];
    let first: string | undefined;
    for (const at of holder()?.children ?? []) {
      const part = at instanceof HTMLElement ? parts.get(at.dataset.part ?? '') : undefined;
      if (!part || !(at instanceof HTMLElement) || at.hidden) continue;
      const dot = find(part, front);
      const spot = dot && viewport.spot(dot.at, dot.level);
      at.style.visibility = 'hidden';
      // One that is pointed at in the list has its name, and is shown wherever it is.
      const named = at.childElementCount > 1;
      if (!spot || (spot.hidden && !named)) continue;
      at.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
      if (named) first = part.id;
      spots.push({ id: part.id, x: spot.x, y: spot.y, at });
    }
    shown = sparse(spots, shown, first);
    for (const { id, at } of spots) if (shown.has(id)) at.style.visibility = '';
  };
}

/** Whether something was pressed on the model, and not on a panel. */
export const onStage = (e: Event) => targetOf(e)?.closest('.stage') !== null;

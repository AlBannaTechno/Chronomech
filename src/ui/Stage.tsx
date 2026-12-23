import { useEffect, useRef, useState } from 'react';
import { partsOf } from '../engine/machine';
import { Viewport } from '../scene/Viewport';
import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { partColor } from './partColor';

/** Hosts the 3D view. React owns its lifetime and nothing else; the scene draws itself. */
export function Stage() {
  const host = useRef<HTMLDivElement>(null);
  const markers = useRef<HTMLDivElement>(null);
  const clear = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  // WebGPU is still young. If the graphics driver drops it, carry on with WebGL.
  const [forceWebGL, setForceWebGL] = useState(false);
  const { machine, annotations, selected, hovered, drag, notice, set, select } = useStore();

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => set({ notice: null }), 6000);
    return () => clearTimeout(timer);
  }, [notice, set]);

  useEffect(() => {
    if (!host.current || !markers.current || !clear.current) return;
    let current = true;
    const viewport = new Viewport(host.current, {
      forceWebGL,
      markers: markers.current,
      clear: clear.current,
      onDeviceLost: () => (forceWebGL ? setStatus('failed') : setForceWebGL(true)),
    });
    if (import.meta.env.DEV) Object.assign(window, { viewport });
    viewport.start().then(
      () => current && setStatus('ready'),
      (error: unknown) => {
        console.error(error);
        if (current) setStatus('failed');
      },
    );
    return () => {
      current = false;
      viewport.dispose();
    };
  }, [forceWebGL]);

  const nameOf = (id: string) => partsOf(machine).find((p) => p.id === id)?.label ?? id;

  // Close up, the other dots would only get in the way.
  const crowd = annotations && selected === null;
  const { train } = useAnalysis();
  return (
    <>
      <div className="clear" ref={clear} />
      <div className="stage" ref={host} data-status={status}>
        <div className="markers" ref={markers} hidden={status !== 'ready'}>
          {partsOf(machine).map((part) => {
            const named = selected === part.id || hovered === part.id;
            return (
              <button
                type="button"
                key={part.id}
                data-part={part.id}
                hidden={!named && (!crowd || part.minor)}
                aria-pressed={selected === part.id}
                aria-label={part.label}
                // The parts list offers the same choice to keyboards, in a sensible order.
                tabIndex={-1}
                onPointerEnter={() => set({ hovered: part.id })}
                onPointerLeave={() => set({ hovered: null })}
                onClick={() => select(selected === part.id ? null : part.id)}
              >
                <span style={{ background: partColor(train, part.id) }} />
                {named && <b>{part.label}</b>}
              </button>
            );
          })}
        </div>
        {notice && !drag && (
          <p className="drag-hint" role="status">
            {notice}
          </p>
        )}
        {drag && (
          <p className="drag-hint" role="status">
            {drag.partners.length > 0
              ? `Meshes with ${drag.partners.map(nameOf).join(' and ')}`
              : 'Not in mesh'}
          </p>
        )}
        {status === 'loading' && <p className="stage-note">Preparing the model…</p>}
        {status === 'failed' && (
          <p className="stage-note">
            The 3D view could not start. Turn on hardware acceleration in your browser settings, then reload.
          </p>
        )}
      </div>
    </>
  );
}

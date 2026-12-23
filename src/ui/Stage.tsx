import { useEffect, useRef, useState } from 'react';
import { partsOf } from '../engine/machine';
import { Viewport } from '../scene/Viewport';
import { useStore } from '../state/store';

/** Hosts the 3D view. React owns its lifetime and nothing else; the scene draws itself. */
export function Stage() {
  const host = useRef<HTMLDivElement>(null);
  const markers = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  // WebGPU is still young. If the graphics driver drops it, carry on with WebGL.
  const [forceWebGL, setForceWebGL] = useState(false);
  const { machine, annotations, selected, drag, set } = useStore();

  useEffect(() => {
    if (!host.current || !markers.current) return;
    let current = true;
    const viewport = new Viewport(host.current, {
      forceWebGL,
      markers: markers.current,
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

  return (
    <div className="stage" ref={host} data-status={status}>
      <div className="markers" ref={markers} hidden={status !== 'ready'}>
        {partsOf(machine).map((part, i) => (
          <button
            type="button"
            key={part.id}
            data-part={part.id}
            hidden={!annotations && selected !== part.id}
            aria-pressed={selected === part.id}
            // The parts list offers the same choice to keyboards, in a sensible order.
            tabIndex={-1}
            onClick={() => set({ selected: selected === part.id ? null : part.id })}
          >
            <span>{i + 1}</span>
            {selected === part.id && <b>{part.label}</b>}
          </button>
        ))}
      </div>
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
  );
}

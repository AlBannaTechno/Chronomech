import { useEffect, useRef, useState } from 'react';
import type { Machine } from '../engine/machine';
import { Viewport } from '../scene/Viewport';

/** Hosts the 3D view. React owns its lifetime and nothing else; the scene draws itself. */
export function Stage({ machine }: { machine: Machine }) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  // WebGPU is still young. If the graphics driver drops it, carry on with WebGL.
  const [forceWebGL, setForceWebGL] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    let current = true;
    const viewport = new Viewport(host.current, machine, {
      forceWebGL,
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
  }, [machine, forceWebGL]);

  return (
    <div className="stage" ref={host} data-status={status}>
      {status === 'loading' && <p className="stage-note">Cutting gears…</p>}
      {status === 'failed' && (
        <p className="stage-note">
          The 3D view could not start. Turn on hardware acceleration in your browser settings, then reload.
        </p>
      )}
    </div>
  );
}

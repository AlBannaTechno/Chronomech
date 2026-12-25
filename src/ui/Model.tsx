import { useEffect, useRef, useState } from 'react';
import { Viewport } from '../scene/Viewport';
import { camera } from '../state/files';
import { type Angle, useStore } from '../state/store';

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
  // WebGPU is still young. If the graphics driver drops it, carry on with WebGL.
  const [forceWebGL, setForceWebGL] = useState(false);
  const { angle, explode, design, set, edit } = useStore();

  useEffect(() => {
    if (!host.current) return;
    let current = true;
    const viewport = new Viewport(host.current, {
      forceWebGL,
      onDeviceLost: () => (forceWebGL ? setStatus('failed') : setForceWebGL(true)),
    });
    if (import.meta.env.DEV) Object.assign(window, { viewport });
    viewport.start().then(
      () => {
        if (!current) return;
        setStatus('ready');
        camera.take = () => viewport.picture();
      },
      (error: unknown) => {
        console.error(error);
        if (current) setStatus('failed');
      },
    );
    return () => {
      current = false;
      camera.take = null;
      viewport.dispose();
    };
  }, [forceWebGL]);

  return (
    <div className="pane model">
      <div className="canvas" ref={host} data-status={status} />
      <div className="pane-tools">
        {ANGLES.map((a) => (
          <button
            type="button"
            key={a.to}
            aria-pressed={angle.to === a.to}
            onClick={() => set({ angle: { to: a.to } })}
          >
            {a.label}
          </button>
        ))}
      </div>
      <div className="pane-tools low">
        <button
          type="button"
          aria-pressed={design.pose === 'flat'}
          onClick={() => design.pose !== 'flat' && edit({ ...design, pose: 'flat' })}
        >
          Lying flat
        </button>
        <button
          type="button"
          aria-pressed={design.pose === 'upright'}
          onClick={() => design.pose !== 'upright' && edit({ ...design, pose: 'upright' })}
        >
          Standing
        </button>
        <label>
          Pull apart
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={explode}
            onChange={(e) => set({ explode: Number(e.target.value) })}
          />
        </label>
      </div>
      {status === 'loading' && <p className="empty">Preparing the 3D view…</p>}
      {status === 'failed' && (
        <p className="empty">
          The 3D view could not start. Turn on hardware acceleration in your browser settings, then reload.
          The drawings work without it.
        </p>
      )}
    </div>
  );
}

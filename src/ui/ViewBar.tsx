import { type CameraPreset, useStore } from '../state/store';

const PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
];

export function ViewBar() {
  const { look, overlay, set } = useStore();
  return (
    <nav className="viewbar" aria-label="View">
      <div>
        {PRESETS.map((p) => (
          <button type="button" key={p.id} onClick={() => set({ camera: { preset: p.id } })}>
            {p.label}
          </button>
        ))}
      </div>
      <div>
        <button
          type="button"
          aria-pressed={look === 'hologram'}
          onClick={() => set({ look: look === 'hologram' ? 'metal' : 'hologram' })}
        >
          Hologram
        </button>
        <button type="button" aria-pressed={overlay} onClick={() => set({ overlay: !overlay })}>
          Force lines
        </button>
      </div>
    </nav>
  );
}

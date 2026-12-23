import { type CameraPreset, useStore } from '../state/store';

const PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'back', label: 'Back' },
];

export function ViewBar() {
  const { selected, mode, set } = useStore();
  return (
    <section className="viewbar card" aria-label="Look from">
      {PRESETS.map((p) => (
        <button
          type="button"
          key={p.id}
          onClick={() => set({ camera: { preset: p.id }, selected: mode === 'run' ? null : selected })}
        >
          {p.label}
        </button>
      ))}
    </section>
  );
}

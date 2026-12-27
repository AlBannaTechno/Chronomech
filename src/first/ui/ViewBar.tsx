import { type CameraPreset, useStore } from '../store';

const PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'back', label: 'Rear' },
];

export function ViewBar() {
  const set = useStore((s) => s.set);
  return (
    <section className="viewbar card" aria-label="Look from">
      {PRESETS.map((p) => (
        <button type="button" key={p.id} onClick={() => set({ camera: { preset: p.id }, selected: null })}>
          {p.label}
        </button>
      ))}
    </section>
  );
}

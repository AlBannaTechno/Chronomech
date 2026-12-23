import { type CameraPreset, useStore } from '../state/store';

const PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
];

export function ViewBar() {
  const { look, annotations, set } = useStore();
  return (
    <section className="viewbar" aria-label="View">
      {PRESETS.map((p) => (
        <button type="button" key={p.id} onClick={() => set({ camera: { preset: p.id } })}>
          {p.label}
        </button>
      ))}
      <i />
      <button
        type="button"
        aria-pressed={look === 'xray'}
        onClick={() => set({ look: look === 'xray' ? 'solid' : 'xray' })}
      >
        X-ray
      </button>
      <button type="button" aria-pressed={annotations} onClick={() => set({ annotations: !annotations })}>
        Annotations
      </button>
    </section>
  );
}

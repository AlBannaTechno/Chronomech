import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { fixed, significant } from './format';
import { SeparateLayers, Slider } from './Slider';

const SPEEDS = [
  { value: 600, label: '1/600' },
  { value: 120, label: '1/120' },
  { value: 10, label: '1/10' },
  { value: 1, label: 'Real' },
];

/** Goes a little past what the motor can turn, so that a stall can be tried out. */
function loadRange(capacity: number): number {
  if (!Number.isFinite(capacity)) return 100;
  const size = 10 ** Math.floor(Math.log10(capacity));
  return size * ([1.5, 2, 3, 4, 5, 6, 8, 10, 12].find((n) => n * size >= capacity * 1.1) ?? 12);
}

export function Dock() {
  const { running, throttle, loadTorque, slowdown, set } = useStore();
  const range = loadRange(useAnalysis().train.capacity);
  const stalled = useStore((s) => s.telemetry.stalled) && running && throttle > 0;

  return (
    <section className="dock" aria-label="Controls">
      <div className="run">
        <button type="button" aria-pressed={running} onClick={() => set({ running: !running })}>
          {running ? 'Stop motor' : 'Start motor'}
        </button>
        <p role="status" data-alert={stalled}>
          {stalled ? 'Stalled: lower the load' : running ? 'Running' : 'Power off'}
        </p>
      </div>
      <Slider
        id="throttle"
        label="Throttle"
        value={throttle}
        max={1}
        step={0.01}
        readout={fixed(throttle * 100, 0)}
        unit="%"
        onChange={(v) => set({ throttle: v })}
      />
      <Slider
        id="load"
        label="Brake load"
        value={loadTorque}
        max={range}
        step={range / 200}
        readout={significant(loadTorque)}
        unit="N·m"
        onChange={(v) => set({ loadTorque: v })}
      />
      <SeparateLayers />
      <fieldset className="segments">
        <legend>Playback speed</legend>
        {SPEEDS.map((s) => (
          <label key={s.value}>
            <input
              type="radio"
              name="slowdown"
              checked={slowdown === s.value}
              onChange={() => set({ slowdown: s.value })}
            />
            <span>{s.label}</span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}

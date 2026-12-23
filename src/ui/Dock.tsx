import type { CSSProperties } from 'react';
import type { Machine } from '../engine/machine';
import { useStore } from '../state/store';
import { fixed } from './format';

interface SliderProps {
  id: string;
  label: string;
  value: number;
  max: number;
  step: number;
  readout: string;
  unit: string;
  onChange: (value: number) => void;
}

function Slider({ id, label, value, max, step, readout, unit, onChange }: SliderProps) {
  return (
    <div className="slider" style={{ '--fill': value / max } as CSSProperties}>
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>
        {readout} <small>{unit}</small>
      </output>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

const SPEEDS = [
  { value: 600, label: '1/600' },
  { value: 120, label: '1/120' },
  { value: 10, label: '1/10' },
  { value: 1, label: 'Real' },
];

export function Dock({ machine }: { machine: Machine }) {
  const { running, throttle, loadTorque, slowdown, explode, set } = useStore();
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
        max={machine.brake.maxTorque}
        step={0.5}
        readout={fixed(loadTorque, 1)}
        unit="N·m"
        onChange={(v) => set({ loadTorque: v })}
      />
      <Slider
        id="explode"
        label="Separate layers"
        value={explode}
        max={1}
        step={0.01}
        readout={fixed(explode * 100, 0)}
        unit="%"
        onChange={(v) => set({ explode: v })}
      />
      <fieldset>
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

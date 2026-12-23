import type { CSSProperties } from 'react';
import type { Machine } from '../engine/machine';
import { useStore } from '../state/store';
import { fixed } from './format';

interface RulerProps {
  id: string;
  label: string;
  value: number;
  max: number;
  step: number;
  readout: string;
  unit: string;
  tone: 'ice' | 'ember' | 'plain';
  onChange: (value: number) => void;
}

function Ruler({ id, label, value, max, step, readout, unit, tone, onChange }: RulerProps) {
  return (
    <div className={`ruler ${tone}`} style={{ '--fill': value / max } as CSSProperties}>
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

const SLOWDOWNS = [
  { value: 400, label: '1/400' },
  { value: 60, label: '1/60' },
  { value: 10, label: '1/10' },
  { value: 1, label: 'Real' },
];

export function Controls({ machine }: { machine: Machine }) {
  const { running, throttle, loadTorque, slowdown, explode, set } = useStore();
  const stalled = useStore((s) => s.telemetry.stalled);
  const jammed = running && throttle > 0 && stalled;

  return (
    <section className="controls" aria-label="Drive controls">
      <button type="button" className="run" aria-pressed={running} onClick={() => set({ running: !running })}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {running ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 4.5v15l12-7.5z" />}
        </svg>
        {running ? 'Cut power' : 'Start motor'}
      </button>
      <Ruler
        id="throttle"
        label="Throttle"
        tone="ice"
        value={throttle}
        max={1}
        step={0.01}
        readout={fixed(throttle * 100, 0)}
        unit="%"
        onChange={(v) => set({ throttle: v })}
      />
      <Ruler
        id="load"
        label="Brake load"
        tone="ember"
        value={loadTorque}
        max={machine.brake.maxTorque}
        step={0.5}
        readout={fixed(loadTorque, 1)}
        unit="N·m"
        onChange={(v) => set({ loadTorque: v })}
      />
      <Ruler
        id="explode"
        label="Separate layers"
        tone="plain"
        value={explode}
        max={1}
        step={0.01}
        readout={fixed(explode * 100, 0)}
        unit="%"
        onChange={(v) => set({ explode: v })}
      />
      <fieldset className="choice">
        <legend>Playback speed</legend>
        {SLOWDOWNS.map((s) => (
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
      <p className="notice" role="status">
        {jammed ? 'Stalled. Lower the load or raise the throttle.' : ''}
      </p>
    </section>
  );
}

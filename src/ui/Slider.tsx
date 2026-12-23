import type { CSSProperties } from 'react';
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

export function Slider({ id, label, value, max, step, readout, unit, onChange }: SliderProps) {
  return (
    <div className="slider" style={{ '--fill': Math.min(1, value / max) } as CSSProperties}>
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

export function SeparateLayers() {
  const { explode, set } = useStore();
  return (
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
  );
}

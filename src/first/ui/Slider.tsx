import type { CSSProperties } from 'react';

interface SliderProps {
  id: string;
  label: string;
  value: number;
  min?: number;
  max: number;
  step: number;
  readout: string;
  unit: string;
  onChange: (value: number) => void;
}

/** The track is filled from zero, which sits in the middle when the range goes both ways. */
export function Slider({ id, label, value, min = 0, max, step, readout, unit, onChange }: SliderProps) {
  const place = (v: number) => Math.min(1, Math.max(0, (v - min) / (max - min)));
  const [from, to] = [place(0), place(value)].sort((a, b) => a - b);
  return (
    <div
      className="slider"
      style={
        { '--from': from === 0 ? '0%' : `calc(11px + (100% - 22px) * ${from})`, '--to': to } as CSSProperties
      }
    >
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>
        {readout} <small>{unit}</small>
      </output>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

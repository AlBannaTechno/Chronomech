import { useEffect, useState } from 'react';

interface NumberFieldProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}

/** Number with minus and plus buttons. Typing takes effect on Enter or when leaving the field. */
export function NumberField({ id, label, value, min, max, step = 1, unit, onChange }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = (next: number) => {
    const valid = Number.isFinite(next)
      ? Math.min(max, Math.max(min, Math.round(next / step) * step))
      : value;
    setDraft(String(valid));
    if (valid !== value) onChange(valid);
  };

  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {unit && <small> {unit}</small>}
      </label>
      <div className="stepper">
        <button
          type="button"
          aria-label={`${label}: less`}
          disabled={value <= min}
          onClick={() => commit(value - step)}
        >
          −
        </button>
        <input
          id={id}
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit(Number(draft))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit(Number(draft));
            if (e.key === 'ArrowUp') commit(value + step);
            if (e.key === 'ArrowDown') commit(value - step);
          }}
        />
        <button
          type="button"
          aria-label={`${label}: more`}
          disabled={value >= max}
          onClick={() => commit(value + step)}
        >
          +
        </button>
      </div>
    </div>
  );
}

/** Text that is saved on Enter or when leaving the field, so a rename is one undo step. */
export function TextField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const { id, label, value, onChange } = props;
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const next = draft.trim();
    if (next && next !== value) onChange(next);
    else setDraft(value);
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        maxLength={40}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </div>
  );
}

import { type ReactNode, useEffect, useId, useState } from 'react';
import { Known } from './Hint';

/** Three decimals at most, and none that say nothing. */
const tidy = (v: number) => String(Number(v.toFixed(3)) || 0);

interface NumberFieldProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  /** What the arrow keys and the buttons add. */
  step?: number;
  unit?: string;
  whole?: boolean;
  /** Buttons for one less and one more. */
  buttons?: boolean;
  onChange: (value: number) => void;
}

/** A number to type. It takes effect on Enter or when leaving the field, so each change is one undo step. */
export function NumberField(props: NumberFieldProps) {
  const { label, value, min = -9999, max = 9999, step = 1, unit, whole, buttons, onChange } = props;
  const id = useId();
  const [draft, setDraft] = useState(tidy(value));
  useEffect(() => setDraft(tidy(value)), [value]);

  const commit = (next: number) => {
    const valid = Number.isFinite(next)
      ? Math.min(max, Math.max(min, whole ? Math.round(next) : next))
      : value;
    setDraft(tidy(valid));
    if (Math.abs(valid - value) > 5e-4) onChange(Number(valid.toFixed(4)));
  };
  // A comma is a decimal sign in much of the world.
  const typed = () => {
    if (draft !== tidy(value)) commit(draft.trim() === '' ? Number.NaN : Number(draft.replace(',', '.')));
  };

  return (
    <div className="field">
      <Known htmlFor={id}>{label}</Known>
      <span className="entry">
        {buttons && (
          <button
            type="button"
            aria-label={`${label}: less`}
            disabled={value <= min}
            onClick={() => commit(value - step)}
          >
            −
          </button>
        )}
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          data-typing={draft !== tidy(value)}
          value={draft}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={typed}
          onKeyDown={(e) => {
            if (e.key === 'Enter') typed();
            if (e.key === 'Escape') {
              setDraft(tidy(value));
              e.stopPropagation();
            }
            const way = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
            if (way === 0) return;
            e.preventDefault();
            commit(value + way * step * (e.shiftKey ? 10 : 1));
          }}
        />
        {unit && <small>{unit}</small>}
        {buttons && (
          <button
            type="button"
            aria-label={`${label}: more`}
            disabled={value >= max}
            onClick={() => commit(value + step)}
          >
            +
          </button>
        )}
      </span>
    </div>
  );
}

export function SelectField<T extends string | number>(props: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const { label, value, options, onChange } = props;
  const id = useId();
  return (
    <div className="field">
      <Known htmlFor={id}>{label}</Known>
      <span className="entry">
        <select
          id={id}
          value={String(value)}
          onChange={(e) => {
            const found = options.find((o) => String(o.value) === e.target.value);
            if (found) onChange(found.value);
          }}
        >
          {options.map((o) => (
            <option key={o.value} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}

/** Text that is saved on Enter or when leaving the field, so a rename is one undo step. */
export function TextField(props: { label: string; value: string; onChange: (v: string) => void }) {
  const { label, value, onChange } = props;
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const next = draft.trim();
    if (next && next !== value) onChange(next);
    else setDraft(value);
  };
  return (
    <input
      className="naming"
      type="text"
      aria-label={label}
      title="Click to rename"
      maxLength={40}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

/** A number that follows from the others and cannot be typed. */
export const Fact = ({ label, children, bad }: { label: string; children: ReactNode; bad?: boolean }) => (
  <div className={`field fact ${bad ? 'bad' : ''}`}>
    <Known>{label}</Known>
    <output>{children}</output>
  </div>
);

const opened = new Set<string>();

/** Settings that most people never need. It stays the way it was left, from one selection to the next. */
export function More({ label = 'More', children }: { label?: string; children: ReactNode }) {
  return (
    <details
      className="more"
      open={opened.has(label)}
      onToggle={(e) => (e.currentTarget.open ? opened.add(label) : opened.delete(label))}
    >
      <summary>{label}</summary>
      {children}
    </details>
  );
}

export const Check = (props: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="check">
    <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
    <Known>{props.label}</Known>
  </label>
);

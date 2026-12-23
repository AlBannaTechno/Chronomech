interface ChoiceProps<T extends string | number> {
  name: string;
  legend: string;
  value: T;
  options: readonly { value: T; label: string }[];
  /** Keeps the legend for screen readers only. */
  quiet?: boolean;
  onChange: (value: T) => void;
}

/** A row of options of which one is chosen. */
export function Choice<T extends string | number>(props: ChoiceProps<T>) {
  const { name, legend, value, options, quiet, onChange } = props;
  return (
    <fieldset className="choice">
      <legend className={quiet ? 'sr' : undefined}>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

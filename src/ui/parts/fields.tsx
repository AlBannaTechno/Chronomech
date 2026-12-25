import type { ReactNode } from 'react';
import { updatePart } from '../../engine/compose';
import type { Design, Part } from '../../engine/design';
import { specOf } from '../../engine/parts';
import type { Change, Field } from '../../engine/parts/types';
import { useStore } from '../../state/store';
import { Check, Fact, NumberField, SelectField } from '../Fields';
import { ActButtons, ActControls, ActName } from './Acts';

type Line = Field<Part>;
const isSwitch = (f: Line) => f.type === 'choice' && f.switch === true;

/** Lines of the panel of a part, from its spec. What few people need stays closed under "More". */
export function PartFields({ design, part }: { design: Design; part: Part }) {
  const lines = specOf(part).fields?.(part, design) ?? [];
  const deep = lines.filter((f) => f.deep);
  return (
    <>
      <Lines {...{ design, part }} lines={lines.filter((f) => !f.deep)} />
      {deep.length > 0 && (
        <details className="more">
          <summary>More</summary>
          <Lines {...{ design, part }} lines={deep} />
        </details>
      )}
    </>
  );
}

function Lines({ design, part, lines }: { design: Design; part: Part; lines: Line[] }) {
  const { edit } = useStore();
  const apply = (change: Change<Part>) =>
    edit(typeof change === 'function' ? change(design) : updatePart(design, part.id, change), [part.id]);
  return lines.map((f) => {
    if (f.type === 'number') {
      const { type: _type, deep: _deep, to, ...rest } = f;
      return <NumberField key={f.label} {...rest} onChange={(v) => apply(to(v))} />;
    }
    if (f.type === 'check')
      return <Check key={f.label} label={f.label} checked={f.value} onChange={(v) => apply(f.to(v))} />;
    if (f.type === 'fact')
      return (
        <Fact key={f.label} label={f.label} {...(f.bad ? { bad: true } : {})}>
          {f.text}
        </Fact>
      );
    if (f.type === 'act')
      return (
        <button key={f.label} type="button" className="link" onClick={() => apply(f.to())}>
          {f.label}
        </button>
      );
    if (f.switch) return <Switch key={f.label} {...{ design, part }} field={f} name={f.label} />;
    return (
      <SelectField
        key={f.label}
        {...{ label: f.label, value: f.value, options: f.options }}
        onChange={(v) => apply(f.to(v))}
      />
    );
  });
}

/** Buttons side by side, for something that is switched while the design runs. */
function Switch(props: { design: Design; part: Part; field: Line; name: ReactNode; children?: ReactNode }) {
  const { design, part, field, name, children } = props;
  const { edit, selection } = useStore();
  if (field.type !== 'choice') return null;
  return (
    <fieldset className="switch">
      <legend>{name}</legend>
      <div className="quick">
        {field.options.map((o) => (
          <button
            type="button"
            key={o.value}
            aria-pressed={o.value === field.value}
            onClick={() => {
              const change = field.to(o.value);
              const next =
                typeof change === 'function' ? change(design) : updatePart(design, part.id, change);
              if (o.value !== field.value) edit(next, selection);
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
      {children}
    </fieldset>
  );
}

/** Everything in the design that is operated while it runs: clutches and shifters. */
export function Controls({ design }: { design: Design }) {
  const found = design.parts.flatMap((part) =>
    (specOf(part).fields?.(part, design) ?? []).filter(isSwitch).map((field) => ({ part, field })),
  );
  if (found.length === 0 && !design.parts.some((p) => specOf(p).act?.buttons)) return null;
  // A click on the crown winds or sets, so it cannot also pull it out.
  const crown = found.some(({ part }) => part.kind === 'crown');
  return (
    <section>
      <h2>Controls</h2>
      <ActControls parts={design.parts.filter((p) => !found.some((f) => f.part === p))} />
      {found.map(({ part, field }) => (
        <Switch key={`${part.id} ${field.label}`} {...{ design, part, field }} name={<ActName part={part} />}>
          <ActButtons part={part} />
        </Switch>
      ))}
      <p className="none">
        {!crown
          ? 'While it runs, a click on the part does the same.'
          : found.length === 1
            ? 'While it runs, a click on the crown turns it.'
            : 'While it runs, a click on a part does the same, and a click on the crown turns it.'}
      </p>
    </section>
  );
}

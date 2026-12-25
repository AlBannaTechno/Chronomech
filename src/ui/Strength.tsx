import './strength.css';
import { type Design, isMachine } from '../engine/design';
import { DAYS, hoursPerDay, WANTED_YEARS } from '../engine/strength';
import { remediesFor } from '../engine/strong/improve';
import { happens, lasting, ownerOf, type Weak } from '../engine/strong/life';
import { analyse } from '../state/analysis';
import { useStore } from '../state/store';
import { More, NumberField } from './Fields';
import { fixed } from './format';
import { Icon } from './Icon';

/** Lines in the list. Whoever has put these right finds the next ones there. */
const SHOWN = 4;
const LONG = 100;

const years = (design: Design, w: Weak) => w.hours / (DAYS * hoursPerDay(design));
const often = (design: Design) => {
  const n = hoursPerDay(design);
  return n >= 24 ? '24 hours a day' : `${n} ${n === 1 ? 'hour' : 'hours'} a day`;
};
const times = (spare: number) => (spare > 100 ? 'over 100 times' : `${fixed(spare, 1)} times`);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Why it gives way. Gearboxes are bought by their hours, so those are named as well. */
const reason = (design: Design, w: Weak) =>
  isMachine(design) && w.hours > 100 && years(design, w) < LONG
    ? `${w.why} That is ${Math.round(Number(w.hours.toPrecision(2))).toLocaleString('en')} hours of running.`
    : w.why;

/** Buttons for changes that have been worked out and do help. */
function Helps({ design, weak }: { design: Design; weak: Weak }) {
  const { edit } = useStore();
  const { train } = analyse(design);
  const remedies = remediesFor(design, train, weak);
  if (remedies.length === 0)
    return years(design, weak) < WANTED_YEARS ? (
      <p className="none">
        No single change helps enough. Take less torque, or carry the load on more gears and arbors.
      </p>
    ) : null;
  return (
    <div className="helps">
      {remedies.map((r) => (
        <button type="button" className="act" key={r.label} onClick={() => edit(r.design)}>
          {r.label}
        </button>
      ))}
    </div>
  );
}

function List({ design, weak }: { design: Design; weak: Weak[] }) {
  const { set } = useStore();
  return (
    <ol className="wearing">
      {weak.map((w, i) => {
        const soon = years(design, w) < WANTED_YEARS;
        const lives = years(design, w) >= LONG;
        return (
          <li key={w.id} data-soon={soon}>
            <button type="button" onClick={() => set({ selection: [ownerOf(w)], tool: 'select' })}>
              <b>{w.name}</b>:{' '}
              {lives ? `could take ${times(w.spare)} its load` : happens(w, hoursPerDay(design))}
              {!lives && <small>{reason(design, w)}</small>}
            </button>
            {i === 0 && !lives && <Helps design={design} weak={w} />}
          </li>
        );
      })}
    </ol>
  );
}

/** What gives way first in the whole design. Only that one line, unless something does not last. */
export function StrengthBlock({ design }: { design: Design }) {
  const { edit } = useStore();
  const { train, strength } = analyse(design);
  if (train.conflicts.length > 0) return null;
  const { weak } = strength();
  const [first] = weak;
  if (!first) return null;
  const life = years(design, first);
  const well = life >= WANTED_YEARS;
  const more = (
    <>
      <List design={design} weak={weak.slice(0, SHOWN)} />
      <NumberField
        {...{ label: 'Hours a day', value: hoursPerDay(design), min: 0.1, max: 24, step: 1 }}
        onChange={(n) => edit({ ...design, hoursPerDay: n })}
      />
    </>
  );
  return (
    <section>
      <h2>Strength</h2>
      {well && (
        <p className="fine">
          <Icon name="check" />
          <span>
            {life >= LONG
              ? `Everything lasts more than ${LONG} years, running ${often(design)}.`
              : `First to go, after about ${lasting(first.hours, hoursPerDay(design))} at ${often(design)}: ${first.name}.`}
          </span>
        </p>
      )}
      {well ? <More label="What gives way first">{more}</More> : more}
    </section>
  );
}

/** The same for what is selected, when it does not last. */
export function Weakness({ design, id }: { design: Design; id: string }) {
  const { train, strength } = analyse(design);
  if (train.conflicts.length > 0) return null;
  const weak = strength().weak.find((w) => ownerOf(w) === id && years(design, w) < WANTED_YEARS);
  if (!weak) return null;
  return (
    <section>
      <h2>{weak.id === id ? 'How to make it last' : 'How to make its bearing last'}</h2>
      <p>{capital(happens(weak, hoursPerDay(design)))}.</p>
      <p className="none">{reason(design, weak)}</p>
      <Helps design={design} weak={weak} />
    </section>
  );
}

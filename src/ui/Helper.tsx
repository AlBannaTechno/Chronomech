import { type FormEvent, useEffect, useId } from 'react';
import { EXAMPLES, type Example } from '../engine/examples';
import { type Line, linesOf, nameOf } from '../engine/helper/lines';
import type { Wish } from '../engine/helper/wish';
import {
  ask,
  change,
  changeNext,
  findSample,
  madeAs,
  make,
  makeAgain,
  type,
  useHelper,
} from '../state/helper';
import { usePanels } from '../state/panels';
import { openExample } from '../state/player';
import { useStore } from '../state/store';
import { Check, More, NumberField, SelectField } from './Fields';
import './helper.css';
import { Icon } from './Icon';

const WISHES = [
  'a wall clock that runs 8 days',
  'a small automatic watch with a date',
  'a gearbox from 3000 to 50 rpm for a heavy load',
];
/** Shown when a sentence was not understood, one for each kind of machine. */
const OTHERS = [
  'a table clock with the moon',
  'a watch that runs 72 hours, 36 mm',
  'something that turns twice as fast at a right angle',
  'a winch that lifts 20 kg and does not run back',
  'a water mill with two pairs of stones',
  'a windmill that grinds grain',
];

/** One field to say in one's own words what to build, and what was understood of it. */
export function Wishing() {
  const { text, reading, wish, looked, busy, failed, asking, sample } = useHelper();
  const id = useId();
  useEffect(() => void findSample(), []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    make();
  };
  const lost = text.trim() !== '' && !wish && (looked || reading?.example !== undefined);
  const near = EXAMPLES.find((e) => e.id === reading?.example);
  const unsure = text.trim() !== '' && (reading?.sure === false || asking === 'nothing');
  return (
    <form className="wishing" aria-label="Say what you want to build" onSubmit={submit}>
      <label htmlFor={id}>Or say what you want to build</label>
      <div className="wish-entry">
        <input
          id={id}
          type="text"
          autoComplete="off"
          maxLength={400}
          placeholder="In your own words"
          value={text}
          onChange={(e) => type(e.target.value)}
        />
        <button type="submit" className="main" disabled={busy || text.trim() === ''}>
          {busy ? 'Making it…' : 'Make it'}
        </button>
      </div>
      {text.trim() === '' && <Tries label="For example" list={WISHES} />}
      <div role="status">
        {wish && <Notes list={reading?.notes ?? []} />}
        {wish && looked && reading?.sure === false && (
          <p className="wish-note">
            <Icon name="alert" /> I am not sure that I understood all of it. Look at the list below, then
            press Make it again.
          </p>
        )}
        {asking === 'answered' && <p className="none">This is how Claude reads it.</p>}
        {asking === 'nothing' && (
          <p className="none">
            Claude could not answer, or found no machine in it. Try other words, or start with an example.
          </p>
        )}
        {failed && <Failed />}
      </div>
      {lost && (
        <div className="wish-lost">
          {near ? (
            <>
              <Notes list={reading?.notes ?? []} />
              <button type="button" className="act" onClick={() => openNear(near)}>
                Open {near.design.name}
              </button>
            </>
          ) : (
            <p>
              I did not understand that. I can make watches, clocks, gearboxes, water mills and windmills.
              Name one of them, or say how fast something should turn.
            </p>
          )}
          <Tries label="These work" list={OTHERS} />
        </div>
      )}
      {sample && unsure && (
        <div className="wish-ask">
          <button type="button" className="act" disabled={asking === 'now'} onClick={() => void ask()}>
            {asking === 'now' ? 'Claude is reading it…' : 'Ask Claude to read it'}
          </button>
          <small>This sends your sentence to Claude, and nothing else.</small>
        </div>
      )}
      {wish && (
        <div className="wish-list">
          <h3>This is what I understood</h3>
          <Lines wish={wish} onChange={change} />
        </div>
      )}
    </form>
  );
}

const openNear = (example: Example) => {
  usePanels.getState().set({ sheet: null, finder: false, tour: null });
  openExample(example);
  type('');
};

const Tries = ({ label, list }: { label: string; list: string[] }) => (
  <p className="wish-tries">
    {label}:
    {list.map((wish) => (
      <button key={wish} type="button" className="link" onClick={() => type(wish)}>
        {wish}
      </button>
    ))}
  </p>
);

const Notes = ({ list }: { list: string[] }) =>
  list.map((note) => (
    <p key={note} className="wish-note">
      <Icon name="alert" /> {note}
    </p>
  ));

const Failed = () => (
  <p className="wish-note">
    <Icon name="alert" /> I found no way to make this without something breaking or touching. Try a lighter
    load, speeds that are closer together, or another size.
  </p>
);

/** A wish as a list of fields. What nobody asked for says so. */
function Lines({
  wish,
  onChange,
}: {
  wish: Wish;
  onChange: (key: Line['key'], v: number | string | boolean) => void;
}) {
  const lines = linesOf(wish);
  const row = (line: Line) => (
    <div key={line.key} className="wish-line">
      <Entry line={line} onChange={(v) => onChange(line.key, v)} />
      {line.chosen && (line.type !== 'check' || line.value) && <small>chosen for you</small>}
    </div>
  );
  const rest = lines.filter((l) => !l.main);
  return (
    <>
      <div className="wish-lines">{lines.filter((l) => l.main && l.type !== 'check').map(row)}</div>
      <div className="wish-checks">{lines.filter((l) => l.main && l.type === 'check').map(row)}</div>
      {rest.length > 0 && (
        <More label="More wishes">
          <div className="wish-lines">{rest.filter((l) => l.type !== 'check').map(row)}</div>
          <div className="wish-checks">{rest.filter((l) => l.type === 'check').map(row)}</div>
        </More>
      )}
    </>
  );
}

function Entry({ line, onChange }: { line: Line; onChange: (value: number | string | boolean) => void }) {
  if (line.type === 'check') return <Check label={line.label} checked={line.value} onChange={onChange} />;
  if (line.type === 'choice')
    return <SelectField label={line.label} value={line.value} options={line.options} onChange={onChange} />;
  const { label, value, unit, min, max, step, whole, scale } = line;
  return (
    <NumberField
      {...{ label, value, min, max, step, whole }}
      {...(unit ? { unit } : {})}
      onChange={(v) => onChange(v / scale)}
    />
  );
}

/** Whether the open design was made from a wish, and nothing in it is selected. */
export function useWished(): boolean {
  const { made, shown } = useHelper();
  return useStore(
    (s) => made?.id === s.design.id && shown && s.selection.length === 0 && s.tool === 'select',
  );
}

/** Beside a design that was just made: how it performs, what was chosen, and a way to change the wish. */
export function Wished() {
  const { made, next, busy, failed } = useHelper();
  const design = useStore((s) => s.design);
  if (!made || !next) return null;
  // What was said about it no longer holds once somebody changed a part.
  const fresh = madeAs(design) !== null;
  const same = fresh && JSON.stringify(next) === JSON.stringify(made.wish);
  return (
    <aside className="properties scroll wished" aria-label="What was made">
      <header className="head">
        <small>Made from your wish</small>
        <h1>This is {nameOf(made.wish.what)}</h1>
        {made.text && <p>“{made.text}”</p>}
        <button
          type="button"
          className="round"
          title="Close"
          aria-label="Close"
          onClick={() => useHelper.setState({ shown: false })}
        >
          <Icon name="close" />
        </button>
      </header>
      <section>
        <h2>What it does</h2>
        {fresh && (
          <ul>
            {made.facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        )}
        <p className="none">
          {fresh
            ? 'Press Run to see it turn. You can change every part of it.'
            : 'You changed it since it was made. Close this to see how it performs now.'}
        </p>
      </section>
      {fresh && made.misses.length > 0 && (
        <section>
          <h2>What is different from your wish</h2>
          <Notes list={made.misses} />
        </section>
      )}
      <section>
        <h2>Your wish</h2>
        <Lines wish={next} onChange={changeNext} />
      </section>
      <section className="wish-again">
        <button type="button" className="main" disabled={same || busy} onClick={makeAgain}>
          {busy ? 'Making it…' : 'Make it again'}
        </button>
        <p className="none">
          {same
            ? 'Change a line above to make another one.'
            : `It takes the place of this one${fresh ? '' : ', with all that you changed'}. Undo brings this one back.`}
        </p>
        {failed && <Failed />}
      </section>
    </aside>
  );
}

/** The way back to the wish, for as long as the page is open. */
export function BackToWish({ id }: { id: string | undefined }) {
  const { made, shown } = useHelper();
  if (!made || shown || made.id !== id) return null;
  return (
    <p>
      <button type="button" className="link" onClick={() => useHelper.setState({ shown: true })}>
        Change your wish and make it again
      </button>
    </p>
  );
}

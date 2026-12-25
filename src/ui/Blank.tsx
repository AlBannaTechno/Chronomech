import { KITS, type Kind } from '../engine/design';
import { usePanels } from '../state/panels';
import { useStore } from '../state/store';
import { Wishing } from './Helper';
import { Icon, type IconName } from './Icon';

const TEXT: Record<Kind, string> = {
  watch: 'About 30 mm across, and it lies flat. For hand watches.',
  clock: 'It stands upright. For wall clocks and table clocks.',
  machine: 'For every type of gear, with a motor and a load. Take this one if you are not sure.',
  large: 'Metres across. For mills, steam engines and tower clocks.',
};
const ICONS: Record<Kind, IconName> = {
  ...{ watch: 'hands', clock: 'pendulum', machine: 'spur', large: 'sails' },
};

/** Sheets of blank paper, one for each kind of design. A click on one starts it. */
export function Blanks({ focus = false }: { focus?: boolean }) {
  const begin = useStore((s) => s.begin);
  const set = usePanels((s) => s.set);
  return (
    <ul className="blanks">
      {(Object.keys(KITS) as Kind[]).map((kind, i) => (
        <li key={kind}>
          <button
            type="button"
            ref={(e) => {
              if (focus && i === 0) e?.focus();
            }}
            onClick={() => {
              set({ sheet: null, finder: false, tour: null });
              begin(kind);
            }}
          >
            <span className="paper">
              <i>
                <Icon name="plus" />
              </i>
            </span>
            <b>
              <Icon name={ICONS[kind]} />
              Empty {KITS[kind].label.toLowerCase()}
            </b>
            <small>{TEXT[kind]}</small>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Starts another design from inside one that is open. */
export function NewDesign() {
  const { set } = usePanels();
  const { design } = useStore();
  const close = () => set({ sheet: null });
  return (
    <div className="over">
      <button type="button" className="away" tabIndex={-1} aria-label="Close" onClick={close} />
      <section className="library fresh" role="dialog" aria-label="Start an empty design">
        <header>
          <h1>Start an empty design</h1>
          <button type="button" className="plain" onClick={close}>
            <Icon name="close" /> Close
          </button>
        </header>
        <div>
          <Blanks focus />
          <Wishing />
          <p className="none">
            {design.id
              ? `${design.name} stays under “Your designs” on the Home page.`
              : 'The example stays on the Home page.'}
          </p>
        </div>
      </section>
    </div>
  );
}

/** What to do with an empty sheet. It goes away once a tool is picked up. */
export function First() {
  const { design, tool, pick } = useStore();
  const { tour, finder, set } = usePanels();
  if (tour !== null || finder || tool !== 'select') return null;
  if (design.arbors.length + design.plates.length > 0) return null;
  const machine = design.kind === 'machine';
  return (
    <section className="first" aria-label="First piece">
      <h2>This is your empty {KITS[design.kind].label.toLowerCase()}</h2>
      <p>Pick the first piece, then click on the sheet to put it there.</p>
      <div>
        <button type="button" className="act" onClick={() => pick('plate')}>
          <Icon name="plate" /> A plate
        </button>
        {machine && (
          <button type="button" className="act" onClick={() => pick('motor')}>
            <Icon name="motor" /> A motor
          </button>
        )}
        <button type="button" className="act" onClick={() => pick('gear', 'spur')}>
          <Icon name="spur" /> A gear
        </button>
      </div>
      <button type="button" className="link" onClick={() => set({ tour: 0 })}>
        New here? Show me how, step by step
      </button>
    </section>
  );
}

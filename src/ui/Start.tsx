import { blank } from '../engine/build';
import { TEMPLATES } from '../engine/templates';
import { loadDesigns } from '../state/designs';
import { resumed, useStore } from '../state/store';
import { PICTURES, Sketch } from './Library';

const KINDS = [
  {
    kind: 'gearbox',
    name: 'Gearbox',
    text: 'You get a motor and one gear. Add gears to make it slower and stronger, or faster.',
  },
  {
    kind: 'watch',
    name: 'Watch',
    text: 'You get a mainspring and a balance wheel. Add gears until the hands keep time.',
  },
  {
    kind: 'clock',
    name: 'Wall clock',
    text: 'You get a weight and a pendulum. Add gears until the hands keep time.',
  },
] as const;

/** The first screen: what to build, before anything else. */
export function Start() {
  const { machine, open, set, past } = useStore();
  const designs = loadDesigns();
  const taken = new Set(designs.map((d) => d.name));

  const begin = (kind: (typeof KINDS)[number]['kind']) => {
    const fresh = blank(kind);
    let name = fresh.name;
    for (let n = 2; taken.has(name); n++) name = `${fresh.name} ${n}`;
    open({ ...fresh, name });
    set({ mode: 'design' });
  };
  const goOn = resumed || past.length > 0;

  return (
    <section className="start scroll" aria-label="Start">
      <div>
        <header>
          <h1>Chronomech</h1>
          {goOn && (
            <button type="button" className="link" onClick={() => set({ start: false, mode: 'design' })}>
              Continue with {machine.name}
            </button>
          )}
        </header>
        <h2>What do you want to build?</h2>
        <ul className="kinds">
          {KINDS.map((k) => (
            <li key={k.kind}>
              <button type="button" className="card" onClick={() => begin(k.kind)}>
                <img src={PICTURES[`./pictures/start-${k.kind}.webp`]} alt="" />
                <b>{k.name}</b>
                <span>{k.text}</span>
                <span className="main">Start building</span>
              </button>
            </li>
          ))}
        </ul>
        <h3>Or open a finished one and change it</h3>
        <ul className="finished">
          {[...designs, ...TEMPLATES.map((t) => t.machine)].map((m) => {
            const id = TEMPLATES.find((t) => t.machine === m)?.id;
            return (
              <li key={m.name + (id ?? '')}>
                <button
                  type="button"
                  onClick={() => {
                    open(m);
                    set({ mode: 'design' });
                  }}
                >
                  {id ? <img src={PICTURES[`./pictures/${id}.webp`]} alt="" /> : <Sketch machine={m} />}
                  <span>{m.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

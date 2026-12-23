import { useState } from 'react';
import { blank } from '../engine/build';
import type { Machine } from '../engine/machine';
import { TEMPLATES } from '../engine/templates';
import { deleteDesign, freeName, loadDesigns, saveDesign, storeCurrent } from '../state/designs';
import { useStore } from '../state/store';
import { Back } from './Back';
import { Icon } from './Icon';
import { Sketch } from './Sketch';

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

const PICTURES = import.meta.glob<string>('./pictures/*.webp', {
  eager: true,
  import: 'default',
  query: '?inline',
});

/** The first screen: what to build, before anything else. The way in to every design. */
export function Start() {
  const { machine, opened, open, set } = useStore();
  const [designs, setDesigns] = useState(loadDesigns);
  const [deleted, setDeleted] = useState<Machine | null>(null);

  const begin = (kind: (typeof KINDS)[number]['kind']) => {
    const fresh = blank(kind);
    open({ ...fresh, name: freeName(fresh.name) });
  };
  const discard = (design: Machine) => {
    deleteDesign(design.id ?? '');
    setDesigns(loadDesigns());
    setDeleted(design);
    if (design.id !== machine.id) return;
    storeCurrent(null);
    set({ opened: false });
  };
  const restore = (design: Machine) => {
    saveDesign(design);
    setDesigns(loadDesigns());
    setDeleted(null);
    if (design.id !== machine.id) return;
    storeCurrent(design);
    set({ opened: true });
  };

  return (
    <section className="start scroll" aria-label="Start">
      <div>
        <header>
          {opened && <Back label={`Back to ${machine.name}`} onClick={() => set({ start: false })} />}
          <h1>Chronomech</h1>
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
        {(designs.length > 0 || deleted) && <h3>Your designs</h3>}
        {designs.length > 0 && (
          <ul className="finished">
            {designs.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => open(d)}>
                  <Sketch machine={d} />
                  <span>{d.name}</span>
                </button>
                <button
                  type="button"
                  className="round"
                  aria-label={`Delete ${d.name}`}
                  onClick={() => discard(d)}
                >
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {deleted && (
          <p className="deleted" role="status">
            {deleted.name} is deleted.{' '}
            <button type="button" className="link" onClick={() => restore(deleted)}>
              Bring it back
            </button>
          </p>
        )}
        <h3>Or open a finished one and change it</h3>
        <ul className="finished">
          {TEMPLATES.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => open(t.machine)}>
                <img src={PICTURES[`./pictures/${t.id}.webp`]} alt="" />
                <span>{t.machine.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

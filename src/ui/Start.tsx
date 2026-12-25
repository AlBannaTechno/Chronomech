import { useEffect, useState } from 'react';
import { type Design, KITS, type Kind } from '../engine/design';
import { EXAMPLES } from '../engine/examples';
import {
  deleteDesign,
  freeName,
  lasting,
  loadDesigns,
  newId,
  onStorage,
  saveDesign,
  storeCurrent,
} from '../state/designs';
import { chooseFile } from '../state/files';
import { useStore } from '../state/store';
import { Icon } from './Icon';
import { Sketch } from './Sketch';

const TEXT: Record<Kind, string> = {
  watch:
    'A movement that lies flat. Teeth from 0.06 mm module, plates of about 30 mm, a mainspring and a balance.',
  clock:
    'A movement that stands. Larger wheels, driven by a weight or a spring, with a pendulum or a balance.',
  machine: 'Spur, helical, bevel, worm, ring and planetary gears between a motor and its load.',
};

/** The first screen: an empty drawing, one's own designs, or an example. */
export function Start() {
  const { design, opened, open, begin, set } = useStore();
  const [designs, setDesigns] = useState(loadDesigns);
  const [deleted, setDeleted] = useState<Design | null>(null);

  // Designs from an earlier visit can arrive a moment after the page.
  useEffect(() => onStorage(() => setDesigns(loadDesigns())), []);

  const discard = (d: Design) => {
    deleteDesign(d.id ?? '');
    setDesigns(loadDesigns());
    setDeleted(d);
    if (d.id !== design.id) return;
    storeCurrent(null);
    set({ opened: false });
  };
  const restore = (d: Design) => {
    saveDesign(d);
    setDesigns(loadDesigns());
    setDeleted(null);
    if (d.id !== design.id) return;
    storeCurrent(d.id ?? null);
    set({ opened: true });
  };
  const copy = (d: Design) => {
    saveDesign({ ...d, id: newId(), name: freeName(d.name) });
    setDesigns(loadDesigns());
  };

  return (
    <section className="start scroll" aria-label="Start">
      <div>
        <header>
          <h1>Chronomech</h1>
          {opened && (
            <button type="button" className="plain" onClick={() => set({ start: false })}>
              <Icon name="back" /> Back to {design.name}
            </button>
          )}
          <button
            type="button"
            className="plain"
            title="Or drop it anywhere on this page"
            onClick={chooseFile}
          >
            <Icon name="file" /> Open a file
          </button>
        </header>
        <h2>New drawing</h2>
        <ul className="kinds">
          {(Object.keys(KITS) as Kind[]).map((kind) => (
            <li key={kind}>
              <button type="button" onClick={() => begin(kind)}>
                <Icon name={({ watch: 'hands', clock: 'pendulum', machine: 'spur' } as const)[kind]} />
                <b>{KITS[kind].label}</b>
                <span>{TEXT[kind]}</span>
              </button>
            </li>
          ))}
        </ul>
        {(designs.length > 0 || deleted) && <h2>Your designs</h2>}
        {designs.length > 0 && (
          <ul className="files">
            {designs.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => open(d)}>
                  <Sketch design={d} />
                  <b>{d.name}</b>
                  <small>
                    {KITS[d.kind].label}, {d.arbors.length} {d.arbors.length === 1 ? 'arbor' : 'arbors'}
                  </small>
                </button>
                <span className="file-tools">
                  <button
                    type="button"
                    title="Make a copy"
                    aria-label={`Copy ${d.name}`}
                    onClick={() => copy(d)}
                  >
                    <Icon name="copy" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    aria-label={`Delete ${d.name}`}
                    onClick={() => discard(d)}
                  >
                    <Icon name="bin" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {deleted && (
          <p role="status">
            {deleted.name} is deleted.{' '}
            <button type="button" className="link" onClick={() => restore(deleted)}>
              Bring it back
            </button>
          </p>
        )}
        {!lasting() && (
          <p className="none">
            This browser does not allow saving here. Your designs stay until you close or reload the page.
          </p>
        )}
        <h2>Examples to open and change</h2>
        <ul className="files">
          {EXAMPLES.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => open(e.design)}>
                <Sketch design={e.design} />
                <b>{e.design.name}</b>
                <small>{KITS[e.design.kind].label}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

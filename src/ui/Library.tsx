import { useRef, useState } from 'react';
import { Drivetrain } from '../engine/drivetrain';
import type { Machine } from '../engine/machine';
import { TEMPLATES } from '../engine/templates';
import { deleteDesign, loadDesigns, saveDesign } from '../state/designs';
import { useStore } from '../state/store';
import { TextField } from './Fields';
import { ratio } from './format';

const summary = (m: Machine) => {
  const { reduction } = new Drivetrain(m);
  const parts = m.gears.length + m.planetaries.length;
  return `${parts} ${parts === 1 ? 'gear part' : 'gear parts'}, ${reduction === null ? 'not connected' : ratio(reduction)}`;
};

/** Name of the open design, with saving and a list of designs to open. */
export function Library() {
  const { machine, edit, open } = useStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const [designs, setDesigns] = useState<Machine[]>([]);
  const [message, setMessage] = useState('');

  const show = () => {
    setDesigns(loadDesigns());
    dialog.current?.showModal();
  };
  const choose = (m: Machine) => {
    open(m);
    dialog.current?.close();
  };
  const save = () => {
    const replaced = loadDesigns().some((d) => d.name === machine.name);
    const ok = saveDesign(machine);
    setMessage(
      !ok ? 'This browser did not allow saving.' : replaced ? 'Saved over the earlier version.' : 'Saved.',
    );
    setTimeout(() => setMessage(''), 3000);
  };

  return (
    <div className="library">
      <TextField
        id="design-name"
        label="Design name"
        value={machine.name}
        onChange={(name) => edit({ ...machine, name })}
      />
      <div className="pair">
        <button type="button" onClick={save}>
          Save
        </button>
        <button type="button" onClick={show}>
          Open or new
        </button>
      </div>
      <p role="status">{message}</p>

      <dialog ref={dialog} aria-labelledby="library-title">
        <header>
          <h2 id="library-title">Open a design</h2>
          <button type="button" className="link" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </header>
        <h3>Start from</h3>
        <ul>
          {TEMPLATES.map((t) => (
            <li key={t.machine.name}>
              <button type="button" onClick={() => choose(t.machine)}>
                <b>{t.machine.name}</b>
                <span>{t.note}</span>
              </button>
            </li>
          ))}
        </ul>
        <h3>Saved in this browser</h3>
        {designs.length === 0 && <p>Nothing saved yet.</p>}
        <ul>
          {designs.map((d) => (
            <li key={d.name}>
              <button type="button" onClick={() => choose(d)}>
                <b>{d.name}</b>
                <span>{summary(d)}</span>
              </button>
              <button
                type="button"
                className="link"
                aria-label={`Delete ${d.name}`}
                onClick={() => {
                  deleteDesign(d.name);
                  setDesigns(loadDesigns());
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </div>
  );
}

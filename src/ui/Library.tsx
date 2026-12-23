import { useState } from 'react';
import { type Machine, partsOf } from '../engine/machine';
import { TEMPLATES } from '../engine/templates';
import { deleteDesign, loadDesigns, saveDesign } from '../state/designs';
import { useStore } from '../state/store';
import { TextField } from './Fields';
import { Icon } from './Icon';

export const PICTURES = import.meta.glob<string>('./pictures/*.webp', {
  eager: true,
  import: 'default',
  query: '?inline',
});

/** All machines that can be opened, with a picture of each. */
export function Library() {
  const { machine, mode, edit, open, set } = useStore();
  const [designs, setDesigns] = useState<Machine[]>(loadDesigns);
  const [message, setMessage] = useState('');

  const save = () => {
    const replaced = designs.some((d) => d.name === machine.name);
    const ok = saveDesign(machine);
    setDesigns(loadDesigns());
    setMessage(
      !ok ? 'This browser did not allow saving.' : replaced ? 'Saved over the earlier version.' : 'Saved.',
    );
    setTimeout(() => setMessage(''), 3000);
  };

  return (
    <div className="library">
      {mode === 'design' && (
        <div className="save">
          <TextField
            id="design-name"
            label="Design name"
            value={machine.name}
            onChange={(name) => edit({ ...machine, name })}
          />
          <button type="button" onClick={save}>
            Save
          </button>
          <p role="status">{message}</p>
        </div>
      )}
      <div className="scroll">
        <button type="button" className="new" onClick={() => set({ start: true })}>
          <Icon name="add" />
          New design
        </button>
        <ul>
          {TEMPLATES.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                aria-pressed={machine.name === t.machine.name}
                onClick={() => open(t.machine)}
              >
                <img src={PICTURES[`./pictures/${t.id}.webp`]} alt="" />
                <span>
                  <b>{t.machine.name}</b>
                  <small>{t.kind}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {designs.length > 0 && <h3>Saved in this browser</h3>}
        <ul>
          {designs.map((d) => (
            <li key={d.name}>
              <button type="button" aria-pressed={machine.name === d.name} onClick={() => open(d)}>
                <Sketch machine={d} />
                <span>
                  <b>{d.name}</b>
                  <small>{partsOf(d).length} parts</small>
                </span>
              </button>
              <button
                type="button"
                className="discard"
                aria-label={`Delete ${d.name}`}
                onClick={() => {
                  deleteDesign(d.name);
                  setDesigns(loadDesigns());
                }}
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** A design of one's own has no photograph, so its gears are drawn from the plan instead. */
export function Sketch({ machine }: { machine: Machine }) {
  const wheels = [
    ...machine.gears.map((g) => ({ id: g.id, shaft: g.shaftId, r: (g.teeth * g.module) / 2 })),
    ...machine.planetaries.map((p) => ({
      id: p.id,
      shaft: p.sunShaftId,
      r: ((p.sunTeeth + 2 * p.planetTeeth) * p.module) / 2,
    })),
  ].flatMap((w) => {
    const shaft = machine.shafts.find((s) => s.id === w.shaft);
    return shaft ? [{ ...w, x: shaft.x, y: -shaft.y }] : [];
  });
  const left = Math.min(0, ...wheels.map((w) => w.x - w.r));
  const right = Math.max(1, ...wheels.map((w) => w.x + w.r));
  const top = Math.min(0, ...wheels.map((w) => w.y - w.r));
  const bottom = Math.max(1, ...wheels.map((w) => w.y + w.r));
  const size = Math.hypot(right - left, bottom - top) * 1.02;
  const box = [(left + right - size) / 2, (top + bottom - size) / 2, size, size].join(' ');
  return (
    <svg className="sketch" viewBox={box} aria-hidden="true">
      {wheels.map((w) => (
        <circle key={w.id} cx={w.x} cy={w.y} r={w.r} />
      ))}
    </svg>
  );
}

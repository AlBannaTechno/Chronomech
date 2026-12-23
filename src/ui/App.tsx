import { useEffect } from 'react';
import { removePart } from '../engine/edit';
import { BRAKE, MOTOR } from '../engine/machine';
import { type Mode, useStore } from '../state/store';
import { DesignDock } from './DesignDock';
import { Dock } from './Dock';
import { Editor } from './Editor';
import { Inspector } from './Inspector';
import { Library } from './Library';
import { PartsList } from './PartsList';
import { ShaftBand } from './ShaftBand';
import { Stage } from './Stage';
import { ViewBar } from './ViewBar';

const MODES: { id: Mode; label: string }[] = [
  { id: 'run', label: 'Run' },
  { id: 'design', label: 'Design' },
];

function onKey(e: KeyboardEvent) {
  const { mode, machine, selected, running, set, edit, undo, redo } = useStore.getState();
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('dialog, select, input:not([type="range"], [type="radio"])')) return;

  if (e.code === 'Escape') set({ selected: null });
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if (mode === 'design' && (e.code === 'Backspace' || e.code === 'Delete')) {
    if (selected && selected !== MOTOR && selected !== BRAKE) edit(removePart(machine, selected), null);
  } else if (mode === 'run' && e.code === 'Space' && !target?.closest('button, input')) {
    e.preventDefault();
    set({ running: !running });
  }
}

export function App() {
  const mode = useStore((s) => s.mode);
  const name = useStore((s) => s.machine.name);
  const set = useStore((s) => s.set);

  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <main data-mode={mode}>
      <Stage />
      <div className="left">
        <header>
          <h1>Chronomech</h1>
          {mode === 'run' && <p>{name}</p>}
        </header>
        <fieldset className="segments modes">
          <legend className="sr">Mode</legend>
          {MODES.map((m) => (
            <label key={m.id}>
              <input type="radio" name="mode" checked={mode === m.id} onChange={() => set({ mode: m.id })} />
              <span>{m.label}</span>
            </label>
          ))}
        </fieldset>
        {mode === 'design' && <Library />}
        <PartsList />
      </div>
      <ViewBar />
      {mode === 'design' ? <Editor /> : <Inspector />}
      <footer>
        <ShaftBand />
        {mode === 'design' ? <DesignDock /> : <Dock />}
      </footer>
    </main>
  );
}

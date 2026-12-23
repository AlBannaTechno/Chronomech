import { useEffect, useState } from 'react';
import { removePart } from '../engine/edit';
import { BRAKE, MOTOR } from '../engine/machine';
import { type Mode, useStore } from '../state/store';
import { Choice } from './Choice';
import { DesignDock } from './DesignDock';
import { Dock } from './Dock';
import { Editor } from './Editor';
import { Inspector } from './Inspector';
import { Library } from './Library';
import { PartsList } from './PartsList';
import { Rail } from './Rail';
import { ShaftBand } from './ShaftBand';
import { Stage } from './Stage';
import { endTour, moveTour } from './Tour';
import { ViewBar } from './ViewBar';

const MODES = [
  { value: 'run', label: 'Run' },
  { value: 'design', label: 'Design' },
] as const;
type Panel = 'machines' | 'parts';
const PANELS: { id: Panel; label: string }[] = [
  { id: 'machines', label: 'Machines' },
  { id: 'parts', label: 'Parts' },
];

function onKey(e: KeyboardEvent) {
  const { mode, machine, selected, running, tour, wide, set, edit, undo, redo } = useStore.getState();
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('select, input:not([type="range"], [type="radio"])')) return;

  if (e.code === 'Escape') {
    if (tour !== null) endTour();
    else if (selected) set({ selected: null });
    else if (wide) set({ wide: false });
  } else if (tour !== null && e.code === 'ArrowRight' && !target?.closest('input')) moveTour(1);
  else if (tour !== null && e.code === 'ArrowLeft' && !target?.closest('input')) moveTour(-1);
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if (mode === 'design' && !machine.clock && (e.code === 'Backspace' || e.code === 'Delete')) {
    if (selected && selected !== MOTOR && selected !== BRAKE) edit(removePart(machine, selected), null);
  } else if (mode === 'run' && e.code === 'Space' && !target?.closest('button, input')) {
    e.preventDefault();
    set({ running: !running });
  }
}

export function App() {
  const { mode, wide, tour, selected, set } = useStore();
  // Closed at first on small windows, where the list would cover the model.
  const [panel, setPanel] = useState<Panel | null>(() => (window.innerWidth < 1100 ? null : 'machines'));

  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const change = (next: Mode) => {
    // Leaving the tour puts back what it changed.
    if (tour !== null) endTour();
    set({ mode: next, wide: false, slice: 0 });
    if (panel) setPanel(next === 'design' ? 'parts' : 'machines');
  };

  return (
    <main
      data-mode={mode}
      data-wide={wide}
      data-detail={mode === 'design' || tour !== null || selected !== null}
    >
      <Stage />
      <div className="left card">
        <h1>Chronomech</h1>
        <Choice name="mode" legend="Mode" quiet value={mode} options={MODES} onChange={change} />
        <div className="tabs">
          {PANELS.map((p) => (
            <button
              type="button"
              key={p.id}
              aria-expanded={panel === p.id}
              onClick={() => setPanel(panel === p.id ? null : p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        {panel === 'machines' && <Library />}
        {panel === 'parts' && <PartsList />}
      </div>
      <Rail />
      <ViewBar />
      {mode === 'design' ? <Editor /> : <Inspector />}
      <footer className="card">
        <ShaftBand />
        {mode === 'design' ? <DesignDock /> : <Dock />}
      </footer>
    </main>
  );
}

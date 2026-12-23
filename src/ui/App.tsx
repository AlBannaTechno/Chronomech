import { useEffect, useState } from 'react';
import { canRemove, removePart } from '../engine/edit';
import { type Mode, useStore } from '../state/store';
import { Back } from './Back';
import { Choice } from './Choice';
import { DesignDock } from './DesignDock';
import { Dock } from './Dock';
import { Editor } from './Editor';
import { Icon } from './Icon';
import { Inspector } from './Inspector';
import { closeTop, goHome, useBrowserBack } from './navigate';
import { PartsList } from './PartsList';
import { Rail } from './Rail';
import { ShaftBand } from './ShaftBand';
import { Stage } from './Stage';
import { Start } from './Start';
import { endTour, moveTour } from './Tour';
import { Carried, Tray } from './Tray';
import { ViewBar } from './ViewBar';

const MODES = [
  { value: 'design', label: 'Build' },
  { value: 'run', label: 'Run' },
] as const;
type Panel = 'add' | 'parts';
const PANELS: { id: Panel; label: string }[] = [
  { id: 'add', label: 'Add' },
  { id: 'parts', label: 'Parts' },
];

function onKey(e: KeyboardEvent) {
  const { mode, machine, selected, running, tour, start, set, edit, undo, redo } = useStore.getState();
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('select, input:not([type="range"], [type="radio"])')) return;

  if (start) return;
  if (e.code === 'Escape') {
    closeTop();
  } else if (tour !== null && e.code === 'ArrowRight' && !target?.closest('input')) moveTour(1);
  else if (tour !== null && e.code === 'ArrowLeft' && !target?.closest('input')) moveTour(-1);
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if (mode === 'design' && (e.code === 'Backspace' || e.code === 'Delete')) {
    if (selected && canRemove(machine, selected)) edit(removePart(machine, selected), null);
  } else if (mode === 'run' && e.code === 'Space' && !target?.closest('button, input')) {
    e.preventDefault();
    set({ running: !running });
  }
}

export function App() {
  useBrowserBack();
  const { mode, wide, tour, selected, start, set } = useStore();
  const [panel, setPanel] = useState<Panel | null>(() => 'add');

  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The way back from running to building is also the way back to the tray.
  useEffect(() => {
    setPanel((open) => open && (mode === 'design' ? 'add' : 'parts'));
  }, [mode]);

  const change = (next: Mode) => {
    // Leaving the tour puts back what it changed.
    if (tour !== null) endTour();
    set({ mode: next, wide: false, slice: 0 });
  };
  if (start)
    return (
      <main>
        <Stage />
        <Start />
      </main>
    );

  return (
    <main
      data-mode={mode}
      data-wide={wide}
      data-panel={panel !== null}
      data-detail={tour !== null || selected !== null}
    >
      <Stage />
      <div className="left card">
        <div className="top">
          <Back label="Home" onClick={goHome} />
          <h1>Chronomech</h1>
          <Choice name="mode" legend="Mode" quiet value={mode} options={MODES} onChange={change} />
        </div>
        <div className="tabs">
          {PANELS.filter((p) => mode === 'design' || p.id !== 'add').map((p) => (
            <button
              type="button"
              key={p.id}
              aria-expanded={panel === p.id}
              onClick={() => setPanel(panel === p.id ? null : p.id)}
            >
              {p.label}
            </button>
          ))}
          {panel && (
            <button
              type="button"
              className="round"
              aria-label="Hide this list"
              onClick={() => setPanel(null)}
            >
              <Icon name="hide" />
            </button>
          )}
        </div>
        {panel === 'add' && mode === 'design' && <Tray />}
        {panel === 'parts' && <PartsList />}
      </div>
      {wide && (
        <div className="leave card">
          <Back />
        </div>
      )}
      <Rail />
      <ViewBar />
      {mode === 'design' ? <Editor /> : <Inspector />}
      <footer className="card">
        {mode === 'design' ? (
          <DesignDock />
        ) : (
          <>
            <ShaftBand />
            <Dock />
          </>
        )}
      </footer>
      <Carried />
    </main>
  );
}

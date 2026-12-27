import { useEffect, useState } from 'react';
import { useFirst } from '../../state/first';
import { FIVE } from '../engine/five';
import { useStore } from '../store';
import { Back } from './Back';
import { Dock } from './Dock';
import { Icon } from './Icon';
import { Inspector } from './Inspector';
import { closeTop, goHome } from './leave';
import { Own, targetOf } from './Own';
import { PartsList } from './PartsList';
import { Rail } from './Rail';
import { ShaftBand } from './ShaftBand';
import { Stage } from './Stage';
import { moveTour } from './Tour';
import { ViewBar } from './ViewBar';

function onKey(e: KeyboardEvent) {
  const { running, tour, set } = useStore.getState();
  const target = targetOf(e);
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Escape') {
    if (!closeTop()) goHome();
  } else if (target?.closest('select, input')) return;
  else if (tour !== null && e.code === 'ArrowRight') moveTour(1);
  else if (tour !== null && e.code === 'ArrowLeft') moveTour(-1);
  else if (e.code === 'Space' && !target?.closest('button')) set({ running: !running });
  else return;
  e.preventDefault();
}

/** The machines that Chronomech began with, as they were: one model in the whole window, running. */
export default function Show() {
  const { wide, tour, selected, machine } = useStore();
  const [parts, setParts] = useState(() => window.innerWidth >= 1100);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <Own>
      <main
        className="first"
        data-wide={wide}
        data-panel={parts}
        data-detail={tour !== null || selected !== null}
      >
        <Stage key={machine.name} />
        <div className="left card">
          <div className="top">
            <Back label="Home" onClick={goHome} />
            <h1>Chronomech</h1>
            <Others />
          </div>
          <div className="tabs">
            <button type="button" aria-expanded={parts} onClick={() => setParts(!parts)}>
              Parts
            </button>
            {parts && (
              <button
                type="button"
                className="round"
                aria-label="Hide this list"
                onClick={() => setParts(false)}
              >
                <Icon name="hide" />
              </button>
            )}
          </div>
          {parts && <PartsList />}
        </div>
        {wide && (
          <div className="leave card">
            <Back />
          </div>
        )}
        <Rail />
        <ViewBar />
        <Inspector />
        <footer className="card">
          <ShaftBand />
          <Dock />
        </footer>
      </main>
    </Own>
  );
}

/** Goes from one of the five to another without the way over the start screen. */
function Others() {
  const machine = useStore((s) => s.machine);
  return (
    <select
      aria-label="Machine"
      value={FIVE.find((f) => f.machine === machine)?.id}
      onChange={(e) => useFirst.setState({ shown: e.target.value })}
    >
      {FIVE.map((f) => (
        <option key={f.id} value={f.id}>
          {f.machine.name}
        </option>
      ))}
    </select>
  );
}

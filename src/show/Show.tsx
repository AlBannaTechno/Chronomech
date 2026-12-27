import { useEffect, useState } from 'react';
import { Back } from '../first/ui/Back';
import { Icon } from '../first/ui/Icon';
import { Own, targetOf } from '../first/ui/Own';
import { closeShow, lookAt, useShow } from '../state/show';
import { useStore } from '../state/store';
import { Band } from './Band';
import { Dock } from './Dock';
import { Inspector } from './Inspector';
import { Parts } from './Parts';
import { Rail, ViewBar } from './Rail';
import { Stage } from './Stage';
import looks from './show.css?inline';
import { endTour, moveTour } from './Tour';

/** Closes whatever lies on top of the model. False when there is nothing. */
function closeTop(): boolean {
  const { tour, wide } = useShow.getState();
  if (tour !== null) endTour();
  else if (wide) useShow.setState({ wide: false });
  else if (useStore.getState().selection.length > 0) lookAt(null);
  else return false;
  return true;
}

function onKey(e: KeyboardEvent) {
  const { running, set } = useStore.getState();
  const { tour } = useShow.getState();
  const target = targetOf(e);
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Escape') {
    if (!closeTop()) closeShow();
  } else if (target?.closest('select, input')) return;
  else if (tour !== null && e.code === 'ArrowRight') moveTour(1);
  else if (tour !== null && e.code === 'ArrowLeft') moveTour(-1);
  else if (e.code === 'Space' && !target?.closest('button')) set({ running: !running });
  else return;
  e.preventDefault();
}

/** The design that is open, in the whole window: to look at from all sides and to try out. */
export default function Show() {
  const { wide, tour } = useShow();
  const selected = useStore((s) => s.selection.length > 0);
  const [parts, setParts] = useState(() => window.innerWidth >= 1100);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <Own more={looks}>
      <main className="first" data-wide={wide} data-panel={parts} data-detail={tour !== null || selected}>
        <Stage />
        <div className="left card">
          <div className="top">
            <Back label="Back to editing" onClick={closeShow} />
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
          {parts && <Parts />}
        </div>
        {wide && (
          <div className="leave card">
            <Back label="Show the panels" onClick={() => useShow.setState({ wide: false })} />
          </div>
        )}
        <Rail />
        <ViewBar />
        <Inspector />
        <footer className="card">
          <Band />
          <Dock />
        </footer>
      </main>
    </Own>
  );
}

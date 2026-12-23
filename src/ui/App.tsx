import { useEffect } from 'react';
import { Drivetrain } from '../engine/drivetrain';
import { reductionDrive } from '../engine/machines/reductionDrive';
import { useStore } from '../state/store';
import { Dock } from './Dock';
import { Inspector } from './Inspector';
import { PartsList } from './PartsList';
import { ShaftBand } from './ShaftBand';
import { Stage } from './Stage';
import { ViewBar } from './ViewBar';

const machine = reductionDrive;
/** Solved once for ratios and meshes. The 3D view runs its own copy through time. */
const train = new Drivetrain(machine);

export function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { running, set } = useStore.getState();
      const onControl = e.target instanceof Element && e.target.closest('button, input');
      if (e.code === 'Space' && !onControl) {
        e.preventDefault();
        set({ running: !running });
      }
      if (e.code === 'Escape') set({ selected: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <main>
      <Stage machine={machine} />
      <div className="left">
        <header>
          <h1>Chronomech</h1>
          <p>{machine.name}</p>
        </header>
        <PartsList machine={machine} />
      </div>
      <ViewBar />
      <Inspector train={train} />
      <footer>
        <ShaftBand train={train} />
        <Dock machine={machine} />
      </footer>
    </main>
  );
}

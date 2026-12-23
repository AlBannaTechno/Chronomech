import { useEffect } from 'react';
import { Drivetrain } from '../engine/drivetrain';
import { reductionDrive } from '../engine/machines/reductionDrive';
import { useStore } from '../state/store';
import { Controls } from './Controls';
import { fixed } from './format';
import { Inspector } from './Inspector';
import { PowerRibbon } from './PowerRibbon';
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
      if (e.code === 'Escape') set({ selectedGear: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <main>
      <Stage machine={machine} />
      <header className="title">
        <h1>Chronomech</h1>
        <p>
          {machine.name}, {fixed(train.reduction, 0)} to 1
        </p>
      </header>
      <ViewBar />
      <Controls machine={machine} />
      <Inspector train={train} />
      <PowerRibbon train={train} />
    </main>
  );
}

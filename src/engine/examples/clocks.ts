import { addEscapement, addMotionWork, addPlate, addWeight, rename } from '../compose';
import type { Design } from '../design';
import { Drawing } from './drawing';

export function wallClock(): Design {
  const d = new Drawing('clock', 'Wall clock with a pendulum');
  d.take(addPlate(d.design, { type: 'round', radius: 90 }, { x: 0, y: 0 }), 'Back plate');
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 8, 1);
  const great = d.beside(pinion.id, 200, 'Great wheel', 96);
  d.design = rename(d.design, great.arbor, 'Great arbor');
  const wheel = d.on(centre, 'Centre wheel', 96, 0.8);
  const third = d.beside(wheel.id, 60, 'Third pinion', 8);
  d.design = rename(d.design, third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 80, 0.7);
  const last = d.beside(thirdWheel.id, 155, 'Escape pinion', 8);
  d.design = rename(d.design, last.arbor, 'Escape arbor');
  d.take(addEscapement(d.design, last.arbor));
  d.take(addWeight(d.design, great.arbor));
  d.take(addPlate(d.design, { type: 'round', radius: 90 }, { x: 0, y: 0 }), 'Front plate');
  d.take(addMotionWork(d.design, centre));
  return d.design;
}

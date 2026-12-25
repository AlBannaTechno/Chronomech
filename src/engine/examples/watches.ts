import { addEscapement, addMotionWork, addPlate, addSpring, rename } from '../compose';
import type { Design } from '../design';
import { Drawing } from './drawing';

/** Barrel, centre wheel, third, fourth, escape wheel and a balance at 18,000 beats an hour. */
export function handWatch(): Design {
  const d = new Drawing('watch', 'Hand-wound watch');
  d.take(addPlate(d.design, { type: 'round', radius: 15 }, { x: 0, y: 0 }));
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 10, 0.16);
  const barrel = d.beside(pinion.id, 125, 'Barrel wheel', 80);
  d.design = rename(d.design, barrel.arbor, 'Barrel arbor');
  d.take(addSpring(d.design, barrel.arbor));
  const wheel = d.on(centre, 'Centre wheel', 80, 0.11);
  const third = d.beside(wheel.id, 10, 'Third pinion', 10);
  d.design = rename(d.design, third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 75, 0.1);
  const fourth = d.beside(thirdWheel.id, 262, 'Fourth pinion', 10);
  d.design = rename(d.design, fourth.arbor, 'Fourth arbor');
  const fourthWheel = d.on(fourth.arbor, 'Fourth wheel', 80, 0.09);
  const last = d.beside(fourthWheel.id, 235, 'Escape pinion', 8);
  d.design = rename(d.design, last.arbor, 'Escape arbor');
  d.take(addEscapement(d.design, last.arbor));
  d.bridge('Barrel bridge', [barrel.arbor]);
  d.bridge('Train bridge', [centre, third.arbor, fourth.arbor]);
  d.bridge('Escape bridge', [last.arbor]);
  d.bridge('Lever bridge', [d.staff('Lever')]);
  d.bridge('Balance cock', [d.staff('Balance')]);
  d.take(addMotionWork(d.design, centre));
  return d.design;
}

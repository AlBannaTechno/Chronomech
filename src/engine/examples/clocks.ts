import { addEscapement, addMotionWork, addPlate, addSpring, addWeight, rename, updatePart } from '../compose';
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

/** A spring clock for a shelf, with a short pendulum that beats three times a second. */
export function shelfClock(name: string): Drawing {
  const d = new Drawing('clock', name);
  d.take(addPlate(d.design, { type: 'round', radius: 102 }, { x: 0, y: 0 }), 'Back plate');
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 8, 1);
  const great = d.beside(pinion.id, 215, 'Barrel wheel', 96);
  d.name(great.arbor, 'Barrel arbor');
  d.take(addSpring(d.design, great.arbor));
  const wheel = d.on(centre, 'Centre wheel', 96, 0.8);
  const third = d.beside(wheel.id, 50, 'Third pinion', 8);
  d.name(third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 120, 0.6);
  const last = d.beside(thirdWheel.id, 165, 'Escape pinion', 8);
  d.name(last.arbor, 'Escape arbor');
  const e = d.take(addEscapement(d.design, last.arbor));
  d.design = updatePart(d.design, e, { pendulum: 110.2, bob: 18 });
  d.take(addPlate(d.design, { type: 'round', radius: 102 }, { x: 0, y: 0 }), 'Front plate');
  d.take(addMotionWork(d.design, centre));
  return d;
}

export function tableClock(): Design {
  const d = shelfClock('Table clock with a moon');
  d.part('moon', d.idOf('Hour pipe'));
  d.part('date', d.idOf('Hour pipe'), undefined, { day: 25 });
  return d.design;
}

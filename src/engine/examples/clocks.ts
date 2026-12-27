import {
  addEscapement,
  addHand,
  addMotionWork,
  addPlate,
  addSpring,
  addWeight,
  rename,
  updateArbor,
  updatePart,
} from '../compose';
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

/**
 * Three hands on one axis. The rod in the middle turns once a minute and carries the seconds hand. Around it, a
 * pipe turns once an hour with the minute hand, and drives the rod through the third wheel, 60 to 1. The hour
 * pipe rides around both. The pendulum swings to and fro once a second, so the seconds hand goes in half seconds.
 */
export function secondsClock(): Design {
  const d = new Drawing('clock', 'Wall clock with a seconds hand');
  d.take(addPlate(d.design, { type: 'round', radius: 100 }, { x: 0, y: 0 }), 'Back plate');
  const rod = d.arbor(0, 0, 'Seconds arbor');
  const wheel = d.on(rod, 'Seconds wheel', 60, 0.9);
  const last = d.beside(wheel.id, 90, 'Escape pinion', 30);
  d.name(last.arbor, 'Escape arbor');
  const e = d.take(addEscapement(d.design, last.arbor));
  // Its swing is wide enough to make it a little slow, so it is a little shorter than for a small swing.
  d.design = updatePart(d.design, e, { pendulum: 248.13 });
  const pinion = d.on(rod, 'Seconds pinion', 11, 1);
  const third = d.beside(pinion.id, 330, 'Third wheel', 66);
  d.name(third.arbor, 'Third arbor');
  const pipe = d.arbor(0, 0, 'Minute pipe');
  d.design = updateArbor(d.design, pipe, { hold: 'sleeve', on: rod, diameter: 4 });
  d.on(pipe, 'Centre wheel', 100, 0.7);
  d.on(third.arbor, 'Third pinion', 10, 0.7);
  const centre = d.on(pipe, 'Centre pinion', 12, 1);
  const great = d.beside(centre.id, 205, 'Great wheel', 96);
  d.name(great.arbor, 'Great arbor');
  d.take(addWeight(d.design, great.arbor));
  d.take(addPlate(d.design, { type: 'round', radius: 100 }, { x: 0, y: 0 }), 'Front plate');
  d.take(addMotionWork(d.design, pipe));
  d.take(addHand(d.design, rod, 'second'));
  return d.design;
}

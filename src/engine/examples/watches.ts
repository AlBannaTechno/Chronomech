import {
  addEscapement,
  addHand,
  addMotionWork,
  addPlate,
  addSpring,
  addTourbillon,
  updateArbor,
  updatePart,
} from '../compose';
import type { Design } from '../design';
import { Drawing } from './drawing';

/** Barrel, centre wheel, third, fourth, escape wheel and a balance at 18,000 beats an hour. */
export function handWatch(): Design {
  const d = new Drawing('watch', 'Hand-wound watch');
  d.take(addPlate(d.design, { type: 'round', radius: 15 }, { x: 0, y: 0 }));
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 10, 0.16);
  const barrel = d.beside(pinion.id, 125, 'Barrel wheel', 80);
  d.name(barrel.arbor, 'Barrel arbor');
  d.take(addSpring(d.design, barrel.arbor));
  const wheel = d.on(centre, 'Centre wheel', 80, 0.11);
  const third = d.beside(wheel.id, 10, 'Third pinion', 10);
  d.name(third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 75, 0.1);
  const fourth = d.beside(thirdWheel.id, 262, 'Fourth pinion', 10);
  d.name(fourth.arbor, 'Fourth arbor');
  const fourthWheel = d.on(fourth.arbor, 'Fourth wheel', 80, 0.09);
  const last = d.beside(fourthWheel.id, 235, 'Escape pinion', 8);
  d.name(last.arbor, 'Escape arbor');
  d.take(addEscapement(d.design, last.arbor));
  d.bridge('Barrel bridge', [barrel.arbor]);
  d.bridge('Train bridge', [centre, third.arbor, fourth.arbor]);
  d.bridge('Escape bridge', [last.arbor]);
  d.bridge('Lever bridge', [d.staff('Lever')]);
  d.bridge('Balance cock', [d.staff('Balance')]);
  d.take(addMotionWork(d.design, centre));
  return d.design;
}

/** Directions of the train on the main plate, degrees. */
interface Layout {
  barrel: number;
  /** From the centre to the third arbor, on to the fourth, and on to the escape arbor. */
  way: [number, number, number];
}

/** Plate, barrel and wheels up to the arbor that turns once a minute. */
function going(name: string, { barrel: at, way }: Layout, module = 0.1) {
  const d = new Drawing('watch', name);
  d.take(addPlate(d.design, { type: 'round', radius: 15 }, { x: 0, y: 0 }));
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 10, 0.16);
  const barrel = d.beside(pinion.id, at, 'Barrel wheel', 80);
  d.name(barrel.arbor, 'Barrel arbor');
  d.take(addSpring(d.design, barrel.arbor));
  const wheel = d.on(centre, 'Centre wheel', 80, 0.11);
  const third = d.beside(wheel.id, way[0], 'Third pinion', 10);
  d.name(third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 75, module);
  const fourth = d.beside(thirdWheel.id, way[1], 'Fourth pinion', 10);
  d.name(fourth.arbor, 'Fourth arbor');
  return { d, centre, barrel: barrel.arbor, third: third.arbor, fourth: fourth.arbor };
}

/** The same with an escape wheel, a balance and the bridges, and a small seconds hand unless it is in the way. */
export function movement(
  name: string,
  layout: Layout,
  pace: { wheel: number; beats: number; torque: number },
  seconds = true,
) {
  const { d, centre, barrel, third, fourth } = going(name, layout);
  const wheel = d.on(fourth, 'Fourth wheel', pace.wheel, pace.wheel > 90 ? 0.08 : 0.09);
  const last = d.beside(wheel.id, layout.way[2], 'Escape pinion', 8);
  d.name(last.arbor, 'Escape arbor');
  d.design = updateArbor(d.design, last.arbor, { diameter: 0.3 });
  const e = d.take(addEscapement(d.design, last.arbor));
  d.design = updatePart(d.design, e, { hz: pace.beats / 7200 });
  d.design = updatePart(d.design, d.idOf('Mainspring'), { torque: pace.torque });
  d.bridge('Barrel bridge', [barrel]);
  d.bridge('Train bridge', [centre, third, fourth]);
  d.bridge('Escape bridge', [last.arbor]);
  d.bridge('Lever bridge', [d.staff('Lever')]);
  d.bridge('Balance cock', [d.staff('Balance')]);
  d.take(addMotionWork(d.design, centre));
  if (seconds) d.take(addHand(d.design, fourth, 'second'));
  return { d, centre, barrel, fourth, pipe: d.idOf('Hour pipe') };
}

export function automatic(): Design {
  const { d, centre, barrel, pipe } = movement(
    'Automatic watch with a date',
    { barrel: 125, way: [302, 231, 170] },
    { wheel: 96, beats: 21600, torque: 0.007 },
  );
  d.part('date', pipe, undefined, { day: 25 });
  d.part('crown', barrel);
  d.part('rotor', centre);
  return d.design;
}

export function moonWatch(): Design {
  const { d, barrel, pipe } = movement(
    'Moon phase watch',
    { barrel: 125, way: [32, 328, 250] },
    { wheel: 80, beats: 18000, torque: 0.006 },
  );
  d.part('moon', pipe);
  d.part('reserve', d.arbor(0, 8, 'Reserve arbor'));
  d.part('crown', barrel);
  return d.design;
}

/** Barrel at twelve, and at six the escapement in its cage. */
export function tourbillon(): Design {
  const { d, centre, barrel, third, fourth } = going('Tourbillon', { barrel: 90, way: [299, 242, 0] }, 0.12);
  d.name(fourth, 'Cage arbor');
  d.take(addTourbillon(d.design, fourth));
  d.bridge('Barrel bridge', [barrel]);
  d.bridge('Train bridge', [centre, third]);
  d.take(addMotionWork(d.design, centre));
  d.part('crown', barrel);
  return d.design;
}

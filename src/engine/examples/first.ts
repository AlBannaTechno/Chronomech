import { type Held, seatAs } from '../build';
import {
  addBrake,
  addEscapement,
  addHand,
  addMotionWork,
  addMotor,
  addPlanetary,
  addPlate,
  addSpring,
  addWeight,
  updateArbor,
  updatePart,
  updatePlate,
} from '../compose';
import type { Design, Plate } from '../design';
import { Drawing } from './drawing';

/**
 * The first five machines that Chronomech ever had, as designs: the same teeth, places and nearly the same tooth sizes as the
 * models in `src/first`, at their real size and with heights at which everything fits. There they are to be looked at, and here to be changed.
 */

/** A pocket watch of 38 mm with small seconds at six. */
export function pocketWatch(): Design {
  const d = new Drawing('watch', 'Vintage pocket watch');
  d.take(addPlate(d.design, { type: 'round', radius: 19 }, { x: 0, y: 0 }));
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 10, 0.2);
  const barrel = d.beside(pinion.id, 122, 'Barrel', 80);
  d.name(barrel.arbor, 'Barrel arbor');
  d.take(addSpring(d.design, barrel.arbor));
  const wheel = d.on(centre, 'Centre wheel', 80, 0.17);
  const third = d.beside(wheel.id, 228.5, 'Third pinion', 10);
  d.name(third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 75, 0.15);
  const fourth = d.beside(thirdWheel.id, 322.6, 'Fourth pinion', 10);
  d.name(fourth.arbor, 'Fourth arbor');
  const fourthWheel = d.on(fourth.arbor, 'Fourth wheel', 80, 0.14);
  const last = d.beside(fourthWheel.id, 14, 'Escape pinion', 8);
  d.name(last.arbor, 'Escape arbor');
  const e = d.take(addEscapement(d.design, last.arbor));
  d.design = updatePart(d.design, e, { radius: 3.1 });
  d.design = updatePart(d.design, e, { direction: 62 });
  d.design = updatePart(d.design, e, { balanceDirection: 62 });
  d.design = updatePart(d.design, e, { balanceRadius: 4.8 });
  // On top, where it is seen, and clear of the centre wheel.
  d.design = updatePart(d.design, e, { balanceAt: 4.4 });
  d.bridge('Barrel bridge', [barrel.arbor]);
  d.bridge('Train bridge', [centre, third.arbor, fourth.arbor]);
  d.bridge('Escape bridge', [last.arbor]);
  d.bridge('Lever bridge', [d.staff('Lever')]);
  d.bridge('Balance cock', [d.staff('Balance')]);
  d.take(addMotionWork(d.design, centre));
  d.take(addHand(d.design, fourth.arbor, 'second'));
  return d.design;
}

/** An automatic wristwatch. The seconds hand sits in the middle, on an arbor inside the one of the minutes. */
export function automaticWristwatch(): Design {
  const d = new Drawing('watch', 'Automatic wristwatch');
  d.take(addPlate(d.design, { type: 'round', radius: 19 }, { x: 0, y: 0 }));
  const fourth = d.arbor(0, 0, 'Fourth arbor');
  const centre = d.arbor(0, 0, 'Centre arbor');
  d.design = updateArbor(d.design, centre, { hold: 'sleeve', on: fourth });
  d.design = updateArbor(d.design, centre, { diameter: 0.7 });
  const pinion = d.on(centre, 'Centre pinion', 10, 0.2);
  const barrel = d.beside(pinion.id, 100, 'Barrel', 80);
  d.name(barrel.arbor, 'Barrel arbor');
  d.take(addSpring(d.design, barrel.arbor));
  const wheel = d.on(centre, 'Centre wheel', 80, 0.17);
  const third = d.beside(wheel.id, 205, 'Third pinion', 10);
  d.name(third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 75, 0.18);
  // Clear of the end of the hollow arbor, so that the wheel meets the pinion that comes out of it.
  d.at(thirdWheel.id, 4.7);
  d.on(fourth, 'Fourth pinion', 10, 0.18);
  const fourthWheel = d.on(fourth, 'Fourth wheel', 96, 0.14);
  const last = d.beside(fourthWheel.id, 318, 'Escape pinion', 8);
  d.name(last.arbor, 'Escape arbor');
  const e = d.take(addEscapement(d.design, last.arbor));
  d.design = updatePart(d.design, e, { teeth: 20 });
  d.design = updatePart(d.design, e, { radius: 2.9 });
  d.design = updatePart(d.design, e, { direction: 30 });
  d.design = updatePart(d.design, e, { balanceDirection: 80 });
  d.design = updatePart(d.design, e, { hz: 4 });
  d.design = updatePart(d.design, e, { balanceRadius: 4 });
  d.design = updatePart(d.design, d.idOf('Mainspring'), { torque: 0.009 });
  d.bridge('Barrel bridge', [barrel.arbor]);
  d.bridge('Train bridge', [fourth, third.arbor]);
  d.bridge('Escape bridge', [last.arbor]);
  d.bridge('Lever bridge', [d.staff('Lever')]);
  d.bridge('Balance cock', [d.staff('Balance')]);
  d.take(addMotionWork(d.design, centre));
  d.take(addHand(d.design, fourth, 'second'));
  d.part('rotor', fourth);
  return d.design;
}

/** A clock for the wall, with a pendulum of 25 cm that ticks twice a second. */
export function pendulumClock(): Design {
  const d = new Drawing('clock', 'Pendulum wall clock');
  d.take(addPlate(d.design, { type: 'round', radius: 110 }, { x: 0, y: 0 }), 'Back plate');
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 8, 1);
  const great = d.beside(pinion.id, 196, 'Great wheel', 96);
  d.name(great.arbor, 'Great arbor');
  const wheel = d.on(centre, 'Centre wheel', 96, 0.8);
  const third = d.beside(wheel.id, 60.4, 'Third pinion', 8);
  d.name(third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 80, 0.7);
  const last = d.beside(thirdWheel.id, 131.9, 'Escape pinion', 8);
  d.name(last.arbor, 'Escape arbor');
  const e = d.take(addEscapement(d.design, last.arbor));
  d.design = updatePart(d.design, e, { pendulum: 248.4 });
  const weight = d.take(addWeight(d.design, great.arbor));
  d.design = updatePart(d.design, weight, { mass: 0.7 });
  d.take(addPlate(d.design, { type: 'round', radius: 110 }, { x: 0, y: 0 }), 'Front plate');
  d.take(addMotionWork(d.design, centre));
  return d.design;
}

/** Bars as slim as in the 3D view. Those at the back carry the legs too and keep their usual width. */
const BARS: Record<'back' | 'front', Partial<Plate>> = {
  back: { thickness: 8 },
  front: { thickness: 5, arm: 7 },
};

/** Three pairs of gears, 60 to 1. In an open frame on a base, as in the 3D view, or lying between two plates. */
export function reductionGearbox(held: Held = 'frame'): Design {
  const open = held === 'frame';
  const d = new Drawing('machine', open ? 'Reduction gearbox' : 'Reduction gearbox with plates');
  const hold = (side: 'back' | 'front', name: string) => {
    const shape = { type: 'rect', width: 610, height: 300 } as const;
    const id = d.take(addPlate(d.design, shape, { x: 145, y: -10 }, 'plate', open), name);
    if (open) d.design = updatePlate(d.design, id, BARS[side]);
  };
  hold('back', open ? 'Back frame' : 'Back plate');
  const input = d.arbor(0, 0, 'Motor shaft');
  const g1 = d.on(input, 'Motor pinion', 34, 1, { width: 14, material: 'steel' });
  const g2 = d.beside(g1.id, 330, 'First wheel', 136, { width: 12, material: 'titanium' });
  d.name(g2.arbor, 'Second shaft');
  const g3 = d.on(g2.arbor, 'Second pinion', 30, 1.5, { width: 18, material: 'steel' });
  const g4 = d.beside(g3.id, 35, 'Second wheel', 120, { width: 16, material: 'brass' });
  d.name(g4.arbor, 'Third shaft');
  const g5 = d.on(g4.arbor, 'Third pinion', 40, 1.5, { width: 20, material: 'steel' });
  const g6 = d.beside(g5.id, 340, 'Output wheel', 150, { width: 18, material: 'bronze' });
  d.name(g6.arbor, 'Output shaft');
  hold('front', open ? 'Front frame' : 'Front plate');
  const motor = d.take(addMotor(d.design, input));
  d.design = updatePart(d.design, motor, { torque: 1.2 });
  d.design = updatePart(d.design, motor, { rpm: 6000 });
  const load = d.take(addBrake(d.design, g6.arbor));
  d.design = updatePart(d.design, load, { torque: 18 });
  return open ? seatAs(d.design, 'base') : d.design;
}

/** Two planetary stages in line, as in a robot joint: 20.25 to 1 in very little space. */
export function planetaryGearhead(held: Held = 'frame'): Design {
  const open = held === 'frame';
  const d = new Drawing('machine', open ? 'Planetary gearhead' : 'Planetary gearhead with plates');
  const hold = (side: 'back' | 'front', name: string) => {
    const shape = open
      ? ({ type: 'rect', width: 160, height: 160 } as const)
      : ({ type: 'round', radius: 80 } as const);
    const id = d.take(addPlate(d.design, shape, { x: 0, y: 0 }, 'plate', open), name);
    if (open) d.design = updatePlate(d.design, id, BARS[side]);
  };
  hold('back', open ? 'Back frame' : 'Housing');
  const input = d.arbor(0, 0, 'Motor shaft');
  const stage = (arbor: string, name: string) => {
    const id = d.take(addPlanetary(d.design, arbor), name);
    for (const patch of [{ sun: 20 }, { planet: 25 }, { module: 1.5 }, { width: 16 }])
      d.design = updatePart(d.design, id, patch);
    const made = d.design.parts.find((p) => p.id === id);
    return made?.kind === 'planetary' ? made.outId : arbor;
  };
  const output = stage(stage(input, 'Planetary 1'), 'Planetary 2');
  d.name(output, 'Output shaft');
  hold('front', open ? 'Front frame' : 'Cover');
  const motor = d.take(addMotor(d.design, input));
  d.design = updatePart(d.design, motor, { torque: 1.2 });
  d.design = updatePart(d.design, motor, { rpm: 6000 });
  const load = d.take(addBrake(d.design, output));
  d.design = updatePart(d.design, load, { torque: 5.9 });
  return open ? seatAs(d.design, 'base') : d.design;
}

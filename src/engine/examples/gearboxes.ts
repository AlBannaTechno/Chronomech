import { addBrake, addMotor, addPlanetary, addPlate, rename, updateArbor, updatePart } from '../compose';
import type { Design } from '../design';
import { Drawing } from './drawing';

export function gearbox(): Design {
  const d = new Drawing('machine', 'Two-stage helical gearbox');
  d.take(addPlate(d.design, { type: 'rect', width: 360, height: 190 }, { x: 0, y: 0 }), 'Housing');
  const input = d.arbor(-110, 0, 'Input shaft');
  const g1 = d.on(input, 'Input pinion', 20, 2, { type: 'helical', width: 18, material: 'steel' });
  const g2 = d.beside(g1.id, 0, 'First gear', 70, { type: 'helical', width: 16 });
  d.design = rename(d.design, g2.arbor, 'Middle shaft');
  const g3 = d.on(g2.arbor, 'Second pinion', 20, 2.5, { type: 'helical', width: 24, material: 'steel' });
  const g4 = d.beside(g3.id, 0, 'Output gear', 64, { type: 'helical', width: 22 });
  d.design = rename(d.design, g4.arbor, 'Output shaft');
  d.take(addPlate(d.design, { type: 'rect', width: 360, height: 190 }, { x: 0, y: 0 }), 'Cover');
  d.take(addMotor(d.design, input));
  const load = d.take(addBrake(d.design, g4.arbor));
  d.design = updatePart(d.design, load, { torque: 3 });
  return d.design;
}

/** A motor lying flat, a worm, and a pair of bevel gears: every way to turn a corner. */
export function angleDrive(): Design {
  const d = new Drawing('machine', 'Worm and bevel drive');
  d.take(addPlate(d.design, { type: 'rect', width: 380, height: 240 }, { x: 0, y: 0 }), 'Base plate');
  const upright = d.arbor(-60, 20, 'Worm wheel shaft');
  const wheel = d.on(upright, 'Worm wheel', 40, 2.5, { width: 20 });
  d.design = updatePart(d.design, wheel.id, { at: 50 });
  const worm = d.beside(wheel.id, 270, 'Worm', 2, { type: 'worm', material: 'steel' });
  d.design = rename(d.design, worm.arbor, 'Motor shaft');
  const b1 = d.on(upright, 'Upright bevel', 24, 3, { type: 'bevel', width: 16, material: 'steel' });
  d.design = updatePart(d.design, b1.id, { at: 72 });
  const b2 = d.beside(b1.id, 0, 'Flat bevel', 36, { type: 'bevel', width: 16 });
  d.design = rename(d.design, b2.arbor, 'Output shaft');
  d.design = updateArbor(d.design, b2.arbor, { from: 25, to: 150 });
  d.take(addMotor(d.design, worm.arbor));
  const load = d.take(addBrake(d.design, b2.arbor));
  d.design = updatePart(d.design, load, { torque: 6 });
  d.take(addPlate(d.design, { type: 'rect', width: 140, height: 140 }, { x: -60, y: 20 }), 'Top plate');
  return d.design;
}

export function planetary(): Design {
  const d = new Drawing('machine', 'Planetary gearbox');
  d.take(addPlate(d.design, { type: 'round', radius: 90 }, { x: 0, y: 0 }), 'Housing');
  const input = d.arbor(0, 0, 'Input shaft');
  const stage = d.take(addPlanetary(d.design, input), 'First stage');
  const out = d.design.parts.find((p) => p.id === stage);
  const middle = out?.kind === 'planetary' ? out.outId : input;
  const second = d.take(addPlanetary(d.design, middle), 'Second stage');
  const last = d.design.parts.find((p) => p.id === second);
  const output = last?.kind === 'planetary' ? last.outId : middle;
  d.take(addPlate(d.design, { type: 'round', radius: 90 }, { x: 0, y: 0 }), 'Cover');
  d.take(addMotor(d.design, input));
  const load = d.take(addBrake(d.design, output));
  d.design = updatePart(d.design, load, { torque: 4 });
  return d.design;
}

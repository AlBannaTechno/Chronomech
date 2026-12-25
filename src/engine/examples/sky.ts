import { addPlate, updateArbor, updatePlate } from '../compose';
import type { Design } from '../design';
import { adviceFor } from '../join';
import { Train } from '../train';
import { Drawing } from './drawing';

/**
 * The Sun and six planets on nested pipes. One turn of the handle is a little less than a month and a half. The
 * gears are those that the app proposes for the arms, in one step.
 */
export function planetarium(): Design {
  const d = new Drawing('machine', 'Planetarium');
  d.design = { ...d.design, pose: 'flat' };
  const base = d.take(addPlate(d.design, { type: 'round', radius: 130 }, { x: 0, y: 0 }), 'Base');
  d.design = updatePlate(d.design, base, { material: 'oak' });
  const axis = d.arbor(0, 0, 'Axis');
  for (let i = 0; i < 7; i++) d.part('planet', axis);
  const shaft = d.arbor(-60, 0, 'Drive shaft');
  d.design = updateArbor(d.design, shaft, { diameter: 8 });
  const wheel = d.on(shaft, 'Worm wheel', 40, 1.25, { width: 6 });
  const worm = d.beside(wheel.id, 180, 'Worm', 4, { type: 'worm' });
  d.design = updateArbor(d.design, worm.arbor, { name: 'Crank shaft', diameter: 8 });
  const handle = d.part('crank', worm.arbor, 'Handle', { at: 112 });
  d.set(handle, 'Length', 34);
  d.set(handle, 'Turned at', 60);
  const made = adviceFor(d.design, new Train(d.design))?.fix?.make();
  if (!made) throw new Error('No gears for the planets');
  d.take(made);
  const top = d.take(addPlate(d.design, { type: 'round', radius: 78 }, { x: 0, y: 0 }), 'Top plate');
  d.design = updatePlate(d.design, top, { material: 'brass', thickness: 5 });
  return d.design;
}

/**
 * Two joints of a robot side by side, each with a motor behind it and an arm with a weight in front. The left one
 * has a thin cup that flexes, and the right one two lobed discs.
 */
export function robotJoint(): Design {
  const d = new Drawing('machine', 'Robot joints');
  d.design = { ...d.design, pose: 'upright' };
  d.take(addPlate(d.design, { type: 'rect', width: 640, height: 150 }, { x: 0, y: 0 }), 'Back plate');
  for (const [kind, x, name] of [
    ['harmonic', -240, 'Left'],
    ['cycloidal', 240, 'Right'],
  ] as const) {
    const shaft = d.arbor(x, 0, `${name} motor shaft`);
    const gear = d.part(kind, shaft, `${name} joint`);
    const part = d.design.parts.find((p) => p.id === gear);
    const out = part?.kind === 'harmonic' || part?.kind === 'cycloidal' ? part.outId : shaft;
    d.name(out, `${name} arm shaft`);
  }
  for (const name of ['Left', 'Right']) d.bridge(`${name} bridge`, [d.staff(`${name} arm shaft`)]);
  for (const [name, turns] of [
    ['Left', 10],
    ['Right', 5],
  ] as const) {
    const motor = d.part('motor', d.idOf(`${name} motor shaft`), `${name} motor`);
    d.set(motor, 'Speed without load', turns * 30);
    d.set(motor, 'Turns to and fro', true);
    d.set(motor, 'Turns each way', turns);
    const arm = d.part('lever', d.idOf(`${name} arm shaft`), `${name} arm`);
    d.set(arm, 'Length', 160);
    d.set(arm, 'At the start, from straight up', 60);
  }
  return d.design;
}

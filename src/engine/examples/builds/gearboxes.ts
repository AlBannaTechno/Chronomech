import { Maker } from '../maker';

export function gearbox(): Maker {
  const m = new Maker('machine', 'Two-stage helical gearbox', 3);
  m.chapter('The housing', 'The lower half of the box, which holds one end of every shaft.');
  m.rect(360, 190, 'Housing');
  m.chapter(
    'The first pair',
    'Helical teeth stand at an angle, so they run more quietly. 20 teeth drive 70.',
  );
  const helical = { type: 'helical' } as const;
  const g1 = m.gear({ ...helical, teeth: 20, module: 2, width: 18, material: 'steel' }, -110, 0, [
    'Input pinion',
    'Input shaft',
  ]);
  const g2 = m.beside(g1, 0, { ...helical, teeth: 70, width: 16 }, ['First gear', 'Middle shaft']);
  m.chapter('The second pair', 'It is slower and carries more, so its teeth are larger. 20 teeth drive 64.');
  const g3 = m.gear(
    { ...helical, teeth: 20, module: 2.5, width: 24, material: 'steel' },
    ...m.at(g2),
    'Second pinion',
  );
  const g4 = m.beside(g3, 0, { ...helical, teeth: 64, width: 22 }, ['Output gear', 'Output shaft']);
  m.chapter(
    'Cover, motor and load',
    'The cover holds the other ends. Then a motor goes on one side and a load on the other.',
  );
  m.rect(360, 190, 'Cover');
  m.free();
  m.tool('motor', -110, 0);
  m.free();
  m.set(m.tool('brake', ...m.at(g4)), { 'Torque it needs': 3 });
  return m;
}

/** A motor lying flat, a worm, and a pair of bevel gears: every way to turn a corner. */
export function angleDrive(): Maker {
  const m = new Maker('machine', 'Worm and bevel drive', 3);
  m.chapter('The base plate', 'One shaft will stand on it, and two will lie over it.');
  m.rect(380, 240, 'Base plate');
  m.chapter(
    'Worm and wheel',
    'The worm is a screw with two threads. A whole turn of it moves the wheel by only two teeth.',
  );
  const wheel = m.gear({ teeth: 40, module: 2.5, width: 20 }, -60, 20, ['Worm wheel', 'Worm wheel shaft']);
  m.set(wheel, { 'Height of its middle': 50 });
  const worm = m.beside(wheel, 270, { type: 'worm', teeth: 2, material: 'steel' }, ['Worm', 'Motor shaft']);
  m.chapter('The bevel gears', 'Cut like a cone, they lead the turning round another corner.');
  const upright = m.gear(
    { type: 'bevel', teeth: 24, module: 3, width: 16, material: 'steel' },
    ...m.at(wheel),
    'Upright bevel',
  );
  m.set(upright, { 'Height of its middle': 72 });
  const flat = m.beside(upright, 0, { type: 'bevel', teeth: 36, width: 16 }, ['Flat bevel', 'Output shaft']);
  m.chapter(
    'Motor and load',
    'The motor goes on the shaft of the worm. The output shaft is made longer for its load.',
  );
  m.selected = worm;
  const [x, y] = m.at(worm);
  m.tool('motor', x - 30, y);
  m.set(m.arborOf(flat), { 'As long as what it carries': false });
  m.ends(m.arborOf(flat), 25, 150);
  const [out, line] = m.at(flat);
  m.set(m.tool('brake', out + 110, line), { 'Torque it needs': 6 });
  m.chapter('The top plate', 'It holds the upper end of the standing shaft.');
  m.rect(140, 140, 'Top plate', -60, 20);
  return m;
}

export function planetary(): Maker {
  const m = new Maker('machine', 'Planetary gearbox', 3);
  m.chapter('Housing and motor', 'Everything sits on one line, so the box can be round.');
  m.round(90, 'Housing');
  m.tool('motor', 0, 0, [undefined, 'Input shaft']);
  m.chapter(
    'Two planetary stages',
    'In each one the sun drives three planets inside a ring that stands still. The planets carry the next shaft round, much slower.',
  );
  m.free();
  m.tool('planetary', 0, 0, 'First stage');
  m.free();
  m.tool('planetary', 0, 0, 'Second stage');
  m.chapter('Load and cover', 'A load goes on the slow end, and the cover closes the box.');
  m.free();
  m.set(m.tool('brake', 0, 0), { 'Torque it needs': 4 });
  m.round(90, 'Cover');
  return m;
}

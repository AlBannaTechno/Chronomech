import { Maker } from '../maker';

/** The Sun and six planets on nested pipes. One turn of the handle is a little less than a month and a half. */
export function planetarium(): Maker {
  const m = new Maker('machine', 'Planetarium', 2);
  m.chapter('The base', 'A round plate of oak that lies on the table.');
  m.pose('flat');
  m.set(m.round(130, 'Base'), { Material: 'oak' });
  m.chapter('Sun and planets', 'Seven arms on one axis, each on a pipe of its own around the one before.');
  const axis = m.arbor(0, 0, 'Axis');
  for (let i = 0; i < 7; i++) {
    m.selected = axis;
    m.tool('planet', 0, 0);
  }
  m.chapter('The handle', 'It turns a worm with four threads, and the worm turns the drive shaft.');
  m.free();
  const wheel = m.gear({ teeth: 40, module: 1.25, width: 6 }, -60, 0, ['Worm wheel', 'Drive shaft']);
  m.set(m.arborOf(wheel), { Diameter: 8 });
  const worm = m.beside(wheel, 180, { type: 'worm', teeth: 4 }, ['Worm', 'Crank shaft']);
  m.set(m.arborOf(worm), { Diameter: 8 });
  m.set(m.on('crank', m.arborOf(worm), 'Handle'), { 'Along its arbor': 112, Length: 34, 'Turned at': 60 });
  m.chapter(
    'Wheels for every planet',
    'The app looks for gears that give each planet its true speed, and one press puts them all in.',
  );
  m.advice();
  m.chapter('The top plate', 'A brass plate covers the gears and holds the axis.');
  m.set(m.round(78, 'Top plate'), { Material: 'brass', Thickness: 5 });
  return m;
}

/** Two joints of a robot side by side, each with a motor behind it and an arm with a weight in front. */
export function robotJoint(): Maker {
  const m = new Maker('machine', 'Robot joints', 1.5);
  m.chapter('The back plate', 'It stands upright, so that the arms swing up and down.');
  m.pose('upright');
  m.rect(640, 150, 'Back plate');
  const joint = (kind: 'harmonic' | 'cycloidal', x: number, name: string) => {
    m.free();
    const gear = m.tool(kind, x, 0, [`${name} joint`, `${name} motor shaft`]);
    return { x, name, shaft: m.arborOf(gear), out: m.name(m.arborOf(gear, 'outId'), `${name} arm shaft`) };
  };
  m.chapter(
    'Two kinds of joint',
    'Left, a thin cup of steel that flexes. Right, two discs that roll on pins. Both turn many turns of a motor into one strong and slow one.',
  );
  const joints = [joint('harmonic', -240, 'Left'), joint('cycloidal', 240, 'Right')];
  for (const { x, name } of joints) m.bridge(`${name} bridge`, [x, 0]);
  m.chapter('Motors and arms', 'Each motor turns to and fro, and each arm lifts a weight.');
  for (const [i, { name, shaft, out }] of joints.entries()) {
    const turns = i === 0 ? 10 : 5;
    m.set(m.on('motor', shaft, `${name} motor`), {
      ...{ 'Speed without load': turns * 30, 'Turns to and fro': true, 'Turns each way': turns },
    });
    m.set(m.on('lever', out, `${name} arm`), { Length: 160, 'At the start, from straight up': 60 });
  }
  return m;
}

import { Maker } from '../maker';

const OAK = { material: 'oak' } as const;
const IRON = { material: 'iron' } as const;
const STEEL = { material: 'steel' } as const;
/** So small that a whole machine is on the screen. */
const FAR = 0.15;

/** An overshot wheel at the side of a river, two pairs of gears, and a pair of stones on the floor above. */
export function waterMill(): Maker {
  const m = new Maker('large', 'Water mill', FAR);
  m.chapter(
    'From the river',
    'The water wheel lies on its shaft beside the mill. A wooden pit wheel turns the upright shaft, round a corner.',
  );
  m.rect(2800, 2200, 'Ground floor');
  const wallower = m.gear({ type: 'bevel', teeth: 20, module: 20, width: 140, ...IRON }, -200, 0, [
    'Wallower',
    'Upright shaft',
  ]);
  const pit = m.beside(wallower, 180, { type: 'bevel', teeth: 60, width: 140, ...OAK }, [
    'Pit wheel',
    'Water wheel shaft',
  ]);
  m.selected = pit;
  m.tool('waterwheel', -540, 0);
  m.chapter(
    'To the stones',
    'The great spur wheel drives a small iron nut, which is nearly four times as fast.',
  );
  const spur = m.gear({ teeth: 92, module: 16, ...OAK }, ...m.at(wallower), 'Great spur wheel');
  const nut = m.beside(spur, 0, { teeth: 24, width: 170, ...IRON }, ['Stone nut', 'Stone spindle']);
  m.rect(2800, 2200, 'Stone floor');
  m.set(m.tool('millstone', ...m.at(nut)), { Diameter: 1 });
  return m;
}

/** Sails on a shaft that lies, and wooden gears that bring their work down to the stones. */
export function windmill(): Maker {
  const m = new Maker('large', 'Windmill', FAR);
  m.chapter('Two pairs of stones', 'One great wheel of oak drives a stone on either side.');
  m.round(1400, 'Stone floor');
  const spur = m.gear({ teeth: 81, module: 16, ...OAK }, 0, 0, ['Great spur wheel', 'Upright shaft']);
  for (const [name, direction] of [
    ['North', 90],
    ['South', 270],
  ] as const) {
    const nut = m.beside(spur, direction, { teeth: 23, width: 170, ...IRON }, [
      `${name} stone nut`,
      `${name} spindle`,
    ]);
    m.set(m.tool('millstone', ...m.at(nut), `${name} stones`), { Diameter: 0.65 });
  }
  m.chapter(
    'The sails',
    'The windshaft lies under the roof. Its brake wheel turns the upright shaft, and the sails turn the brake wheel.',
  );
  m.round(1400, 'Cap floor');
  m.free();
  const wallower = m.gear({ type: 'bevel', teeth: 29, module: 20, width: 140, ...IRON }, 0, 0, 'Wallower');
  m.set(wallower, { 'Height of its middle': 980 });
  const brake = m.beside(wallower, 180, { type: 'bevel', teeth: 69, width: 140, ...OAK }, [
    'Brake wheel',
    'Windshaft',
  ]);
  m.selected = brake;
  m.set(m.tool('sails', -450, 0), { 'Across the sails': 11 });
  return m;
}

/** A mill engine: the flywheel carries the crank over its dead points, and a gear pair drives a fan. */
export function steamEngine(): Maker {
  const m = new Maker('large', 'Steam engine', FAR);
  m.chapter(
    'Frame and wheels',
    'The engine wheel sits on the crankshaft. One pinion will drive a fan, the other the governor.',
  );
  m.pose('upright');
  m.rect(4400, 2400, 'Back frame');
  const wheel = m.gear({ teeth: 96, module: 20 }, -400, 0, ['Engine wheel', 'Crankshaft']);
  const pinion = m.beside(wheel, 180, { teeth: 24, width: 170, ...STEEL }, ['Fan pinion', 'Fan shaft']);
  const small = m.beside(wheel, 25, { teeth: 24, width: 170, ...STEEL }, [
    'Governor pinion',
    'Governor shaft',
  ]);
  m.rect(4400, 2400, 'Front frame');
  m.chapter(
    'Flywheel and steam',
    'The heavy wheel carries the crank over the two points where the piston cannot push.',
  );
  m.free();
  const heavy = m.tool('flywheel', -400, 0, 'Flywheel');
  m.set(heavy, { Radius: 1000, Width: 180, Material: 'iron' });
  m.tool('steam', -400, 0);
  m.chapter(
    'Fan and governor',
    'The fan is the load. Two spinning balls feel the speed and let in more steam or less.',
  );
  const fan = m.tool('brake', ...m.at(pinion), 'Mine fan');
  m.set(fan, { Kind: 'fan', 'Torque at that speed': 250, Speed: 280 });
  m.set(m.tool('governor', ...m.at(small)), { 'Speed it holds': 280 });
  return m;
}

/** The gearbox of a 750 kW wind turbine: a planetary stage and two pairs of helical gears. */
export function windTurbine(): Maker {
  const m = new Maker('large', 'Wind turbine gearbox', FAR);
  const housing = (name: string) => m.set(m.rect(2600, 1500, name, 500, 0), { Material: 'iron' });
  m.chapter(
    'Two pairs of gears',
    'Case hardened teeth take the load. Each pair makes the shaft about four times faster.',
  );
  m.pose('upright');
  housing('Rear housing');
  const helical = { type: 'helical', material: 'case' } as const;
  const first = m.gear({ ...helical, teeth: 82, module: 13, width: 230 }, 0, 0, [
    'Middle wheel',
    'Sun shaft',
  ]);
  const middle = m.beside(first, 0, { ...helical, teeth: 23, width: 230 }, ['Middle pinion', 'Middle shaft']);
  const second = m.gear({ ...helical, teeth: 88, module: 9, width: 170 }, ...m.at(middle), 'Fast wheel');
  const fast = m.beside(second, 0, { ...helical, teeth: 22, width: 170 }, ['Fast pinion', 'Generator shaft']);
  m.chapter(
    'The planetary stage',
    'It takes the slow and strong turning of the rotor, shared between three planets.',
  );
  m.selected = first;
  const stage = m.tool('planetary', 0, 0, 'Planetary stage');
  const rotor = m.name(m.arborOf(stage, 'outId'), 'Rotor shaft');
  m.set(stage, { 'Sun teeth': 21, 'Planet teeth': 39, Module: 11, Width: 320, Material: 'case' });
  m.set(stage, { 'Height of its middle': 820 });
  housing('Front housing');
  m.chapter('Generator and rotor', 'The generator stands behind the housing, out of the way of the blades.');
  const generator = m.tool('brake', ...m.at(fast), 'Generator');
  m.set(generator, { Kind: 'generator', Speed: 1800, 'Torque at that speed': 3700 });
  m.set(generator, { 'Height of its middle': -400 });
  m.selected = rotor;
  m.tool('turbine', 0, 0, 'Rotor');
  m.chapter('Strong shafts', 'As thick as the strength list asks for, and of alloy steel.');
  for (const [id, thick] of [
    [m.arborOf(first), 180],
    [m.arborOf(middle), 190],
    [m.arborOf(fast), 145],
    [rotor, 360],
  ] as const)
    m.set(id, { Diameter: thick, Material: 'alloy' });
  return m;
}

/** An hour striker of a church would stand beside this going train. Its pendulum is over two metres long. */
export function towerClock(): Maker {
  const m = new Maker('large', 'Tower clock', FAR);
  const [thin, thick] = [{ width: 50 }, { width: 80, ...STEEL }];
  m.chapter(
    'Frame and great wheel',
    'The great wheel is almost a metre across. A weight on a rope will turn it.',
  );
  m.pose('upright');
  m.rect(1500, 1900, 'Back frame');
  const pinion = m.gear({ teeth: 8, module: 10, ...thick }, 0, 0, ['Centre pinion', 'Centre arbor']);
  const great = m.beside(pinion, 200, { teeth: 96, ...thin }, ['Great wheel', 'Great arbor']);
  m.chapter('The going train', 'Two more pairs lead up to the escape wheel.');
  m.free();
  const wheel = m.gear({ teeth: 80, module: 8, ...thin }, 0, 0, 'Centre wheel');
  const third = m.beside(wheel, 45, { teeth: 10, ...thick }, ['Third pinion', 'Third arbor']);
  const thirdWheel = m.gear({ teeth: 72, module: 8, ...thin }, ...m.at(third), 'Third wheel');
  const last = m.beside(thirdWheel, 150, { teeth: 12, ...thick }, ['Escape pinion', 'Escape arbor']);
  m.chapter(
    'A long pendulum',
    'It is over two metres long and swings slowly. A hundred kilograms keep it going.',
  );
  const escapement = m.tool('escapement', ...m.at(last));
  m.set(escapement, { 'Escape wheel teeth': 25, 'Pendulum length': 2234 });
  m.set(m.tool('weight', ...m.at(great)), { Mass: 100 });
  m.chapter('Front frame and hands', 'The hands go on in front, for the whole town to see.');
  m.rect(1500, 1900, 'Front frame');
  m.free();
  m.tool('hands', 0, 0);
  return m;
}

/** A locomotive: two sides of a frame, axles on rails, the rods between the wheels, and what makes the steam. */
export function locomotive(): Maker {
  const m = new Maker('large', 'Steam locomotive', FAR);
  m.chapter('The frame', 'Two long steel plates stand side by side. Everything else hangs on them.');
  m.pose('upright');
  const steel = { Material: 'steel', Thickness: 40 };
  m.set(m.rect(7400, 900, 'Back frame', -650, 50), steel);
  m.set(m.rect(7400, 900, 'Front frame', -650, 50), { ...steel, 'Underside at': 1244 });
  m.chapter(
    'Wheels on rails',
    'Each axle gets a wheel at both ends. The pins on their sides wait for the rods.',
  );
  const axles = [
    ['Main axle', 0],
    ['Front axle', -1600],
    ['Rear axle', 1600],
  ] as const;
  const [main = '', , behind = ''] = axles.map(([name, x]) => {
    const id = m.arbor(x, 0, name);
    m.set(id, { Diameter: 180 });
    m.on('railwheel', id);
    return id;
  });
  const small = m.on('railwheel', m.arbor(-3800, 0, 'Leading axle'));
  m.set(small, { 'Middle to the crank pin': 0, Diameter: 800, 'Weight that rests on it': 3, Spokes: 10 });
  m.chapter(
    'The moving arms',
    'Rods join the pins, so that all six wheels turn as one. The arms go round and never lean.',
  );
  m.free();
  m.link('rod', [0, 0], [-1600, 0]);
  m.link('rod', [0, 0], [1600, 0]);
  m.chapter(
    'Steam',
    'A cylinder on each side pushes the middle wheel. The two are a quarter of a turn apart, so one always pushes.',
  );
  m.on('steam', main);
  m.chapter(
    'Boiler, cab and train',
    'Sixty tonnes hang on the hook. It takes a quarter of a minute to get up to speed.',
  );
  m.on('boiler', main);
  m.on('wagons', behind);
  return m;
}

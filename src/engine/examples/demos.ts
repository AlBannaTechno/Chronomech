import { withBase } from '../base';
import { buildAs } from '../build';
import { caseAs } from '../case';
import { addHand, addMotionWork, addPlate, updatePart } from '../compose';
import type { Design, Kind, Part } from '../design';
import { cutGears } from '../orrery';
import { Train } from '../train';
import { Drawing } from './drawing';
import { EXAMPLES } from './index';

/** The smallest mechanism that shows what a tool is for. It is drawn from above and runs by itself. */
export interface Demo {
  design: Design;
  /** Names of the only parts to draw. Left out, all of them. */
  show?: string[];
  /** Seconds of the mechanism for each second that passes. Below zero it turns the other way. */
  pace?: number;
  /** Draws the plates too. */
  frame?: boolean;
  /** Presses buttons of the part that it shows, over and over: seconds after the start, and which. */
  press?: { every: number; keys: [at: number, key: string][] };
  /** Keeps winding the mainspring. */
  wind?: boolean;
}

const start = (kind: Kind = 'machine') => new Drawing(kind, 'Demo');
/** An arbor that lies along x. */
const lying = (d: Drawing, y = 0) => d.lie(d.arbor(0, y, `Arbor ${y}`), 0, 60);

/** Two axles on rails that a rod joins, with something more. Of what is there, only some is drawn. */
const train = (names: string[], more?: (d: Drawing, axles: [string, string]) => void): Demo => {
  const d = start('large');
  d.design = addPlate(d.design, { type: 'rect', width: 3400, height: 420 }, { x: 0, y: 0 }).design;
  const axles: [string, string] = [d.arbor(-800, 0, 'Axle 1'), d.arbor(800, 0, 'Axle 2')];
  for (const a of axles) d.part('railwheel', a);
  d.join('rod', axles);
  // The engine that turns them stays unseen.
  d.part('steam', axles[0]);
  more?.(d, axles);
  const show = d.design.parts
    .filter((p) => names.some((n) => p.name.startsWith(n)) && !('side' in p && p.side === 'back'))
    .map((p) => p.name);
  return { design: d.design, show, frame: true };
};

/** One part on an arbor of its own. */
const alone = (kind: Part['kind'], on: Kind = 'machine', lies = false, pace = 1): Demo => {
  const d = start(on);
  const id = d.part(kind, lies ? lying(d) : d.arbor(0, 0, 'Arbor'));
  if (new Train(d.design).mechanisms.length > 0) return { design: d.design, pace };
  // Nothing turns an arbor without a gear, so it gets one that is not drawn.
  const part = d.design.parts.find((p) => p.id === id) as Part;
  d.on(part.arborId, 'Unseen', 12, on === 'large' ? 20 : 0.1);
  // What is read has to go clockwise.
  const way = 'faces' in part && part.faces === 'up' ? -1 : 1;
  return { design: d.design, show: [part.name], pace: way * pace };
};

/** The same with settings of its own. */
const doing = (kind: Part['kind'], on: Kind, pace: number, patch: object): Demo => {
  const made = alone(kind, on, false, pace);
  const own = made.design.parts.find((p) => p.kind === kind);
  return own ? { ...made, design: updatePart(made.design, own.id, patch) } : made;
};

/** A part that turns an arbor or is turned by it, with a pair of gears that shows how. */
const geared = (kind: Part['kind'], teeth: [number, number], pace = 1, on: Kind = 'machine'): Demo => {
  const d = start(on);
  const arbor = d.arbor(0, 0, 'Arbor');
  const gear = d.on(arbor, 'Gear', teeth[0], on === 'clock' ? 1 : 2);
  d.beside(gear.id, 0, 'Wheel', teeth[1]);
  d.part(kind, arbor);
  return { design: d.design, pace };
};

const pair = (teeth: [number, number], patch = {}): Demo => {
  const d = start();
  const gear = d.on(d.arbor(0, 0, 'Arbor'), 'Gear', teeth[0], 2, patch);
  d.beside(gear.id, 0, 'Wheel', teeth[1], patch);
  return { design: d.design };
};

const joined = (kind: Part['kind'], apart: number, patch = {}): Demo => {
  const d = start();
  d.join(kind, [d.arbor(0, 0, 'First'), d.arbor(apart, 0, 'Second')], undefined, patch);
  return { design: d.design };
};

/** Part of a finished design. */
const from = (id: string, show: string[], pace = 1): Demo => {
  const found = EXAMPLES.find((e) => e.id === id);
  if (!found) throw new Error(`No example "${id}"`);
  return { design: found.design, show, pace };
};

const plates = (shape: 'round' | 'rect', bridge = false): Demo => {
  const d = start('watch');
  const size = shape === 'rect' ? { type: shape, width: 28, height: 19 } : { type: shape, radius: 12 };
  d.take(addPlate(d.design, size as Parameters<typeof addPlate>[1], { x: 0, y: 0 }), 'Plate');
  const first = d.on(d.arbor(-3, 0, 'First'), 'Wheel', 60, 0.16);
  const second = d.beside(first.id, 0, 'Pinion', 12);
  if (bridge) d.bridge('Bridge', [d.staff('First'), second.arbor]);
  return { design: d.design, frame: true };
};

/** Two arbors that lie side by side, with a pair of gears for each place along them. */
const alongside = (gears: [at: number, teeth: number, mate: number][], patch = {}) => {
  const d = start();
  const apart = gears[0] ? gears[0][1] + gears[0][2] : 0;
  const [low, high] = [lying(d), lying(d, apart)];
  for (const [at, teeth, mate] of gears) {
    d.at(d.on(low, `Low ${at}`, teeth, 2, { width: 16, ...patch }).id, at);
    d.at(d.on(high, `High ${at}`, mate, 2, { width: 16, ...patch }).id, at);
  }
  return { d, low, high };
};

const changing = (): Demo => {
  const { d, high } = alongside([
    [-20, 20, 40],
    [20, 30, 30],
  ]);
  d.part('shifter', high, undefined, { position: -1 });
  return { design: d.design };
};

const hand = (shows?: 'day'): Demo => {
  const d = start('watch');
  const arbor = d.arbor(0, 0, 'Arbor');
  d.take(addMotionWork(d.design, arbor));
  if (shows) d.take(addHand(d.design, arbor, shows));
  return { design: d.design, frame: true };
};

/** The inner planets on their pipes, turned by gears that are not shown. */
const planets = (): Demo => {
  const d = start();
  const axis = d.arbor(0, 0, 'Axis');
  const show = ['Sun', 'Mercury', 'Venus', 'Earth'].map((name) => {
    d.part('planet', axis);
    return name;
  });
  d.part('crank', d.arbor(60, 0, 'Shaft'));
  const made = cutGears(d.design);
  return { design: made?.design ?? d.design, show, pace: 0.5 };
};

/** Balls that swing out as their motor comes up to speed, in slow motion. */
const balls = (): Demo => {
  const d = start();
  d.design = { ...d.design, pose: 'upright' };
  const arbor = d.arbor(0, 0, 'Arbor');
  d.part('motor', arbor, 'Motor', { rpm: 400, torque: 0.15 });
  d.part('flywheel', arbor);
  d.part('governor', arbor, 'Governor', { rpm: 250 });
  return { design: d.design, show: ['Governor'], pace: 0.15 };
};

const DEMOS: Record<string, () => Demo> = {
  plate: () => plates('round'),
  rect: () => plates('rect'),
  frame: () => {
    const { design, ...rest } = plates('rect');
    return { ...rest, design: buildAs(design, 'frame') };
  },
  base: () => {
    const { design, ...rest } = plates('rect');
    return { ...rest, design: withBase(buildAs(design, 'frame')) };
  },
  case: () => {
    const { design, ...rest } = plates('round', true);
    return { ...rest, design: caseAs(design, 'pocket') };
  },
  bridge: () => plates('round', true),
  arbor: () => {
    const d = start();
    const arbor = lying(d);
    d.at(d.on(arbor, 'Small', 18, 2, { width: 14 }).id, -26);
    d.at(d.on(arbor, 'Large', 40, 2, { width: 14 }).id, 26);
    return { design: d.design };
  },
  'gear spur': () => pair([16, 40]),
  'gear helical': () => ({ design: alongside([[0, 18, 32]], { type: 'helical', width: 34 }).d.design }),
  'gear internal': () => {
    const d = start();
    d.on(d.arbor(0, 0, 'Arbor'), 'Ring', 60, 2, { type: 'internal' });
    d.near(40, 0, 'Gear', 20, 2);
    return { design: d.design };
  },
  'gear bevel': () => pair([24, 30], { type: 'bevel' }),
  'gear worm': () => {
    const d = start();
    const wheel = d.on(d.arbor(0, 0, 'Arbor'), 'Wheel', 40, 2);
    const worm = d.beside(wheel.id, 90, 'Worm', 1, { type: 'worm' });
    d.part('crank', worm.arbor);
    return { design: d.design, show: ['Wheel', 'Worm'] };
  },
  planetary: () => alone('planetary'),
  belt: () => joined('belt', 130, { radius: 20, outRadius: 40 }),
  chain: () => joined('chain', 150, { teeth: 32, outTeeth: 16 }),
  clutch: () => alone('clutch', 'machine', true),
  shifter: changing,
  freewheel: () => alone('freewheel'),
  differential: () => alone('differential', 'machine', true),
  flywheel: () => alone('flywheel'),
  rack: () => alone('rack'),
  slider: () => alone('slider'),
  cam: () => alone('cam'),
  geneva: () => joined('geneva', 80),
  motor: () => geared('motor', [48, 24], 1 / 240),
  crank: () => geared('crank', [30, 15]),
  spring: () => from('watch', ['Mainspring', 'Barrel wheel', 'Centre pinion'], 600),
  weight: () => from('clock', ['Weight', 'Great wheel', 'Centre pinion'], 60),
  waterwheel: () => alone('waterwheel', 'large'),
  sails: () => alone('sails', 'large'),
  turbine: () => alone('turbine', 'large'),
  steam: () => alone('steam', 'large'),
  crown: () => ({ ...from('automatic', ['Barrel wheel', 'Mainspring', 'Winding crown']), wind: true }),
  rotor: () => from('automatic', ['Rotor']),
  escapement: () => from('watch', ['Escapement', 'Escape pinion', 'Fourth wheel'], 0.2),
  tourbillon: () => from('tourbillon', ['Tourbillon', 'Fourth pinion', 'Third wheel']),
  hands: () => hand(),
  seconds: () => from('automatic', ['Fourth pinion', 'Fourth wheel', 'Seconds hand']),
  day: () => ({ ...hand('day'), frame: true, show: ['24-hour hand'] }),
  date: () => alone('date', 'watch', false, 6),
  moon: () => alone('moon', 'watch', false, 15),
  reserve: () => from('moon', ['Power reserve'], 6000),
  chronograph: () => ({
    ...alone('chronograph', 'clock'),
    press: {
      every: 14,
      keys: [
        [0.8, 'start'],
        [9, 'start'],
        [11, 'reset'],
      ],
    },
  }),
  alarm: () => doing('alarm', 'clock', 1, { hour: 1, minute: 0, rings: 3 }),
  strike: () => doing('strike', 'clock', 0.12, {}),
  repeater: () => ({
    ...doing('repeater', 'watch', 0.01, {}),
    press: { every: 16, keys: [[0.8, 'tell']] },
  }),
  perpetual: () => doing('perpetual', 'watch', 9, { year: 2027, month: 2, day: 26 }),
  brake: () => geared('brake', [48, 16]),
  millstone: () => alone('millstone', 'large'),
  planet: planets,
  harmonic: () => alone('harmonic', 'machine', false, 4),
  cycloidal: () => alone('cycloidal', 'machine', false, 4),
  lever: () => alone('lever'),
  governor: balls,
  railwheel: () => train(['Rail wheel']),
  rod: () => train(['Rail wheel', 'Coupling rod']),
  wagons: () => train(['Rail wheel', 'Coupling rod', 'Train'], (d, [, axle]) => d.part('wagons', axle)),
  boiler: () => train(['Rail wheel', 'Coupling rod', 'Boiler'], (d, [axle]) => d.part('boiler', axle)),
};

/** The demo of a tool, by its key. Tools that make nothing have none. */
export function demoOf(key: string): Demo | null {
  const known = drawn.get(key) ?? DEMOS[key]?.();
  if (known) drawn.set(key, known);
  return known ?? null;
}
const drawn = new Map<string, Demo>();

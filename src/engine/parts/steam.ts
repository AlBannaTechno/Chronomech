import { addOutside, addPart, heightOutside, type Made, settleOutside } from '../compose';
import { type Arbor, arborOf, type Design, isMachine, isSource } from '../design';
import { type Disc, discOf, solidPlates } from '../frame';
import { plateDistance } from '../outline';
import type { Solid } from '../solids';
import { add, along, axisOf, type Vec3 } from '../space';
import { governorOf } from './governor';
import { layersOf, pinOn, SIDES, type Side, wheelsOf } from './rails';
import { changeWheels } from './railwheel';
import { discInertia, plain, tidy } from './size';
import type { OnArbor, SpecOf } from './types';

/** A cylinder with a piston that steam pushes both ways, and a rod that turns a crank on the arbor. */
export interface SteamPart extends OnArbor {
  kind: 'steam';
  /** Inside of the cylinder, mm. */
  bore: number;
  stroke: number;
  /** Bar above that of the air. */
  pressure: number;
  /** Speed that the governor keeps, rpm. */
  rpm: number;
  /** Share of each stroke in which steam comes in. After that it expands. */
  cutoff: number;
  /** Degrees from the arbor to the cylinder. On a lying arbor it is only to the left or to the right. */
  direction: number;
  reverse?: boolean;
  /** Connecting rod, from pin to pin, mm. Left out, it has the usual length for its stroke. */
  rod?: number;
  /** Set when its rod turns the pin of a rail wheel, on this side of the frame. */
  side?: Side;
}

const RAD = Math.PI / 30;
const TAU = 2 * Math.PI;
/** Connecting rod over crank. */
const ROD = 4.5;
/** Room behind the piston at the end of its stroke, as a share of the stroke. */
const CLEAR = 0.05;
/** What pushes back on the other side of the piston, bar above nothing. */
const BACK = 1.15;
/** The governor shuts the steam off over this share of the speed, to each side of what it is set to. */
const BAND = 0.04;
/** Where the crank stands at the start, past its dead point. */
export const START = Math.PI / 3;

/** Lengths of the engine along its cylinder, counted from the arbor, mm. */
export function steamSizes(p: SteamPart) {
  const r = p.stroke / 2;
  const rod = p.rod ?? r * ROD;
  // From the crosshead to the piston, so that the crosshead stays outside of the cylinder.
  const link = p.stroke + p.bore * 0.7;
  const thick = p.bore * 0.3;
  const from = rod - r + link - thick;
  return { r, rod, link, thick, from, to: rod + r + link + thick, wall: p.bore * 0.62 };
}

/** Where the crank pin and the crosshead are, for an angle of the crank from the cylinder, and how the rod leans. */
export function crankPose(r: number, rod: number, angle: number) {
  const pin = { x: r * Math.cos(angle), y: r * Math.sin(angle) };
  return { pin, cross: pin.x + Math.sqrt(rod * rod - pin.y * pin.y), lean: Math.asin(pin.y / rod) };
}
export function steamPose(p: SteamPart, angle: number) {
  const { r, rod, link } = steamSizes(p);
  const pose = crankPose(r, rod, angle);
  return { ...pose, piston: pose.cross + link };
}

/** The wheel that its rod turns, when it has no crank of its own. */
export const drivenBy = (p: SteamPart, design: Design) => pinOn(design, p.arborId, p.side);
/** Where the crank stands at the start, from the cylinder, when its arbor turns `way` round. */
export function startOf(p: SteamPart, design: Design, way: 1 | -1): number {
  const wheel = drivenBy(p, design);
  return wheel ? ((wheel.pin - p.direction) * Math.PI) / 180 : way * START;
}

/** Torque at an angle of the crank, N·m, with the steam full on. It is zero at both dead points. */
export function steamTorque(p: SteamPart, angle: number): number {
  const { r, rod } = steamSizes(p);
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  const travel = r * s + (r * r * s * c) / Math.sqrt(rod * rod - r * r * s * s);
  const cross = steamPose(p, angle).cross;
  const out = (rod + r - cross) / (2 * r);
  // Steam comes in at the end that the piston moves away from.
  const done = travel > 0 ? out : 1 - out;
  const steam = p.pressure + 1;
  const now = done <= p.cutoff ? steam : (steam * (p.cutoff + CLEAR)) / (done + CLEAR);
  const area = Math.PI * (p.bore / 2000) ** 2;
  return ((now - BACK) * 1e5 * area * Math.abs(travel)) / 1000;
}

const means = new Map<string, number>();
/** The same over a whole turn. */
export function meanTorque(p: SteamPart): number {
  const key = [p.bore, p.stroke, p.pressure, p.cutoff].join(' ');
  const known = means.get(key);
  if (known !== undefined) return known;
  const n = 360;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += steamTorque(p, ((i + 0.5) * TAU) / n);
  means.set(key, sum / n);
  return sum / n;
}

/** Share of the steam that the governor lets in at a speed, and how that changes. */
export function governor(p: SteamPart, speed: number): [number, number] {
  const set = p.rpm * RAD;
  const over = (speed / set - 1 + BAND) / (2 * BAND);
  if (over <= 0) return [1, 0];
  return over >= 1 ? [0, 0] : [1 - over, -1 / (2 * BAND * set)];
}

/** Which way the cylinder lies, in the plane that the crank turns in. */
export const steamAngle = (p: SteamPart, arbor: Arbor) =>
  arbor.lying
    ? Math.cos((p.direction * Math.PI) / 180) < 0
      ? -Math.PI / 2
      : Math.PI / 2
    : (p.direction * Math.PI) / 180;

/** Which side of the cylinder the steam comes in, seen along it: up, for a cylinder that lies. */
export const steamSide = (p: SteamPart, arbor: Arbor) => {
  if (arbor.lying) return -Math.sign(steamAngle(p, arbor));
  return p.side && Math.cos((p.direction * Math.PI) / 180) < 0 ? -1 : 1;
};
/** Where the pipe with the valve stands. */
export function valveAt(p: SteamPart, arbor: Arbor): Vec3 {
  const home = axisOf(arbor);
  const a = steamAngle(p, arbor);
  const { from, to } = steamSizes(p);
  const [x, y] = [(from + to) / 2, steamSide(p, arbor) * p.bore * 1.36];
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return add(add(along(home, p.at), home.u, x * c - y * s), home.v, x * s + y * c);
}

function cylinder(p: SteamPart, arbor: Arbor): Solid {
  const home = axisOf(arbor);
  const a = steamAngle(p, arbor);
  const d = [0, 1, 2].map((i) => (home.u[i] as number) * Math.cos(a) + (home.v[i] as number) * Math.sin(a));
  const { from, to, wall } = steamSizes(p);
  return {
    ...{ id: p.id, arborId: `${p.id}/cylinder`, shaft: false, lying: true, low: from, high: to },
    axis: { o: along(home, p.at), u: [0, 0, 1], v: [0, 1, 0], d: d as Solid['axis']['d'] },
    wide: [wall, wall],
  };
}

/** The way in which the cylinder has the most plate under it. */
function towards(design: Design, arbor: Arbor, part: Omit<SteamPart, 'id' | 'name' | 'arborId'>): number {
  const { from, to } = steamSizes(part as SteamPart);
  const under = (direction: number) => {
    const body = cylinder({ ...part, id: '', name: '', arborId: '', direction } as SteamPart, arbor);
    const spots = [from, (from + to) / 2, to].map((at) => along(body.axis, at));
    return Math.max(
      0,
      ...solidPlates(design).map((p) => spots.filter(([x, y]) => plateDistance(p, { x, y }) < 0).length),
    );
  };
  return [180, 0, 90, 270].reduce((a, b) => (under(b) > under(a) ? b : a));
}

/** A rod so long that the cylinder stands clear of the wheels on its way, mm. */
function rodPast(design: Design, arborId: string, part: Pick<SteamPart, 'bore' | 'stroke' | 'direction'>) {
  const home = arborOf(design, arborId);
  const a = (part.direction * Math.PI) / 180;
  const far = wheelsOf(design).map((w) => {
    const at = arborOf(design, w.arborId);
    const [x, y] = [at.x - home.x, at.y - home.y];
    const [along, across] = [x * Math.cos(a) + y * Math.sin(a), Math.abs(y * Math.cos(a) - x * Math.sin(a))];
    // Small wheels ahead of the cylinder are not in its way.
    return w.crank > 0 && along > 0 && across < w.radius ? along + w.radius : 0;
  });
  const { rod, from } = steamSizes(part as SteamPart);
  return tidy(Math.max(rod, Math.max(0, ...far) * 1.04 + part.bore * 0.3 - (from - rod)));
}

/** An engine on each side that has a wheel with a pin and none yet, as on a locomotive. */
function onWheels(all: Design, arborId: string): Made {
  const sides = SIDES.filter((side) => pinOn(all, arborId, side));
  const own = (d: Design, side: Side) =>
    d.parts.find((p): p is SteamPart => p.kind === 'steam' && p.arborId === arborId && p.side === side);
  const open = sides.filter((side) => !own(all, side));
  // With one on each side already, new ones take their place.
  const todo = open.length > 0 ? open : sides;
  const like = open.length > 0 ? all.parts.find((p): p is SteamPart => p.kind === 'steam' && !!p.side) : null;
  let design: Design = {
    ...all,
    parts: all.parts.filter(
      (p) =>
        !(isSource(p) && p.arborId === arborId && !(p.kind === 'steam' && p.side && !todo.includes(p.side))),
    ),
  };
  let first: string | undefined;
  for (const side of todo) {
    const wheel = pinOn(design, arborId, side);
    if (!wheel) continue;
    const u = wheel.radius / 700;
    const part = {
      ...{ kind: 'steam' as const, at: 0, side, bore: tidy(400 * u), stroke: tidy(wheel.crank * 2) },
      ...{ pressure: 8, rpm: Math.max(30, Math.round(9 / u) * 10), cutoff: 0.5, direction: 180 },
    };
    if (like) {
      const { bore, pressure, rpm, cutoff, direction } = like;
      Object.assign(part, { bore, pressure, rpm, cutoff, direction });
    } else part.direction = towards(design, arborOf(design, arborId), part);
    const made = addPart(design, 'Steam engine', arborId, {
      ...part,
      rod: like?.rod ?? rodPast(design, arborId, part),
    });
    design = made.design;
    first ??= made.id;
  }
  return { design: settleOutside(design), id: first ?? '' };
}

/** Where the connecting rod can be, for finding clashes: a slab as thick as its ends. */
function sweep(p: SteamPart, arbor: Arbor, crank: number): Disc[] {
  const { rod } = steamSizes(p);
  const [c, s] = [Math.cos((p.direction * Math.PI) / 180), Math.sin((p.direction * Math.PI) / 180)];
  const half = p.bore * 0.135;
  const n = Math.max(2, Math.ceil(rod / (crank * 0.8)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return {
      ...{ partId: p.id, staffId: p.arborId, gear: false, low: p.at - half, high: p.at + half },
      ...{ x: arbor.x + rod * t * c, y: arbor.y + rod * t * s },
      radius: crank * (1 - t) + p.bore * 0.25,
    };
  });
}

export const steam: SpecOf<'steam'> = {
  label: 'Steam engine',
  tool: {
    label: 'Steam engine',
    shelf: 'Power',
    kinds: ['large', 'machine'],
    usual: ['large'],
    text: 'Steam pushes a piston to and fro, and a rod turns the arbor with it. It wants a flywheel, or the wheels of a locomotive',
    words: 'cylinder piston boiler power source locomotive governor',
  },
  add: (design, arborId) => {
    if (SIDES.some((side) => pinOn(design, arborId, side))) return onWheels(design, arborId);
    const base = {
      ...design,
      parts: design.parts.filter((p) => !(isSource(p) && p.arborId === arborId)),
    };
    const size = design.kind === 'large' ? 1 : isMachine(design) ? 0.12 : 0.05;
    const part = {
      ...{ kind: 'steam' as const, at: 0, bore: tidy(220 * size), stroke: tidy(500 * size) },
      ...{ pressure: 4, rpm: design.kind === 'large' ? 70 : 300, cutoff: 0.5, direction: 180 },
    };
    const arbor = base.arbors.find((a) => a.id === arborId) as Arbor;
    part.direction = towards(base, arbor, part);
    return addOutside(base, 'Steam engine', arborId, part, 1);
  },
  numbers: {
    bore: [1e-2, 1e5],
    stroke: [1e-2, 1e5],
    pressure: [0, 1000],
    rpm: [1e-3, 1e6],
    cutoff: [0.01, 1],
    direction: [-1e5, 1e5],
    'rod?': [1e-2, 1e6],
  },
  size: (p) => `Bore ${plain(p.bore)}, stroke ${plain(p.stroke)}`,
  outside: true,
  follows: (p) => p.side !== undefined,
  hangs: (p) => p.side !== undefined,
  settle: (p, design) => {
    const at = p.side ? layersOf(design, p.side).engine : heightOutside(p, design);
    return at === p.at ? p : { ...p, at };
  },
  discs: (p, at, design) => {
    const wheel = drivenBy(p, design);
    return wheel ? sweep(p, arborOf(design, p.arborId), wheel.crank) : [discOf(p, at)];
  },
  // The arbor ends behind the crank, so that the rod can pass in front of it.
  span: (p) => ({ low: p.at - p.bore * 0.65, high: p.at - p.bore * 0.65 }),
  halfHeight: (p) => p.bore * 0.65,
  reach: (p) => p.stroke * 0.66,
  still: (p, arbor) => [cylinder(p, arbor)],
  inertia: (p) => (p.side ? 0 : discInertia(p.stroke * 0.6, p.bore * 0.3, 7200)),
  source: (p) => ({ torque: Math.max(1e-6, meanTorque(p)), speed: p.rpm * RAD }),
  efforts: (p, { design, way, governed }) => {
    // Balls on the arbor take the place of the governor that the engine brings along.
    const own = !governed(p.arborId);
    const turns = way(p.arborId);
    const mean = Math.max(0, meanTorque(p));
    const start = startOf(p, design, turns);
    return [
      {
        ...{ terms: [{ body: p.arborId, k: 1 }], part: p },
        at: (speed, angle) => {
          const push = angle === null ? mean : steamTorque(p, (angle + start) * turns);
          const [share, slope] = own ? governor(p, speed * turns) : [1, 0];
          // Where the piston would have to suck, the valve lets go.
          const full = Math.max(0, push);
          return [full * share * turns, full * slope];
        },
      },
    ];
  },
  review: (p, { design, train, say }) => {
    const arbor = design.arbors.find((a) => a.id === p.arborId);
    if (!arbor) return;
    const body = cylinder(p, arbor);
    const ends = [body.low, body.high].map((at) => along(body.axis, at));
    const plates = solidPlates(design);
    if (plates.length > 0 && !ends.every(([x, y]) => plates.some((q) => plateDistance(q, { x, y }) < 0)))
      say(
        'warning',
        `The cylinder of ${p.name} has nothing to stand on. Make the plate larger, or turn the engine around.`,
        p.id,
      );
    const home = train.mechanism(p.arborId);
    if (!home || home.locked || train.steadyOf(p.arborId) === 0) return;
    // Everything that turns with it helps to carry the crank over its dead points.
    const inertia = home.nodes.reduce(
      (sum, n) => sum + n.inertia * (train.ratio(n.id) / train.ratio(p.arborId)) ** 2,
      0,
    );
    const uneven = (0.17 * TAU * meanTorque(p)) / (inertia * (p.rpm * RAD) ** 2);
    if (uneven > 0.25)
      say('warning', `${p.name} would stop at its dead points. Put a heavy flywheel on its arbor.`, p.id);
  },
  fields: (p, design) => {
    const lying = design.arbors.find((a) => a.id === p.arborId)?.lying !== undefined;
    const balls = governorOf(design, p.arborId);
    return [
      {
        type: 'number',
        ...{ label: 'Steam pressure', value: p.pressure, unit: 'bar', min: 0, max: 30, step: 0.5 },
        to: (pressure) => ({ pressure }),
      },
      balls
        ? { type: 'fact', label: 'Speed it keeps', text: `As ${balls.name} holds it` }
        : {
            type: 'number',
            ...{ label: 'Speed it keeps', value: p.rpm, unit: 'rpm', min: 5, max: 3000, step: 5 },
            to: (rpm) => ({ rpm }),
          },
      {
        type: 'number',
        ...{ label: 'Inside of the cylinder', value: p.bore, unit: 'mm', min: 2, max: 3000, step: 5 },
        to: (bore) => ({ bore }),
      },
      {
        type: 'number',
        ...{ label: 'Way of the piston', value: p.stroke, unit: 'mm', min: 2, max: 4000, step: 10 },
        to: (stroke) => {
          // On a wheel, the way of the piston is twice as long as the crank of that wheel.
          const wheel = drivenBy(p, design);
          return wheel ? (all) => changeWheels(all, wheel, { crank: tidy(stroke / 2) }) : { stroke };
        },
      },
      {
        type: 'fact',
        ...{ label: 'Can give', text: `${((meanTorque(p) * p.rpm * RAD) / 1000).toFixed(1)} kW` },
      },
      {
        type: 'number',
        ...{ label: 'Length of the rod', value: tidy(steamSizes(p).rod), unit: 'mm', step: 10, deep: true },
        ...{ min: tidy(p.stroke * 0.8), max: 20000, to: (rod: number) => ({ rod }) },
      },
      lying
        ? {
            type: 'choice',
            ...{
              label: 'Cylinder',
              value: Math.cos((p.direction * Math.PI) / 180) < 0 ? 180 : 0,
              deep: true,
            },
            options: [
              { value: 0, label: 'On one side' },
              { value: 180, label: 'On the other side' },
            ],
            to: (v) => ({ direction: Number(v) }),
          }
        : {
            type: 'number',
            ...{ label: 'Direction of the cylinder', value: p.direction, unit: '°', step: 15, deep: true },
            to: (direction) => ({ direction }),
          },
      {
        type: 'number',
        ...{ label: 'Steam comes in for', value: Math.round(p.cutoff * 100), unit: '% of the way' },
        ...{ min: 10, max: 95, step: 5, deep: true, to: (v: number) => ({ cutoff: v / 100 }) },
      },
      {
        type: 'check',
        ...{ label: 'Turns the other way', value: p.reverse === true, deep: true },
        to: (reverse) => ({ reverse }),
      },
    ];
  },
};

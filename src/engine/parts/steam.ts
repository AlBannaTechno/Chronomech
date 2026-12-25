import { addOutside, undriven } from '../compose';
import { type Arbor, type Design, isMachine } from '../design';
import { solidPlates } from '../frame';
import { plateDistance } from '../outline';
import type { Solid } from '../solids';
import { add, along, axisOf, type Vec3 } from '../space';
import { governorOf } from './governor';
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
  const rod = r * ROD;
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
export const steamSide = (p: SteamPart, arbor: Arbor) => (arbor.lying ? -Math.sign(steamAngle(p, arbor)) : 1);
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

export const steam: SpecOf<'steam'> = {
  label: 'Steam engine',
  tool: {
    label: 'Steam engine',
    shelf: 'Power',
    kinds: ['large', 'machine'],
    usual: ['large'],
    text: 'Steam pushes a piston to and fro, and a crank makes it turn the arbor. It wants a flywheel',
    words: 'cylinder piston boiler power source locomotive governor',
  },
  add: (design, arborId) => {
    const base = undriven(design, arborId);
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
  },
  size: (p) => `Bore ${plain(p.bore)}, stroke ${plain(p.stroke)}`,
  outside: true,
  // The arbor ends behind the crank, so that the rod can pass in front of it.
  span: (p) => ({ low: p.at - p.bore * 0.65, high: p.at - p.bore * 0.65 }),
  halfHeight: (p) => p.bore * 0.65,
  reach: (p) => p.stroke * 0.66,
  still: (p, arbor) => [cylinder(p, arbor)],
  inertia: (p) => discInertia(p.stroke * 0.6, p.bore * 0.3, 7200),
  source: (p) => ({ torque: Math.max(1e-6, meanTorque(p)), speed: p.rpm * RAD }),
  efforts: (p, { way, governed }) => {
    // Balls on the arbor take the place of the governor that the engine brings along.
    const own = !governed(p.arborId);
    const turns = way(p.arborId);
    const mean = Math.max(0, meanTorque(p));
    return [
      {
        ...{ terms: [{ body: p.arborId, k: 1 }], part: p },
        at: (speed, angle) => {
          const push = angle === null ? mean : steamTorque(p, angle * turns + START);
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
        to: (stroke) => ({ stroke }),
      },
      {
        type: 'fact',
        ...{ label: 'Can give', text: `${((meanTorque(p) * p.rpm * RAD) / 1000).toFixed(1)} kW` },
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

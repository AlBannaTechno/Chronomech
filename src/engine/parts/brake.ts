import { addBrake, makeRoom } from '../compose';
import { arborOf, type Design, halfHeight, KITS, partsOn } from '../design';
import { GRAVITY } from '../regulator';
import { Train } from '../train';
import { MOTOR } from './motor';
import { drag, sameLine, still } from './place';
import { plain, tidy } from './size';
import { type Field, MACHINES, type OnArbor, type SpecOf } from './types';

export interface BrakePart extends OnArbor {
  kind: 'brake';
  /** Torque it needs, N·m. For a fan, the torque at `rpm`. */
  torque: number;
  /** A steady resistance unless it says otherwise. */
  type?: LoadType;
  /** Fans: speed at which they need their torque. */
  rpm?: number;
  /** Hoists: kg on a cord around a drum, mm, and how high it can go, mm. */
  mass?: number;
  drum?: number;
  lift?: number;
  /** How many times larger than the one for a gearbox. */
  size?: number;
  /** Hoists: way the arbor turns to lift, 1 for anticlockwise. */
  winds?: 1 | -1;
}
export type LoadType = 'constant' | 'fan' | 'hoist' | 'generator';

const RAD = Math.PI / 30;
/** Half its length on the arbor, mm, at the size for a gearbox. */
const HALF: Record<LoadType, number> = { constant: 6, fan: 12, hoist: 20, generator: MOTOR.half };
/** A generator takes nothing below this share of its speed, and more and more above it. */
const GRID = 0.97;
export const HOIST = { mass: 5, drum: 25, lift: 500 };

/** Torque with which a hoist pulls on its arbor, N·m. */
export const hoistTorque = (p: BrakePart) =>
  ((p.mass ?? HOIST.mass) * GRAVITY * (p.drum ?? HOIST.drum)) / 1000;
/** Largest torque the load needs in normal use. */
export const loadTorque = (p: BrakePart) => (p.type === 'hoist' ? hoistTorque(p) : p.torque);

/** Makes it another type of load, clear of what is next to it on the same line. */
const become = (id: string, type: LoadType) => (design: Design) => {
  const own = design.parts.find((p) => p.id === id);
  if (own?.kind !== 'brake') return design;
  const next: BrakePart = { ...own, type };
  const size = own.size ?? 1;
  if (type === 'generator') Object.assign(next, { rpm: 1500 });
  if (type === 'hoist')
    Object.assign(next, {
      ...(size === 1 ? HOIST : { mass: 100, drum: HOIST.drum * size, lift: 20000 }),
      winds: new Train(design).way(own.arborId) < 0 ? -1 : 1,
    });
  const grown = halfHeight(next) - halfHeight(own);
  const others = sameLine(design, own.arborId)
    .flatMap((a) => partsOn(design, a.id))
    .filter((p) => p.id !== id);
  const [below, above] = [others.some((p) => p.at < own.at), others.some((p) => p.at > own.at)];
  if (below !== above) next.at = tidy(own.at + (below ? grown : -grown));
  const parts = design.parts.map((p) => (p.id === id ? next : p));
  return makeRoom({ ...design, parts }, []);
};

/** Outside, at the size for a gearbox, mm. */
const RADIUS = { constant: 50, fan: 60, generator: MOTOR.radius };

export const brake: SpecOf<'brake'> = {
  label: 'Load',
  tool: {
    label: 'Load',
    shelf: 'Output',
    kinds: MACHINES,
    usual: MACHINES,
    icon: 'load',
    text: 'What the gearbox has to turn: a steady resistance, a fan, a hoist or a generator',
    words: 'generator dynamo brake resistance output work torque fan winch hoist drum',
  },
  add: (design, arborId) => {
    const made = addBrake(design, arborId);
    // The lower shaft of a differential comes out below everything that is in line with it.
    const low = design.parts.find((p) => p.kind === 'differential' && p.leftId === arborId);
    if (!low || arborOf(design, arborId).lying) return made;
    const least = Math.min(
      ...design.plates.filter((p) => p.role !== 'dial').map((p) => p.z),
      ...sameLine(design, arborId).flatMap((a) => partsOn(design, a.id).map((p) => p.at - halfHeight(p))),
    );
    const at = least - KITS[design.kind].gap * 2 - 6;
    const parts = made.design.parts.map((p) => (p.id === made.id ? { ...p, at } : p));
    return { ...made, design: { ...made.design, parts } };
  },
  numbers: {
    torque: [0, 1e9],
    'rpm?': [0, 1e7],
    'mass?': [0, 1e9],
    'drum?': [1e-3, 1e5],
    'lift?': [0, 1e6],
    'size?': [1e-3, 1e3],
  },
  choices: () => ({ 'type?': ['constant', 'fan', 'hoist', 'generator'], 'winds?': [1, -1] }),
  size: (p) => `${plain(p.torque)} N·m`,
  load: true,
  outside: true,
  halfHeight: (p) => HALF[p.type ?? 'constant'] * (p.size ?? 1),
  reach: (p) => {
    const size = p.size ?? 1;
    if (p.type === 'hoist') return (p.drum ?? HOIST.drum) + 6 * size;
    return RADIUS[p.type ?? 'constant'] * size;
  },
  inertia: (p) => 1.2e-3 * (p.size ?? 1) ** 5,
  efforts: (p, context) => {
    const body = p.arborId;
    const terms = [{ body, k: 1 }];
    if (p.type === 'fan') {
      const full = (p.rpm ?? 1000) * RAD;
      return [
        {
          ...{ terms, part: p },
          at: (speed) => [
            (-p.torque * speed * Math.abs(speed)) / full ** 2,
            (-2 * p.torque * Math.abs(speed)) / full ** 2 - 1e-9,
          ],
        },
      ];
    }
    if (p.type === 'generator') {
      const [full, slope] = [(p.rpm ?? 1500) * RAD, -p.torque / ((p.rpm ?? 1500) * RAD * (1 - GRID))];
      const from = full * GRID;
      return [
        {
          ...{ terms, part: p },
          at: (speed) => {
            const over = Math.abs(speed) - from;
            return over <= 0 ? [0, 0] : [slope * over * Math.sign(speed), slope];
          },
        },
      ];
    }
    if (p.type !== 'hoist') return [{ terms, part: p, knee: 0, at: drag(context, body, p.torque) }];
    const winds = p.winds ?? 1;
    const pull = hoistTorque(p);
    const rest = drag(context, body, pull);
    const stop = (pull * 1e3) / still(context, body);
    return [
      {
        ...{ terms, part: p, knee: 0 },
        at: (speed, angle) => {
          const rise = angle === null ? null : angle * winds * (p.drum ?? HOIST.drum);
          // On the ground it stays until something lifts it. At the top it stops against the drum.
          if (rise !== null && rise <= 0)
            return speed * winds < 0 ? [-stop * speed, -stop] : rest(speed, angle);
          if (rise !== null && rise >= (p.lift ?? HOIST.lift) && speed * winds > 0)
            return [-pull * winds - stop * speed, -stop];
          return [-pull * winds, 0];
        },
      },
    ];
  },
  review: (p, { train, say }) => {
    if (p.type === 'hoist' && train.ratio(p.arborId) !== 0 && train.way(p.arborId) !== (p.winds ?? 1))
      say('warning', `${p.name} lowers its load instead of lifting it. Let it lift the other way.`, p.id);
  },
  fields: (p) => {
    const type = p.type ?? 'constant';
    const lines: Field<BrakePart>[] = [
      {
        type: 'choice',
        ...{ label: 'Kind', value: type },
        options: [
          { value: 'constant', label: 'Steady resistance' },
          { value: 'fan', label: 'Fan' },
          { value: 'hoist', label: 'Hoist with a load' },
          { value: 'generator', label: 'Generator' },
        ],
        to: (v) => become(p.id, v as LoadType),
      },
    ];
    if (type === 'hoist')
      return [
        ...lines,
        {
          type: 'number',
          ...{ label: 'Mass', value: p.mass ?? HOIST.mass, unit: 'kg', min: 0.01, step: 1 },
          to: (mass) => ({ mass }),
        },
        {
          type: 'number',
          ...{ label: 'Drum radius', value: p.drum ?? HOIST.drum, unit: 'mm', min: 5 },
          ...{ max: 5000, step: 5, to: (drum: number) => ({ drum }) },
        },
        {
          type: 'number',
          ...{ label: 'Lifts up to', value: p.lift ?? HOIST.lift, unit: 'mm', min: 10 },
          ...{ step: 100, max: 1e6, to: (lift: number) => ({ lift }) },
        },
        {
          type: 'choice',
          ...{ label: 'Lifts when it turns', value: p.winds ?? 1 },
          options: [
            { value: 1, label: 'Anticlockwise' },
            { value: -1, label: 'Clockwise' },
          ],
          to: (v) => ({ winds: v === 1 ? 1 : -1 }),
        },
        { type: 'fact', label: 'Torque it needs', text: `${Number(hoistTorque(p).toPrecision(3))} N·m` },
      ];
    return [
      ...lines,
      {
        type: 'number',
        ...{ label: type === 'constant' ? 'Torque it needs' : 'Torque at that speed' },
        ...{
          value: p.torque,
          unit: 'N·m',
          min: 0,
          max: 1e6,
          step: 0.5,
          to: (torque: number) => ({ torque }),
        },
      },
      ...(type !== 'constant'
        ? [
            {
              type: 'number' as const,
              ...{ label: 'Speed', value: p.rpm ?? 1000, unit: 'rpm', min: 1 },
              ...{ max: 60000, step: 50, to: (rpm: number) => ({ rpm }) },
            },
          ]
        : []),
      {
        type: 'number',
        ...{ label: 'Radius', value: tidy(RADIUS[type] * (p.size ?? 1)), unit: 'mm', min: 5, step: 5 },
        ...{ deep: true, to: (radius: number) => ({ size: tidy(radius / RADIUS[type]) }) },
      },
    ];
  },
};

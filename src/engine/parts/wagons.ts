import { addPart, settleOutside } from '../compose';
import { arborOf, type Design } from '../design';
import { mainPlate } from '../frame';
import type { Vec2 } from '../gear';
import { friction } from '../joint';
import type { Solid } from '../solids';
import type { Vec3 } from '../space';
import { box, placed, slab } from './bodies';
import { GRAVITY, midOf, railsOf, wheelsOf } from './rails';
import { carried, pull } from './railwheel';
import { plain, sizeOf, tidy } from './size';
import { meanTorque } from './steam';
import { type Body, MACHINES, type OnArbor, type SpecOf } from './types';

/** A train that hangs on a hook behind the frame. Its weight goes along with the wheels of one axle. */
export interface WagonsPart extends OnArbor {
  kind: 'wagons';
  /** Tonnes. */
  mass: number;
  /** How far the line rises, metres in a kilometre. */
  slope: number;
  /** The end of the frame that the hook is at. */
  end: 'left' | 'right';
}

/** Wagons roll more easily than what pulls them, as a share of their weight. */
const ROLLS = 0.003;

/** Force that it takes to keep a train going, N: to roll it, and to lift it up a slope. */
export const drags = (p: Pick<WagonsPart, 'mass' | 'slope'>) => ({
  rolls: p.mass * 1000 * GRAVITY * ROLLS,
  climbs: (p.mass * 1000 * GRAVITY * p.slope) / 1000,
});

const radiusOf = (design: Design, p: Pick<WagonsPart, 'arborId'>) =>
  wheelsOf(design).find((w) => w.arborId === p.arborId)?.radius;

/** Where the buffers and the hook sit: on the end of the frame, at the height of its upper half. */
export function hookAt(design: Design, p: Pick<WagonsPart, 'end' | 'arborId'>) {
  const plate = mainPlate(design);
  const home = arborOf(design, p.arborId);
  const way = p.end === 'left' ? -1 : 1;
  const size = railsOf(design)?.size ?? radiusOf(design, p) ?? 70 * sizeOf(design);
  if (!plate) return { x: home.x, y: home.y, way, size };
  const { shape } = plate;
  const [w, h] =
    shape.type === 'rect'
      ? [shape.width / 2, shape.height / 2]
      : shape.type === 'round'
        ? [shape.radius, 0]
        : [0, 0];
  return { x: plate.x + way * w, y: plate.y + h * 0.45, way, size };
}
/** How far the buffers reach out from the frame, as a share of the size of the wheels. */
export const BUFFER = { long: 0.62, wide: 0.27, apart: 0.95 };

/** The beam across an end of the frame with its buffers, as plain bodies. They count from an arbor. */
export function beamBodies(design: Design, p: Pick<WagonsPart, 'end' | 'arborId' | 'at'>): Body[] {
  const { x, y, way, size: s } = hookAt(design, p);
  const home = arborOf(design, p.arborId);
  const bar = (from: number, to: number, half: number): Vec2[] => {
    const [a, b] = [x - home.x + way * from * s, x - home.x + way * to * s];
    return placed(box(Math.min(a, b), Math.max(a, b), half * s), 0, y - home.y);
  };
  return [
    slab(bar(0, 0.09, 0.25), [], p.at, s * 2 * (BUFFER.apart + 0.32)),
    ...[-1, 1].flatMap((side) => {
      const at = p.at + side * BUFFER.apart * s;
      return [
        slab(bar(0.09, BUFFER.long * 0.93, 0.13), [], at, 0.26 * s),
        slab(bar(BUFFER.long * 0.92, BUFFER.long, BUFFER.wide), [], at, 2 * BUFFER.wide * s),
      ];
    }),
  ];
}

export const wagons: SpecOf<'wagons'> = {
  label: 'Train to pull',
  tool: {
    label: 'Train to pull',
    shelf: 'On rails',
    kinds: MACHINES,
    text: 'A hook and buffers behind the frame, with as many tonnes on them as you like',
    words: 'wagons cars carriages load weight hook coupling buffers slope hill locomotive railway',
  },
  add: (all, arborId) => {
    const design = {
      ...all,
      parts: all.parts.filter((p) => !(p.kind === 'wagons' && p.arborId === arborId)),
    };
    const u = sizeOf(design);
    // Behind the machine: away from its cylinders.
    const steam = design.parts.find((p) => p.kind === 'steam' && p.side);
    const ahead = steam?.kind === 'steam' && Math.cos((steam.direction * Math.PI) / 180) > 0.5;
    const made = addPart(design, 'Train', arborId, {
      ...{ kind: 'wagons', at: midOf(design), mass: tidy(60 * (u / 10) ** 3), slope: 0 },
      end: ahead ? 'left' : 'right',
    });
    return { ...made, design: settleOutside(made.design) };
  },
  numbers: { mass: [0, 1e6], slope: [-1000, 1000] },
  choices: () => ({ end: ['left', 'right'] }),
  size: (p) => `${plain(p.mass)} t`,
  load: true,
  outside: true,
  follows: () => true,
  hangs: () => true,
  settle: (p, design) => {
    const at = midOf(design);
    return at === p.at ? p : { ...p, at };
  },
  halfHeight: () => 0,
  reach: () => 1,
  discs: () => [],
  bodies: (p, design) => beamBodies(design, p),
  still: (p, _, design): Solid[] => {
    const { x, y, way, size } = hookAt(design, p);
    const d: Vec3 = [way, 0, 0];
    return [-1, 1].map((s) => ({
      ...{ id: p.id, arborId: `${p.id}/buffer`, shaft: false, lying: true, low: 0, high: size * BUFFER.long },
      axis: { o: [x, y, p.at + s * size * BUFFER.apart], u: [0, 0, 1], v: [0, 1, 0], d },
      wide: [(size * BUFFER.wide) / 2, (size * BUFFER.wide) / 2],
    }));
  },
  inertia: (p, design) => carried(p.mass, radiusOf(design, p) ?? 0),
  efforts: (p, { design, nominal, way }) => {
    const r = (radiusOf(design, p) ?? 0) / 1000;
    if (r === 0) return [];
    const { rolls, climbs } = drags(p);
    const near = Math.abs(nominal(p.arborId)) * 1e-3 || 1e-3;
    const drag = friction(rolls * r, near);
    // Uphill is where the machine wants to go.
    const back = -way(p.arborId) * climbs * r;
    return [
      {
        ...{ terms: [{ body: p.arborId, k: 1 }], part: p, knee: 0 },
        at: (speed) => {
          const [torque, slope] = drag(speed, null);
          return [torque + back, slope];
        },
      },
    ];
  },
  review: (p, { design, train, say }) => {
    if (radiusOf(design, p) === undefined) {
      say('warning', `${p.name} has to be on an axle with rail wheels.`, p.id);
      return;
    }
    const at = pull({ design, train }, (id) => {
      const part = design.parts.find((q) => q.id === id);
      return part?.kind === 'steam' ? meanTorque(part) : 0;
    });
    if (at && at.push > at.holds)
      say(
        'warning',
        `The wheels would slip: the engine pushes with ${kilo(at.push)}, and ${plain(at.weight)} t on the driving wheels hold only ${kilo(at.holds)}. Put more weight on them, or take less steam.`,
        p.id,
      );
  },
  fields: (p, design) => {
    const { rolls, climbs } = drags(p);
    return [
      {
        type: 'number',
        ...{ label: 'Weight of the train', value: p.mass, unit: 't', min: 0, max: 5000, step: 5 },
        to: (mass) => ({ mass }),
      },
      {
        type: 'number',
        ...{ label: 'Uphill', value: p.slope, unit: 'm in 1 km', min: 0, max: 100, step: 1 },
        to: (slope) => ({ slope }),
      },
      { type: 'fact', label: 'Holds back with', text: kilo(rolls + climbs) },
      {
        type: 'choice',
        ...{ label: 'Hook at', value: p.end, deep: true },
        options: [
          { value: 'left', label: 'The left end' },
          { value: 'right', label: 'The right end' },
        ],
        to: (end) => ({ end: end as WagonsPart['end'] }),
      },
      ...(radiusOf(design, p) === undefined
        ? [{ type: 'fact' as const, label: 'Rolls in one turn', text: 'No rail wheels yet', bad: true }]
        : []),
    ];
  },
};
const kilo = (newton: number) => `${plain(Number((newton / 1000).toPrecision(2)))} kN`;

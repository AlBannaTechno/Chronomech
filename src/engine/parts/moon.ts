import { addPart } from '../compose';
import { type Design, KITS, type Point } from '../design';
import type { Vec2 } from '../gear';
import { plateReach } from '../outline';
import { periodOf } from '../regulator';
import { Train } from '../train';
import {
  behindDial,
  type Daily,
  daily,
  dayStep,
  fingerWorks,
  hourly,
  meshed,
  perField,
  polar,
  seen,
  staffsAt,
  worksDiscs,
  worksMotion,
} from './calendar';
import { type Cog, crossings, type InnerTrain, type Pin } from './inner';
import { fine, plain, tidy } from './size';
import { type SpecOf, TIMED } from './types';

/** A disc with two moons behind the dial. Half a turn is one month of the moon. */
export interface MoonPart extends Daily {
  kind: 'moon';
  /** Radius of the disc, and from its arbor to the middle of the disc. */
  radius: number;
  distance: number;
  /** Direction to the disc as it is read, degrees. */
  direction: number;
  /** Which way round the wheel with the finger is, 1 or -1. */
  side: number;
  /** Days since the new moon at the start. */
  age: number;
  /** Teeth of the disc: 59, one for each day of two months, or the finer train that ends in 135. */
  teeth: 59 | 135;
}

const DEG = Math.PI / 180;
/** Days in a month of the moon by its train. The real one has 29.530588. */
export const monthOf = (p: Pick<MoonPart, 'teeth'>) => (p.teeth === 59 ? 29.5 : (7 * 135) / 16 / 2);
/** Middle of a moon from the middle of the disc, and its radius. */
export const moonShape = (radius: number) => ({ from: radius * 0.49, moon: radius * 0.36 });

/** The train to the finer disc: a star that goes on by one point a day, its pinion, a wheel in between. */
export const STAR = { points: 7, pinion: 16, idle: 20 };
/** The accurate disc turns one level in front of the wheel with the finger, so each gets a share of the width. */
const LAYER = 0.45;

type Shape = Pick<MoonPart, 'radius' | 'distance' | 'direction' | 'side' | 'teeth'>;

/** The disc, and the wheel with the finger that reaches it, as they are read. */
export function moonWorks(p: Shape) {
  const works = fingerWorks(p.distance * 0.7);
  const disc = polar(p.distance, p.direction);
  if (p.teeth === 135) return accurate(p, works, disc);
  // The finger has to end inside the teeth of the disc.
  const far = p.radius + works.finger - p.radius * 0.05;
  const cos = (works.distance ** 2 + p.distance ** 2 - far ** 2) / (2 * works.distance * p.distance);
  const off = Math.acos(Math.min(1, Math.max(-1, cos))) / DEG;
  const day = polar(works.distance, p.direction + p.side * off);
  return {
    ...{ ...works, disc, day, star: null },
    aim: Math.atan2(disc.y - day.y, disc.x - day.x),
    way: (p.direction + p.side * off) * DEG,
  };
}

function accurate(p: Shape, works: ReturnType<typeof fingerWorks>, disc: Point) {
  const fine = (2 * p.radius) / (p.teeth + 2.6);
  const radius = works.finger * 0.42;
  const [toDisc, toStar] = [(fine * (p.teeth + STAR.idle)) / 2, (fine * (STAR.pinion + STAR.idle)) / 2];
  // The star stands beside the disc, on the way to the middle, and the finger dips into it.
  const from = toDisc + toStar * 0.7;
  const lean = (p.direction + 180 - p.side * 28) * DEG;
  const star = { x: disc.x + from * Math.cos(lean), y: disc.y + from * Math.sin(lean) };
  const dip = radius * (0.1 + (0.0925 * radius) / works.finger);
  const middle = { x: 0, y: 0 };
  const off = (q: Point) => Math.hypot(q.x - disc.x, q.y - disc.y);
  const farther = (list: Point[]) => [...list].sort((a, b) => off(b) - off(a))[0];
  const day =
    farther(crossings(middle, works.distance, star, works.finger + radius - dip)) ??
    polar(works.distance, p.direction + 180);
  // Of the two places for the wheel in between, the one that is farther from the middle.
  const [one, two] = crossings(star, toStar, disc, toDisc) as [Point, Point];
  const idle = Math.hypot(one.x, one.y) > Math.hypot(two.x, two.y) ? one : two;
  return {
    ...{ ...works, disc, day, star: { ...star, radius, idle, module: fine } },
    aim: Math.atan2(star.y - day.y, star.x - day.x),
    way: Math.atan2(day.y, day.x),
  };
}

/** Heights of the level with the finger and of the one with the disc, from the middle, and how thick they are. */
export function moonLevels(p: Pick<MoonPart, 'teeth' | 'width' | 'faces'>) {
  if (p.teeth !== 135) return { finger: 0, disc: 0, width: p.width };
  const front = ((1 - LAYER) / 2) * p.width * (p.faces === 'down' ? -1 : 1);
  return { finger: -front, disc: front, width: p.width * LAYER };
}

/** The star with its pinion, and the wheel between that and the disc. */
function moonTrain(p: MoonPart, design: Design): InnerTrain | null {
  const { star, disc } = moonWorks(p);
  const home = design.arbors.find((a) => a.id === p.arborId);
  if (!star || !home || home.lying) return null;
  const levels = moonLevels(p);
  const drawn = (q: Point) => {
    const { x, y } = seen(q, p.faces);
    return { x: home.x + x, y: home.y + y };
  };
  const [at, turns, middle] = [drawn(star), drawn(star.idle), drawn(disc)];
  const common = { at: p.at + levels.disc, width: levels.width, module: star.module, bore: star.module * 2 };
  const way = Math.atan2(turns.y - middle.y, turns.x - middle.x);
  const cogs: Cog[] = [
    {
      ...{ name: 'idle', label: 'Moon wheel', ...turns, ...common, teeth: STAR.idle, material: 'brass' },
    },
    {
      ...{ name: 'pinion', label: 'Moon pinion', ...at, ...common, teeth: STAR.pinion, material: 'steel' },
      after: { name: 'idle', how: 'meshes' },
    },
  ];
  const pin = (name: string, label: string, q: Point, far: number): Pin => ({
    ...{ name, label, ...q, radius: star.module * 2 },
    ...{ low: Math.min(...ends(far)), high: Math.max(...ends(far)) },
  });
  const ends = (far: number) => [
    p.at + levels.disc - levels.width / 2,
    p.at + levels.disc + levels.width / 2,
    far,
  ];
  return {
    cogs,
    pins: [
      pin('idle', 'Moon wheel', turns, p.at + levels.disc),
      pin('star', 'Star', at, p.at + levels.finger * 1.8),
    ],
    lead: ({ days }) => {
      const read = discAngle(p, days);
      const angle = p.faces === 'down' ? Math.PI - read : read;
      return { idle: meshed(angle, p.teeth, STAR.idle, way) };
    },
  };
}

/** At new moon the two moons stand left and right, behind the dial. */
const discAngle = (p: Pick<MoonPart, 'age' | 'teeth'>, days: number) =>
  -(Math.PI * (p.age + dayStep(days))) / monthOf(p);

export const moon: SpecOf<'moon'> = {
  label: 'Moon phase',
  tool: {
    ...{ label: 'Moon phase', shelf: 'Dial and displays', kinds: TIMED, icon: 'moon' },
    text: 'Shows how full the moon is, in an opening of the dial',
    words: 'lunar month astronomy night calendar',
  },
  add: (design, arborId) => {
    const { base, home, per } = hourly(design, arborId, periodOf(design, new Train(design), arborId));
    const clean = { ...base, parts: base.parts.filter((p) => p.kind !== 'moon') };
    // Two levels: the finger with the star, and the disc in front of them.
    const width = design.kind === 'watch' ? 0.36 : 3.6;
    const { next, side, at } = behindDial(clean, width);
    const plate = design.plates.find((p) => p.role === 'dial') ?? design.plates[0];
    const size = plate ? plateReach(plate) : KITS[design.kind].plate.radius;
    const shape = {
      ...{ radius: tidy(size * 0.27), distance: tidy(size * 0.48), at, width },
      ...{ faces: side, teeth: 135 as const },
    };
    return addPart(next, 'Moon phase', home, {
      ...{ kind: 'moon', per, age: 9, ...shape },
      ...roomFor(next, home, shape),
    });
  },
  single: true,
  numbers: {
    ...{ radius: [1e-3, 1e5], width: [1e-4, 1e5], per: [0.01, 1e4], distance: [1e-3, 1e5] },
    ...{ direction: [-1e5, 1e5], age: [0, 30] },
  },
  choices: () => ({ faces: ['up', 'down'], teeth: [59, 135], side: [1, -1] }),
  size: (p) => `Disc Ø ${plain(p.radius * 2)}, ${p.teeth} teeth`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.distance + p.radius,
  discs: (p, at) => {
    const { module, day, disc, star } = moonWorks(p);
    const { finger, disc: front, width } = moonLevels(p);
    const round = (role: string, q: Point, radius: number, level: number) => {
      const { x, y } = seen(q, p.faces);
      return {
        ...{ partId: p.id, staffId: `${p.id}/${role}`, gear: false, radius, x: at.x + x, y: at.y + y },
        ...{ low: p.at + level - width / 2, high: p.at + level + width / 2 },
      };
    };
    return [
      ...worksDiscs({ ...p, at: p.at + finger, width }, at, day, module),
      ...(star ? [round('star', star, star.radius, finger)] : []),
      round('disc', disc, p.radius, front),
    ];
  },
  motions: (p, { days }) => {
    const { aim, way } = moonWorks(p);
    const disc = discAngle(p, days);
    // The star goes on by one of its points each day. A gap waits for the finger.
    const star = aim + Math.PI / STAR.points - (2 * Math.PI * dayStep(days)) / STAR.points;
    return { ...worksMotion(days, way, aim), disc, ...(p.teeth === 135 ? { star } : {}) };
  },
  inner: { turn: 0, train: moonTrain },
  windows: (p) => {
    const { disc } = moonWorks(p);
    const { from, moon: r } = moonShape(p.radius);
    const arc = (x: number, radius: number, a: number, b: number): Vec2[] =>
      Array.from({ length: 41 }, (_, i) => {
        const t = a + ((b - a) * i) / 40;
        return [disc.x + x + radius * Math.cos(t), disc.y + radius * Math.sin(t)];
      });
    return [
      [
        ...arc(0, from + r, 0, Math.PI),
        ...arc(-from, r, Math.PI, 0).slice(1),
        ...arc(from, r, Math.PI, 0).slice(0, -1),
      ],
    ];
  },
  review: daily,
  fields: (p, design) => [
    {
      type: 'number',
      ...{ label: 'Age of the moon', value: p.age, unit: 'days', min: 0, max: 29.5, step: 0.5 },
      to: (age) => ({ age }),
    },
    {
      type: 'number',
      ...{ label: 'Direction', value: p.direction, unit: '°', step: 5 },
      to: (direction) => ({ direction }),
    },
    {
      type: 'choice',
      ...{ label: 'Accuracy', value: p.teeth },
      options: [
        { value: 135, label: 'A day off in 122 years' },
        { value: 59, label: 'A day off in 2.6 years' },
      ],
      to: (teeth) => ({ teeth: Number(teeth) === 59 ? 59 : 135 }),
    },
    {
      type: 'number',
      ...fine(design),
      label: 'Disc radius',
      value: p.radius,
      to: (radius) => ({ radius }),
      deep: true,
    },
    {
      type: 'number',
      ...{ ...fine(design), label: 'Distance from the centre', value: p.distance, deep: true },
      to: (distance) => ({ distance }),
    },
    perField(p),
    {
      type: 'fact',
      ...{ label: 'Train', deep: true },
      text:
        p.teeth === 59
          ? 'One tooth of 59 a day'
          : `A star of ${STAR.points}, one point a day, then ${STAR.pinion}, ${STAR.idle}, 135`,
    },
  ],
};

/** Below, above, or beside the centre, wherever no arbor comes through. */
function roomFor(
  design: Design,
  arborId: string,
  p: Pick<MoonPart, 'radius' | 'distance' | 'at' | 'width' | 'faces' | 'teeth'>,
) {
  const home = design.arbors.find((a) => a.id === arborId) ?? { x: 0, y: 0 };
  const staffs = staffsAt(design, p.at, p.width, arborId);
  // Hands of their own on the dial should stay clear of it.
  const others = design.parts.flatMap((q) =>
    q.kind === 'reserve' || (q.kind === 'hand' && q.arborId !== arborId && q.shows === 'second')
      ? design.arbors.filter((a) => a.id === q.arborId && Math.hypot(a.x - home.x, a.y - home.y) > 1e-3)
      : [],
  );
  let best = { direction: 270, side: 1, room: Number.NEGATIVE_INFINITY };
  for (const [direction, side] of [270, 90, 180, 0].flatMap((d) => [1, -1].map((s) => [d, s] as const))) {
    const { day, disc, finger, star } = moonWorks({ ...p, direction, side });
    const [a, b] = [seen(disc, p.faces), seen(day, p.faces)];
    const c = star && seen(star, p.faces);
    const off = (s: { x: number; y: number }, q: { x: number; y: number }) =>
      Math.hypot(s.x - home.x - q.x, s.y - home.y - q.y);
    const room = Math.min(
      p.radius * 0.1,
      ...staffs.flatMap((s) => [
        off(s, a) - p.radius - s.diameter / 2,
        off(s, b) - finger - s.diameter / 2,
        ...(c && star ? [off(s, c) - star.radius - s.diameter / 2] : []),
      ]),
      ...others.map((s) => off(s, a) - p.radius * 1.6),
    );
    if (room > best.room + 1e-6) best = { direction, side, room };
  }
  return { direction: best.direction, side: best.side };
}

/** Outline of the star wheel, with a point along x. */
export const starShape = (radius: number): Vec2[] =>
  Array.from({ length: STAR.points * 4 }, (_, i): Vec2 => {
    const step = (2 * Math.PI) / STAR.points;
    const a = (Math.floor(i / 4) + ([-0.045, 0.045, 0.33, 0.67][i % 4] as number)) * step;
    const r = i % 4 < 2 ? radius : radius * 0.52;
    return [r * Math.cos(a), r * Math.sin(a)];
  });

/** A few stars between the two moons. */
export const starsOf = (radius: number) =>
  [
    [0.12, 0.62, 1],
    [-0.2, 0.78, 0.7],
    [-0.02, 0.36, 0.8],
    [0.3, 0.84, 0.6],
    [-0.1, -0.6, 0.9],
    [0.18, -0.8, 0.7],
    [0.02, -0.34, 0.7],
    [-0.3, -0.82, 0.8],
  ].map(([x, y, s]) => ({
    ...{ x: (x as number) * radius, y: (y as number) * radius, r: (s as number) * radius * 0.028 },
  }));

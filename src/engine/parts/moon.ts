import { addPart } from '../compose';
import { type Design, KITS } from '../design';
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
  perField,
  polar,
  seen,
  staffsAt,
  worksDiscs,
  worksMotion,
} from './calendar';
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

/** The disc, and the wheel with the finger that reaches it, as they are read. */
export function moonWorks(p: Pick<MoonPart, 'radius' | 'distance' | 'direction' | 'side'>) {
  const works = fingerWorks(p.distance * 0.7);
  // The finger has to end inside the teeth of the disc.
  const far = p.radius + works.finger - p.radius * 0.05;
  const cos = (works.distance ** 2 + p.distance ** 2 - far ** 2) / (2 * works.distance * p.distance);
  const off = Math.acos(Math.min(1, Math.max(-1, cos))) / DEG;
  const disc = polar(p.distance, p.direction);
  const day = polar(works.distance, p.direction + p.side * off);
  return {
    ...works,
    disc,
    day,
    aim: Math.atan2(disc.y - day.y, disc.x - day.x),
    way: (p.direction + p.side * off) * DEG,
  };
}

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
    const width = design.kind === 'watch' ? 0.2 : 2;
    const { next, side, at } = behindDial(clean, width);
    const plate = design.plates.find((p) => p.role === 'dial') ?? design.plates[0];
    const size = plate ? plateReach(plate) : KITS[design.kind].plate.radius;
    const shape = { radius: tidy(size * 0.27), distance: tidy(size * 0.48), at, width, faces: side };
    return addPart(next, 'Moon phase', home, {
      ...{ kind: 'moon', per, age: 9, teeth: 135, ...shape },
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
    const { module, day, disc } = moonWorks(p);
    const middle = seen(disc, p.faces);
    return [
      ...worksDiscs(p, at, day, module),
      {
        ...{ partId: p.id, staffId: `${p.id}/disc`, gear: false, radius: p.radius },
        ...{ x: at.x + middle.x, y: at.y + middle.y },
        ...{ low: p.at - p.width / 2, high: p.at + p.width / 2 },
      },
    ];
  },
  motions: (p, { days }) => {
    const { aim, way } = moonWorks(p);
    // At new moon the two moons stand left and right, behind the dial.
    return { ...worksMotion(days, way, aim), disc: -(Math.PI * (p.age + dayStep(days))) / monthOf(p) };
  },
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
      text: p.teeth === 59 ? 'One tooth of 59 a day' : 'A star of 7, then 16 to 135',
    },
  ],
};

/** Below, above, or beside the centre, wherever no arbor comes through. */
function roomFor(
  design: Design,
  arborId: string,
  p: Pick<MoonPart, 'radius' | 'distance' | 'at' | 'width' | 'faces'>,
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
    const { day, disc, finger } = moonWorks({ ...p, direction, side });
    const [a, b] = [seen(disc, p.faces), seen(day, p.faces)];
    const off = (s: { x: number; y: number }, q: { x: number; y: number }) =>
      Math.hypot(s.x - home.x - q.x, s.y - home.y - q.y);
    const room = Math.min(
      p.radius * 0.1,
      ...staffs.flatMap((s) => [off(s, a) - p.radius - s.diameter / 2, off(s, b) - finger - s.diameter / 2]),
      ...others.map((s) => off(s, a) - p.radius * 1.6),
    );
    if (room > best.room + 1e-6) best = { direction, side, room };
  }
  return { direction: best.direction, side: best.side };
}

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

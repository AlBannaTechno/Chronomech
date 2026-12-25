import { addPart } from '../compose';
import { type Design, KITS } from '../design';
import type { Vec2 } from '../gear';
import { plateReach } from '../outline';
import { HAND_PERIOD } from '../regulator';
import { type Day, dayAt, dayNumber, inWords, lengthOf, MONTHS, WEEKDAYS, weekdayOf, YEARS } from './almanac';
import { behindDial, DRIVE, daily, hourly, meshed } from './calendar';
import { hand } from './chronograph';
import { periodIn, room } from './seat';
import { fine, plain, tidy } from './size';
import { type Memory, type Now, type OnArbor, type SpecOf, TIMED } from './types';
import {
  arc,
  bodiesFrom,
  cogwheel,
  discsFrom,
  type Flat,
  faceOfDial,
  lever,
  round,
  star,
  trimPosts,
} from './works';

/** Shows weekday, date, month and leap year, and knows how long each month is. */
export interface PerpetualPart extends OnArbor {
  kind: 'perpetual';
  faces: 'up' | 'down';
  /** Turns of its arbor in a day: two for the hour hand. */
  per: number;
  width: number;
  /** Radius of the room behind the dial that all of it is drawn for. */
  radius: number;
  /** The date that it was set to. */
  year: number;
  month: number;
  day: number;
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const LAYERS = 5;
/** Seconds that the jump at midnight takes, and how far the finger springs ahead, rad. */
const JUMP = 1.6;
const AHEAD = 0.7;
/** Share of the jump in which the cam pushes the lever, before it lets it fall back. */
const PUSH = 0.8;

/** Where everything stands, for a radius of 1, as it is read. */
const DAY_WHEEL: Vec2 = [-0.42, 0];
const WEEKDAY: Vec2 = [-0.385, 0.42];
const MONTH: Vec2 = [0.385, 0.42];
const CAM: Vec2 = [0.46, 0];
const DATE: Vec2 = [0, -0.52];
const PIVOT: Vec2 = [-0.12, -0.16];
const STAR = { date: 0.1, weekday: 0.12, snail: 0.13 };
const DISC = { words: 0.35, date: 0.415 };
const RINGS = { words: 0.25, date: 0.35 };

const less = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const size = ([x, y]: Vec2) => Math.hypot(x, y);
const aim = ([x, y]: Vec2) => Math.atan2(y, x);
const go = ([x, y]: Vec2, r: number, a: number): Vec2 => [x + r * Math.cos(a), y + r * Math.sin(a)];
const about = ([x, y]: Vec2, a: number): Vec2 => [
  PIVOT[0] + (x - PIVOT[0]) * Math.cos(a) - (y - PIVOT[1]) * Math.sin(a),
  PIVOT[1] + (x - PIVOT[0]) * Math.sin(a) + (y - PIVOT[1]) * Math.cos(a),
];
/** Where a lever touches a round piece, so that it moves straight towards its middle. */
const touch = (at: Vec2, r: number, side: 1 | -1): Vec2 => {
  const way = less(at, PIVOT);
  return go(PIVOT, Math.sqrt(size(way) ** 2 - r ** 2), aim(way) + side * Math.asin(r / size(way)));
};
const PAWL = go(DATE, STAR.date, aim(less(PIVOT, DATE)));
/** Turn of the big lever that moves the date by one day, rad. */
const STEP = (STAR.date * TAU) / 31 / size(less(PAWL, PIVOT));
const FEELER = touch(CAM, 0.115, 1);
const FOLLOWER = touch(DAY_WHEEL, 0.1, 1);
/** Height of the cams when the lever stands some days back. */
const camAt = (back: number) => size(less(about(FEELER, -back * STEP), CAM));
const pushAt = (back: number) => size(less(about(FOLLOWER, -back * STEP), DAY_WHEEL));

const MODULE = size(less(CAM, MONTH)) / 30;
const OUT = {
  cam: aim(less(CAM, DATE)),
  month: aim(less(MONTH, CAM)),
  weekday: aim(less(WEEKDAY, DAY_WHEEL)),
};

/** The day that is shown, counted from the first of January 2000, and the seconds since it came. */
export function shownDay(p: Day, days: number, memory: Memory = {}) {
  const whole = Math.floor(days + 1e-9);
  return { number: dayNumber(p) + whole - (memory.from ?? 0), seconds: Math.max(0, days - whole) * 86400 };
}

/** Months since the start of a leap year, 0 to 47. */
export const camMonth = ({ year, month }: Day) => (((year % 4) + 4) % 4) * 12 + month - 1;

const same = (p: Day) => dayNumber(p);

export const perpetual: SpecOf<'perpetual'> = {
  label: 'Perpetual calendar',
  tool: {
    ...{ label: 'Perpetual calendar', shelf: 'Dial and displays', kinds: TIMED, icon: 'perpetual' },
    text: 'Weekday, date, month and leap year. It knows how long every month is',
    words: 'day date month year leap february weekday perpetual annual calendar',
  },
  add: (design, arborId) => {
    const { base, home, per } = hourly(design, arborId, periodIn(design, arborId));
    const clean = { ...base, parts: base.parts.filter((p) => p.kind !== 'perpetual' && p.kind !== 'date') };
    const width = tidy((design.kind === 'watch' ? 0.16 : 1.6) * LAYERS);
    const { next, side, at } = behindDial(clean, width);
    const { plate } = faceOfDial(next, side);
    const reach = plate ? plateReach(plate) : KITS[design.kind].plate.radius;
    const now = new Date();
    return addPart(trimPosts(next, at - width / 2, at + width / 2), 'Perpetual calendar', home, {
      ...{ kind: 'perpetual', faces: side, per, at, width, radius: tidy(reach * 0.96) },
      ...{ year: Math.min(YEARS.to, now.getFullYear()), month: now.getMonth() + 1, day: now.getDate() },
    });
  },
  single: true,
  every: HAND_PERIOD.hour,
  numbers: {
    ...{ per: [0.01, 1e4], width: [1e-4, 1e5], radius: [1e-3, 1e5] },
    ...{ year: [YEARS.from, YEARS.to], month: [1, 12], day: [1, 31] },
  },
  choices: () => ({ faces: ['up', 'down'] }),
  size: (p) => `Ø ${plain(p.radius * 2)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius * 0.94,
  flats: flatsOf,
  bodies: (p, design) => bodiesFrom(p, flatsOf(p, design)),
  discs: (p, at, design) =>
    discsFrom(
      p,
      at,
      flatsOf(p, design).filter((f) => !f.front),
    ),
  motions,
  windows: (p) => {
    const at = (x: number, y: number, w: number, h: number): Vec2[] =>
      [
        [-w, -h],
        [w, -h],
        [w, h],
        [-w, h],
      ].map(([u = 0, v = 0]): Vec2 => [(x + u) * p.radius, (y + v) * p.radius]);
    const side = MONTH[0] - RINGS.words;
    return [
      at(-side, MONTH[1], 0.107, 0.07),
      at(side, MONTH[1], 0.107, 0.07),
      at(DATE[0], DATE[1] - RINGS.date, 0.037, 0.045),
    ];
  },
  act: {
    start: (p) => ({ from: 0, set: same(p) }),
    // A date that is set while it runs is the date of today, not that of the start.
    step: (p, memory, { days }) =>
      memory.set === same(p) ? memory : { from: Math.floor(days + 1e-9), set: same(p) },
    reads: (p, { days, memory }) => {
      const { number } = shownDay(p, days, memory);
      return [{ label: 'It shows', text: inWords(number) }];
    },
  },
  review: (p, context) => {
    daily(p, context);
    room(p, context);
  },
  fields: (p, design) => [
    {
      type: 'number',
      ...{ label: 'Set to day', value: Math.min(p.day, lengthOf(p.year, p.month)) },
      ...{ min: 1, max: lengthOf(p.year, p.month), whole: true, buttons: true },
      to: (day) => ({ day }),
    },
    {
      type: 'choice',
      ...{ label: 'Set to month', value: p.month },
      options: MONTHS.map((label, i) => ({ value: i + 1, label })),
      to: (month) => ({ month: Number(month), day: Math.min(p.day, lengthOf(p.year, Number(month))) }),
    },
    {
      type: 'number',
      ...{ label: 'Set to year', value: p.year, min: YEARS.from, max: YEARS.to, whole: true, buttons: true },
      to: (year) => ({ year, day: Math.min(p.day, lengthOf(year, p.month)) }),
    },
    { type: 'fact', label: 'Leap years', text: 'By itself, until 28 February 2100' },
    {
      type: 'number',
      ...fine(design),
      ...{ label: 'Room behind the dial', value: p.radius, deep: true },
      to: (radius) => ({ radius }),
    },
  ],
};

function motions(p: PerpetualPart, { days, memory }: Now): Record<string, number> {
  const { number, seconds } = shownDay(p, days, memory);
  const today = dayAt(number);
  const before = dayAt(number - 1);
  const jump = Math.min(1, seconds / JUMP);
  const pushed = Math.min(1, jump / PUSH);
  // How many days the lever stands back: on the cam of the month, or as far as the finger has pushed it.
  const need = (d: Day) => 32 - lengthOf(d.year, d.month);
  const ends = today.month !== before.month;
  const rest = jump < PUSH ? need(before) : need(today);
  const cam = jump < PUSH ? 4 * (1 - pushed) : (4 * (jump - PUSH)) / (1 - PUSH);
  const back = Math.min(rest, cam);
  // On other days the pawl finds a tooth only on the last bit of its way.
  const steps = ends ? need(before) : 1;
  const left = Math.max(0, jump < PUSH ? Math.min(steps, back) : 0);
  const month = camMonth(today) - (ends ? Math.min(1, left) : 0);
  const turn = TAU * (days % 1);
  const ahead = Math.max(0, jump * AHEAD - turn);
  const day = OUT.weekday + turn;
  const wheel = 2 * -TAU * days;
  return {
    wheel,
    day: meshed(wheel, DRIVE.wheel, DRIVE.day, Math.PI),
    // The finger springs ahead of its wheel at midnight, which takes until the small hours to catch up.
    finger: day - AHEAD / 2 + ahead,
    weekday: -((weekdayOf(number) - (1 - pushed)) * TAU) / 7,
    date: -((today.day - 1 - left) * TAU) / 31,
    cam: (month * TAU) / 48,
    month: meshed((month * TAU) / 48, 48, 12, OUT.month),
    names: -(((month % 12) + 12) % 12) * 30 * DEG,
    lever: -back * STEP,
  };
}

function flatsOf(p: PerpetualPart, design: Design): Flat[] {
  const S = p.radius;
  const thin = p.width / LAYERS;
  const up = (n: number) => (n - (LAYERS - 1) / 2) * thin;
  const thick = thin * 0.72;
  const side = p.faces === 'down' ? -1 : 1;
  const face = side * (faceOfDial(design, p.faces).z - p.at);
  const scale = p.width / (0.16 * LAYERS);
  const at = ([x, y]: Vec2) => ({ x: x * S, y: y * S });
  const mm = (list: Vec2[]): Vec2[] => list.map(([x, y]) => [x * S, y * S]);
  const own = (list: Vec2[]) => mm(list.map((q) => less(q, PIVOT)));
  const small = (size(DAY_WHEEL) * 2) / (DRIVE.wheel + DRIVE.day);
  const reach = size(less(WEEKDAY, DAY_WHEEL)) - STAR.weekday + 0.03;
  const month = size(less(CAM, DATE)) - MODULE * 25 + 0.022;
  const post = (n: number, place: Vec2, r = 0.02): Flat => ({
    ...{ up: up(n) + thick * 0.45, thick, tone: 'blued', ...at(place), ...round(r * S), fills: [] },
  });
  const names = (list: string[], r: number, from: number, upright: number, high: number) => ({
    words: list.map((text, i) => {
      const a = from + (i / list.length) * TAU;
      return { text, x: r * S * Math.cos(a), y: r * S * Math.sin(a), size: high * S, turn: a - upright };
    }),
  });
  const short = (n: string) => n.slice(0, 3);
  const feelerAt = aim(less(FEELER, CAM));
  const followerAt = aim(less(FOLLOWER, DAY_WHEEL));
  const spokes = 5;
  return [
    // From the hour hand to the wheel that turns once a day.
    { up: up(0), thick, tone: 'brass', motion: 'wheel', ...cogwheel(DRIVE.wheel, small * S, 0.05 * S) },
    {
      up: up(0),
      thick,
      tone: 'brass',
      ...at(DAY_WHEEL),
      motion: 'day',
      ...cogwheel(DRIVE.day, small * S, 0.018 * S, spokes),
    },
    // The wheel with 48 months, moved on by a finger on the arbor of the date.
    {
      up: up(1),
      thick,
      tone: 'brass',
      ...at(CAM),
      motion: 'cam',
      ...cogwheel(48, MODULE * S, 0.018 * S, spokes),
    },
    {
      up: up(1),
      thick,
      tone: 'steel',
      ...at(MONTH),
      motion: 'month',
      ...cogwheel(12, MODULE * S, 0.015 * S),
    },
    {
      ...{ up: up(1), thick, tone: 'steel', ...at(DATE), motion: 'date', turn: OUT.cam - 0.17 },
      ...lever(
        [
          [0, 0],
          [month * 0.8 * S, 0],
          [month * S, 0],
        ],
        [0.035 * S, 0.018 * S, 0.006 * S],
      ),
    },
    // The cams: a notch for every month that is short, and a rise that pushes the lever at midnight.
    {
      ...{ up: up(2), thick, tone: 'gold', ...at(CAM), motion: 'cam', turn: feelerAt },
      loops: () => [
        Array.from({ length: 48 }, (_, i) => {
          const r = camAt(32 - lengthOf(2000 + Math.floor(i / 12), (i % 12) + 1)) - 0.012;
          return [0.47, 0, -0.47].map((k) => go([0, 0], r * S, ((k - i) / 48) * TAU));
        })
          .flat()
          .reverse(),
        round(0.018 * S).loops()[0] as Vec2[],
      ],
      fills: [[0, 0, 0.18 * S]],
    },
    {
      ...{
        up: up(2),
        thick,
        tone: 'steel',
        ...at(DAY_WHEEL),
        motion: 'finger',
        turn: followerAt - OUT.weekday - AHEAD / 2,
      },
      loops: () => [
        Array.from({ length: 180 }, (_, i): Vec2 => {
          // The rise comes under the arm while it springs ahead, and lets go at the end.
          const a = (i / 180) * TAU;
          const last = AHEAD * (1 - PUSH);
          const rise = a < last ? a / last : Math.max(0, 1 - a / AHEAD) / PUSH;
          return go([0, 0], (pushAt(4 * (1 - rise)) - 0.012) * S, a);
        }),
        round(0.018 * S).loops()[0] as Vec2[],
      ],
      fills: [[0, 0, 0.14 * S]],
    },
    {
      ...{ up: up(2), thick, tone: 'brass', ...at(DATE), motion: 'date', turn: aim(less(PAWL, DATE)) },
      // A disc with one step, which the lever finds only at the end of a month.
      loops: () => [
        Array.from({ length: 62 }, (_, i) =>
          go([0, 0], (STAR.snail - 0.035 * (i / 61)) * S, -(i / 62) * TAU),
        ).reverse(),
        round(0.018 * S).loops()[0] as Vec2[],
      ],
      fills: [[0, 0, STAR.snail * S]],
    },
    // The big lever: one arm on each cam, and one that moves the date.
    {
      ...{ up: up(2), thick, tone: 'steel', ...at(PIVOT), motion: 'lever' },
      ...lever(own([FEELER, [0.19, -0.03], [0.02, -0.125], PIVOT]), [
        0.008 * S,
        0.014 * S,
        0.017 * S,
        0.034 * S,
      ]),
    },
    {
      ...{ up: up(2), thick, tone: 'steel', ...at(PIVOT), motion: 'lever' },
      ...lever(own([FOLLOWER, [-0.27, -0.13], PIVOT]), [0.008 * S, 0.015 * S, 0.03 * S]),
    },
    {
      ...{ up: up(2), thick, tone: 'steel', ...at(PIVOT), motion: 'lever' },
      ...lever(own([PIVOT, go(DATE, STAR.snail + 0.012, aim(less(PIVOT, DATE)))]), [0.03 * S, 0.01 * S]),
    },
    {
      ...{ up: up(3), thick, tone: 'steel', ...at(PIVOT), motion: 'lever' },
      ...lever(own([PIVOT, go(DATE, STAR.date - 0.004, aim(less(PIVOT, DATE)))]), [0.022 * S, 0.006 * S]),
    },
    post(3, PIVOT),
    // Stars under the discs, and the finger for the weekday.
    {
      ...{ up: up(3), thick, tone: 'steel', ...at(DATE), motion: 'date', turn: aim(less(PAWL, DATE)) },
      ...star(31, (STAR.date + 0.006) * S, (STAR.date - 0.012) * S, 0.018 * S, 0.25),
    },
    {
      ...{
        up: up(3),
        thick,
        tone: 'steel',
        ...at(WEEKDAY),
        motion: 'weekday',
        turn: OUT.weekday + Math.PI + Math.PI / 7,
      },
      ...star(7, STAR.weekday * S, 0.075 * S, 0.018 * S),
    },
    {
      ...{ up: up(3), thick, tone: 'brass', ...at(DAY_WHEEL), motion: 'finger' },
      ...lever(
        [
          [0, 0],
          [reach * 0.75 * S, 0],
          [reach * S, 0],
        ],
        [0.03 * S, 0.02 * S, 0.008 * S],
      ),
    },
    // What is seen through the windows.
    {
      ...{ up: up(4) + thin * 0.24, thick: thick * 0.7, tone: 'enamel', ...at(WEEKDAY), motion: 'weekday' },
      ...round(DISC.words * S, 0.018 * S),
      print: names(WEEKDAYS.map(short), RINGS.words, 0, 0, 0.082),
    },
    {
      ...{ up: up(4) + thin * 0.24, thick: thick * 0.7, tone: 'enamel', ...at(MONTH), motion: 'names' },
      ...round(DISC.words * S, 0.018 * S),
      print: names(MONTHS.map(short), RINGS.words, Math.PI, Math.PI, 0.082),
    },
    {
      ...{ up: up(4) + thin * 0.24, thick: thick * 0.7, tone: 'enamel', ...at(DATE), motion: 'date' },
      ...round(DISC.date * S, 0.018 * S),
      print: names(
        Array.from({ length: 31 }, (_, i) => `${i + 1}`),
        RINGS.date,
        -Math.PI / 2,
        -Math.PI / 2,
        0.056,
      ),
    },
    // Which of the four years it is, in front of the dial.
    {
      ...{ up: face + 0.03 * scale, thick: 0.04 * scale, tone: 'enamel', front: true, ...at(CAM) },
      loops: () => [arc(0, 0.15 * S, 0, TAU, 72).slice(0, 72)],
      print: {
        ticks: [{ count: 4, from: 0.09 * S, to: 0.15 * S }],
        words: ['L', '1', '2', '3'].map((text, i) => {
          const [x, y] = go([0, 0], 0.1 * S, Math.PI / 2 + ((i + 0.5) * TAU) / 4 - Math.PI / 4);
          return { text, x, y, size: 0.07 * S };
        }),
      },
    },
    ...hand(
      { x: CAM[0] * S, y: CAM[1] * S },
      'cam',
      0.085 * S,
      0.02 * S,
      face + 0.1 * scale,
      0.04 * scale,
      'blued',
      Math.PI / 4,
    ),
  ];
}

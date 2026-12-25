import { addPart } from '../compose';
import { arborOf } from '../design';
import type { Vec2 } from '../gear';
import { HAND_PERIOD } from '../regulator';
import { behindDial, hourly } from './calendar';
import { onRightArbor, periodIn, room } from './seat';
import { plain, tidy } from './size';
import {
  type Blow,
  edgeTowards,
  FIRST,
  hammerAt,
  LIFT,
  pealFlats,
  pealOf,
  progress,
  type Rack,
  rackFlats,
  rackMotions,
  roomBehind,
  snail,
  snailRadius,
  sound,
} from './striking';
import type { Memory, Moment, Now, OnArbor, SpecOf } from './types';
import { bodiesFrom, discsFrom, type Flat, lever, round, trimPosts } from './works';

/** Strikes the hours, and the quarters if one likes, on bells over the clock. */
export interface StrikePart extends OnArbor {
  kind: 'strike';
  faces: 'up' | 'down';
  /** Turns of its arbor in a day: two for the hour hand. */
  per: number;
  width: number;
  /** Radius of the room that its levers have, mm, and from the middle to the outside of the clock. */
  size: number;
  edge: number;
  /** Where the bells stand, as it is read, degrees. */
  direction: number;
  /** How it knows how often to strike: from the hands, or by counting on. */
  counts: 'snail' | 'wheel';
  quarters: 'none' | 'two' | 'melody';
  silent?: boolean;
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** Seconds from one blow to the next. */
const BEAT = 1.3;
const LAYERS = 4;

/** Half tones over the lowest bell: that of the hours, and four for the melody. */
const TONES = { none: [0], two: [0, 7], melody: [0, 16, 14, 12, 7] };
/** The melody of the quarters, by the number of the bell. The full hour has four lines of it. */
const LINES: Record<string, number[]> = {
  a: [1, 2, 3, 4],
  b: [3, 1, 2, 4],
  c: [3, 2, 1, 3],
  d: [1, 3, 2, 4],
  e: [4, 2, 1, 3],
};
const SONG = [['b', 'c', 'd', 'e'], ['a'], ['b', 'c'], ['d', 'e', 'a']];

/** Lines of the melody or pairs of blows for a quarter. The hour itself comes after them. */
export const quartersFor = (p: Pick<StrikePart, 'quarters' | 'counts'>, quarter: number) =>
  p.quarters === 'none' || p.counts === 'wheel' ? 0 : p.quarters === 'melody' && quarter === 0 ? 4 : quarter;

/** All blows for a time: the quarters first, and at the full hour as many as the hour says. */
export function strokes(
  p: Pick<StrikePart, 'quarters' | 'counts'>,
  hour: number,
  quarter: number,
  /** The hour as well, also when it is not full, for somebody who asks for the time. */
  whole = false,
) {
  const tones = TONES[p.quarters];
  const quarters: Blow[] = [];
  let at = FIRST;
  const add = (list: Blow[], bell: number) =>
    list.push({ at, bell, note: { on: 'bell', tone: tones[bell] ?? 0, loud: bell === 0 ? 1 : 0.7 } });
  /** The first blow of each line or pair, which is when the rack is gathered by one. */
  const steps: Blow[] = [];
  if (quartersFor(p, quarter) > 0) {
    const lines =
      p.quarters === 'melody' ? (SONG[quarter] as string[]) : Array.from({ length: quarter }, () => '');
    for (const line of lines) {
      const bells = p.quarters === 'melody' ? (LINES[line] as number[]) : [1, 0];
      bells.forEach((bell, i) => {
        add(quarters, bell);
        if (i === 0) steps.push(quarters.at(-1) as Blow);
        at += p.quarters === 'melody' ? 0.62 : 0.5;
      });
      at += p.quarters === 'melody' ? 0.5 : 0.6;
    }
    at += 0.5;
  }
  const hours: Blow[] = [];
  if (quarter === 0 || whole)
    for (let i = 0; i < hour; i++) {
      add(hours, 0);
      at += BEAT;
    }
  const all = [...quarters, ...hours];
  return { all, hours, steps, ends: (all.at(-1)?.at ?? 0) + BEAT };
}

/** Hour as it is struck, 1 to 12, and quarter, 0 to 3, for days since midnight. */
export function timeOf(days: number) {
  const quarters = Math.floor(days * 96 + 1e-6);
  const hour = ((Math.floor(quarters / 4) % 12) + 12) % 12;
  return { hour: hour === 0 ? 12 : hour, quarter: ((quarters % 4) + 4) % 4 };
}

const HOURS: Rack = { steps: 12, step: 0.0115, least: 0.07, touch: Math.PI, size: 1 };
const quarterRack = (p: Pick<StrikePart, 'quarters'>): Rack => ({
  ...{ steps: p.quarters === 'melody' ? 4 : 3, step: 0.03, least: 0.07, touch: 0, size: 1 },
});
/** Blows in 12 hours, which are the divisions of a count wheel, and those up to an hour. */
export const ROUND = 78;
export const upTo = (hour: number) => (hour * (hour + 1)) / 2;

export const strike: SpecOf<'strike'> = {
  label: 'Striking work',
  tool: {
    ...{ label: 'Striking work', shelf: 'Dial and displays', kinds: ['clock', 'large'], icon: 'strike' },
    text: 'Strikes the hours on a bell, and the quarters if you like. Click the arbor of the hour hand',
    words: 'chime bell gong hour quarter rack snail count wheel westminster ding dong hammer sonnerie',
  },
  add: (design, arborId) => {
    const { base, home, per } = hourly(design, arborId, periodIn(design, arborId));
    const clean = { ...base, parts: base.parts.filter((p) => p.kind !== 'strike') };
    const thin = clean.kind === 'watch' ? 0.16 : clean.kind === 'clock' ? 1.6 : 16;
    const width = tidy(thin * LAYERS);
    const { next, side, at } = behindDial(clean, width);
    const middle = arborOf(next, home);
    const { size } = roomBehind(next, side, middle);
    const made = trimPosts(next, at - width / 2, at + width / 2);
    return addPart(made, 'Striking work', home, {
      ...{ kind: 'strike', faces: side, per, at, width, size: tidy(size * 0.98), direction: 90 },
      ...{ edge: tidy(edgeTowards(next, side, middle, Math.PI / 2)), counts: 'snail', quarters: 'none' },
    });
  },
  single: true,
  every: HAND_PERIOD.hour,
  numbers: {
    ...{ per: [0.01, 1e4], width: [1e-4, 1e5], size: [1e-3, 1e5], edge: [1e-3, 1e5], direction: [-1e5, 1e5] },
  },
  choices: () => ({
    ...{ faces: ['up', 'down'], counts: ['snail', 'wheel'], quarters: ['none', 'two', 'melody'] },
  }),
  size: (p) => `${TONES[p.counts === 'wheel' ? 'none' : p.quarters].length} bells, room of ${plain(p.size)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.size * 0.7,
  flats: flatsOf,
  bodies: (p) => bodiesFrom(p, flatsOf(p)),
  discs: (p, at) => discsFrom(p, at, flatsOf(p)),
  motions,
  act: {
    start: (_, { days }) => {
      const { hour } = timeOf(days);
      return { was: days, time: -1, hour, quarter: 0, count: upTo(hour) % ROUND };
    },
    step,
    buttons: (p, memory) => [
      p.counts === 'snail'
        ? { key: 'again', label: 'Strike the time now' }
        : { key: 'on', label: 'Let it strike once', off: (memory.time ?? -1) >= 0 },
    ],
    push: (_, memory, key, { days }) => {
      const { hour, quarter } = timeOf(days);
      if (key === 'on') return { ...memory, time: 0, quarter: 0, whole: 0, hour: nextOf(memory) };
      return { ...memory, time: 0, hour, said: hour, quarter, whole: 1 };
    },
    click: (p) => (p.counts === 'snail' ? 'again' : 'on'),
    reads: (p, { memory = {}, days }) => {
      const { hour } = timeOf(days);
      const said = struckBy(p, memory);
      return [
        {
          label: 'Struck last',
          text: said === null ? 'Has not struck yet' : `${said} o’clock`,
          bad: p.counts === 'wheel' && said !== null && said !== hour && (memory.time ?? -1) < 0,
        },
      ];
    },
  },
  review: (p, context) => {
    onRightArbor(p, HAND_PERIOD.hour, context);
    room(p, context);
  },
  fields: (p) => [
    {
      type: 'choice',
      ...{ label: 'It strikes', value: p.silent ? 1 : 0, switch: true },
      options: [
        { value: 0, label: 'On time' },
        { value: 1, label: 'Not at all' },
      ],
      to: (v) => ({ silent: Number(v) === 1 }),
    },
    {
      type: 'choice',
      ...{ label: 'Counts with', value: p.counts },
      options: [
        { value: 'snail', label: 'A snail on the hour hand' },
        { value: 'wheel', label: 'A count wheel' },
      ],
      to: (counts) => ({ counts: counts === 'wheel' ? 'wheel' : 'snail' }),
    },
    ...(p.counts === 'snail'
      ? [
          {
            type: 'choice' as const,
            ...{ label: 'Quarters', value: p.quarters },
            options: [
              { value: 'none', label: 'None, only the hours' },
              { value: 'two', label: 'Ding dong on two bells' },
              { value: 'melody', label: 'A melody on five bells' },
            ],
            to: (v: string | number) => ({ quarters: v as StrikePart['quarters'] }),
          },
        ]
      : []),
    {
      type: 'number',
      ...{ label: 'Way to the bells', value: p.direction, unit: '°', step: 15, deep: true },
      to: (direction) => (design) => {
        const side = p.faces;
        const edge = tidy(edgeTowards(design, side, arborOf(design, p.arborId), direction * DEG));
        return {
          ...design,
          parts: design.parts.map((q) => (q.id === p.id ? { ...p, direction, edge } : q)),
        };
      },
    },
    { type: 'fact', label: 'Driven by', text: 'A spring of its own, not drawn', deep: true },
  ],
};

/** The hour that a count wheel strikes next. */
function nextOf(memory: Memory): number {
  const count = memory.count ?? 0;
  for (let h = 1; h <= 12; h++) if (upTo(h - 1) === count) return h;
  return 1;
}

/** The hour that it struck last, or strikes now. */
const struckBy = (p: StrikePart, memory: Memory): number | null => {
  if (p.counts === 'wheel') return (memory.time ?? -1) >= 0 ? (memory.hour ?? 1) : nextOf(memory) - 1 || 12;
  return memory.said ?? null;
};

/** Days between two times at which it is let go. */
const between = (p: StrikePart) => (quartersFor(p, 1) > 0 ? 1 / 96 : 1 / 24);

function step(p: StrikePart, memory: Memory, moment: Moment): Memory {
  const { days, dt, pace } = moment;
  const was = memory.was ?? days;
  const next: Record<string, number> = { ...memory, was: days };
  const every = between(p);
  const [before, now] = [Math.floor(was / every + 1e-6), Math.floor(days / every + 1e-6)];
  let time = memory.time ?? -1;
  if (now > before && !p.silent) {
    // What it was still striking is done, however fast the hands went on.
    if (time >= 0) finish(p, next);
    const { hour, quarter } = timeOf(days);
    time = 0;
    next.hour = p.counts === 'wheel' ? nextOf(next) : hour;
    next.quarter = quarter;
    if (p.counts === 'wheel') next.quarter = 0;
    next.whole = 0;
    if (next.quarter === 0) next.said = next.hour;
  }
  if (time < 0) return { ...next, time };
  if (p.silent) {
    finish(p, next);
    return next;
  }
  const { all, ends } = strokes(p, next.hour ?? 1, next.quarter ?? 0, next.whole === 1);
  const to = time + dt * Math.min(1, pace) * hurry(was, days, dt, every, ends);
  sound(all, time === 0 ? -1 : time, to, moment);
  next.time = to;
  if (to >= ends) finish(p, next);
  return next;
}

/**
 * How much faster than usual it strikes. When the hands are made to run, the next hour would come before it has
 * finished, so everything is squeezed into the time there is.
 */
export function hurry(was: number, days: number, dt: number, every: number, ends: number): number {
  if (!(days > was) || dt <= 0) return 1;
  const real = (every * dt) / (days - was);
  return Math.max(1, ends / (0.8 * real));
}

function finish(p: StrikePart, memory: Record<string, number>) {
  memory.time = -1;
  if (p.counts === 'wheel') memory.count = upTo(memory.hour ?? 1) % ROUND;
}

function motions(p: StrikePart, { days, memory = {} }: Now): Record<string, number> {
  const time = memory.time ?? -1;
  const { hour, quarter } = { hour: memory.hour ?? 1, quarter: memory.quarter ?? 0 };
  const { all, hours, steps } = strokes(p, hour, quarter, memory.whole === 1);
  const done = time < 0 ? 0 : progress(hours, time, BEAT);
  const bells = TONES[p.counts === 'wheel' ? 'none' : p.quarters].length;
  const every = between(p);
  // In the last minutes the lever is lifted. It falls when the time has come.
  const ahead = days / every - Math.floor(days / every);
  const raised = Math.max(0, (ahead * every * 1440 - every * 1440 + 6) / 6);
  const own: Record<string, number> = {
    ...{ hour: -TAU * days * 2, minute: -TAU * days * 24, lift: 0.16 * raised ** 2 },
  };
  for (let i = 0; i < bells; i++)
    own[`hammer ${i}`] =
      LIFT * hammerAt(time < 0 ? [] : all.filter((b) => b.bell === i), time, i === 0 ? BEAT : 0.6);
  if (p.counts === 'wheel') {
    own.count =
      -(
        (upTo((memory.hour ?? 1) - 1) * Number(time >= 0) + (time >= 0 ? done : (memory.count ?? 0))) /
        ROUND
      ) * TAU;
    own.detent = time >= 0 && done < hour - 0.05 && time > 0.1 ? 0.13 : 0;
  } else {
    // The rack only falls when there are hours to count.
    const falls = hours.length > 0 ? time - Math.max(0, (hours[0]?.at ?? 0) - FIRST) : -1;
    Object.assign(own, rackMotions(HOURS, 'hour', hours.length, done, time < 0 ? -1 : falls));
    if (p.quarters !== 'none')
      Object.assign(
        own,
        rackMotions(quarterRack(p), 'quarter', steps.length, progress(steps, time, 1), time < 0 ? -1 : time),
      );
  }
  return own;
}

function flatsOf(p: StrikePart): Flat[] {
  const { size } = p;
  const thin = p.width / LAYERS;
  const level = (n: number) => (n - (LAYERS - 1) / 2) * thin;
  const thick = thin * 0.72;
  const bore = 0.032 * size;
  const flats: Flat[] = [];
  const add = (...more: Flat[]) => flats.push(...more);
  // On the arbor of the minute hand, inside the pipe of the hour hand: one arm for each time it is let go.
  const arms = quartersFor(p, 1) > 0 ? 4 : 1;
  const nudge = 0.145;
  for (let i = 0; i < arms; i++)
    add({
      ...{ up: level(3), thick, tone: 'steel', motion: 'minute', turn: -125 * DEG + (i * TAU) / arms },
      ...lever(
        [
          [0, 0],
          [nudge * size, 0],
        ],
        [0.036 * size, 0.012 * size],
      ),
    });
  add({
    ...{ up: level(3), thick, tone: 'steel', x: 0.34 * size, y: -0.4 * size, motion: 'lift' },
    ...lever(
      [
        [-0.42 * size, 0.262 * size],
        [-0.2 * size, 0.1 * size],
        [0, 0],
        [0.12 * size, 0.12 * size],
      ],
      [0.013 * size, 0.018 * size, 0.026 * size, 0.012 * size],
    ),
  });
  add({
    up: level(3) + thick * 0.4,
    thick,
    tone: 'blued',
    x: 0.34 * size,
    y: -0.4 * size,
    ...round(0.016 * size),
  });
  if (p.counts === 'wheel') {
    const [x, y, r] = [-0.5 * size, 0.02 * size, 0.32 * size];
    add(
      { up: level(0), thick, tone: 'brass', x, y, motion: 'count', ...countWheel(r) },
      { up: level(0) + thick * 0.5, thick, tone: 'blued', x, y, ...round(0.03 * size) },
      {
        ...{ up: level(0), thick, tone: 'steel', x: -0.12 * size, y: 0.56 * size, motion: 'detent' },
        ...lever(
          [
            [0, 0],
            [-0.3 * size, -0.08 * size],
            [-0.38 * size, 0.02 * size - 0.24 * size],
          ],
          [0.026 * size, 0.018 * size, 0.008 * size],
        ),
      },
      {
        up: level(0) + thick * 0.5,
        thick,
        tone: 'blued',
        x: -0.12 * size,
        y: 0.56 * size,
        ...round(0.016 * size),
      },
    );
  } else {
    const hours = { ...HOURS, size };
    add(
      {
        ...{ up: level(0), thick, tone: 'brass', motion: 'hour' },
        loops: snail(hours, 12, (i) => (i === 0 ? 12 : i)),
        fills: [[0, 0, snailRadius(hours)]],
      },
      ...rackFlats(hours, 'hour', level(0), thick),
    );
    if (p.quarters !== 'none') {
      const quarters = { ...quarterRack(p), size };
      add(
        {
          ...{ up: level(1), thick, tone: 'brass', motion: 'minute' },
          loops: snail(quarters, 4, (i) => quartersFor(p, i)),
          fills: [[0, 0, snailRadius(quarters)]],
        },
        ...rackFlats(quarters, 'quarter', level(1), thick),
      );
    }
  }
  add({ up: level(3) + thick * 0.1, thick: thick * 1.1, tone: 'steel', ...round(bore * 1.3) });
  const peal = pealOf(
    TONES[p.counts === 'wheel' ? 'none' : p.quarters].length,
    size,
    p.edge,
    p.direction * DEG,
  );
  return [...flats, ...pealFlats(peal, level(1.5), thick * 1.3, peal.radius * 0.62, size * 0.86)];
}

/** A wheel with a notch after 1, 2, 3 and so on up to 12 of its 78 divisions. */
const countWheel = (radius: number) => ({
  loops: () => {
    const fine = 6;
    const notch = (d: number) =>
      Array.from({ length: 12 }, (_, i) => upTo(i)).some((n) => Math.abs(d - n) < 0.3);
    // The notch that it rests in at twelve stands at the detent.
    const edge = Array.from({ length: ROUND * fine }, (_, i): Vec2 => {
      const d = i / fine;
      const deep = notch(d) || notch(d - ROUND);
      const a = Math.PI / 2 + (d / ROUND) * TAU;
      const q = deep ? radius * 0.86 : radius;
      return [q * Math.cos(a), q * Math.sin(a)];
    });
    const windows = Array.from({ length: 5 }, (_, i): Vec2[] =>
      Array.from({ length: 40 }, (_v, n): Vec2 => {
        const t = n / 39;
        const [from, to] = [(i / 5) * TAU + 0.16, ((i + 1) / 5) * TAU - 0.16];
        const a = n < 20 ? from + (to - from) * (t * 2.05) : to - (to - from) * ((t - 0.513) * 2.05);
        const q = n < 20 ? radius * 0.72 : radius * 0.26;
        return [q * Math.cos(a), q * Math.sin(a)];
      }),
    );
    return [edge, ...windows];
  },
  fills: [[0, 0, radius]] as Flat['fills'],
});

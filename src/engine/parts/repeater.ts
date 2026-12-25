import { addPart } from '../compose';
import { arborOf } from '../design';
import type { Vec2 } from '../gear';
import { HAND_PERIOD } from '../regulator';
import { behindDial, hourly } from './calendar';
import { onRightArbor, periodIn, room } from './seat';
import { plain, tidy } from './size';
import { timeOf } from './strike';
import {
  type Blow,
  FIRST,
  gongFlats,
  hammerAt,
  LIFT,
  progress,
  type Rack,
  rackFlats,
  rackMotions,
  roomBehind,
  snail,
  snailRadius,
  sound,
} from './striking';
import { type Now, type OnArbor, type SpecOf, TIMED } from './types';
import { bodiesFrom, discsFrom, type Flat, lever, round, swung, trimPosts } from './works';

/** Tells the time on two gongs when it is asked: hours, quarters and the minutes after the quarter. */
export interface RepeaterPart extends OnArbor {
  kind: 'repeater';
  faces: 'up' | 'down';
  /** Turns of its arbor in a day: two for the hour hand. */
  per: number;
  width: number;
  /** Radius of the room behind the dial, mm. */
  size: number;
  /** Turns the whole of it around the middle, degrees. */
  direction: number;
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const LAYERS = 5;
const BEATS = { hour: 0.6, quarter: 0.8, minute: 0.5 };
const RACKS: Record<'hour' | 'quarter' | 'minute', Rack> = {
  hour: { steps: 12, step: 0.0115, least: 0.07, touch: Math.PI, size: 1 },
  quarter: { steps: 3, step: 0.03, least: 0.07, touch: -Math.PI / 3, size: 1 },
  minute: { steps: 14, step: 0.0095, least: 0.07, touch: Math.PI / 3, size: 1 },
};
type Name = keyof typeof RACKS;
const NAMES = Object.keys(RACKS) as Name[];
const TONE = { low: 0, high: 5 };

/** All blows for a time: the hours low, the quarters as high and low, and the minutes high. */
export function told(hour: number, quarter: number, minute: number) {
  let at = FIRST;
  const blow = (bell: 0 | 1, loud = 0.8): Blow => ({
    ...{ at, bell, note: { on: 'gong', tone: bell === 0 ? TONE.low : TONE.high, loud } },
  });
  const run = (count: number, beat: number, make: () => Blow[]) => {
    const list = Array.from({ length: count }, () => {
      const made = make();
      at += beat;
      return made;
    });
    if (count > 0) at += 0.5;
    return list;
  };
  const hours = run(hour, BEATS.hour, () => [blow(0)]);
  const quarters = run(quarter, BEATS.quarter, () => {
    const high = blow(1);
    return [high, { ...blow(0), at: high.at + 0.3 }];
  });
  const minutes = run(minute, BEATS.minute, () => [blow(1)]);
  const first = (list: Blow[][]) => list.map((b) => b[0] as Blow);
  return {
    all: [...hours, ...quarters, ...minutes].flat(),
    ...{ hour: first(hours), quarter: first(quarters), minute: first(minutes), ends: at + 0.4 },
  };
}

/** Hour, quarter and the minutes after it, as the arms read them from the snails. */
export const readTime = (days: number) => ({ ...timeOf(days), minute: Math.floor(days * 1440 + 1e-6) % 15 });

const says = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export const repeater: SpecOf<'repeater'> = {
  label: 'Minute repeater',
  tool: {
    ...{ label: 'Minute repeater', shelf: 'Dial and displays', kinds: TIMED.slice(0, 1), icon: 'repeater' },
    text: 'Tells the time on two gongs at the press of a button. Click the arbor of the hour hand',
    words: 'chime gong hammer strike sonnerie minute dark blind listen tell time snail rack',
  },
  add: (design, arborId) => {
    const { base, home, per } = hourly(design, arborId, periodIn(design, arborId));
    const clean = { ...base, parts: base.parts.filter((p) => p.kind !== 'repeater') };
    const width = tidy(0.16 * LAYERS);
    const { next, side, at } = behindDial(clean, width);
    const { size } = roomBehind(next, side, arborOf(next, home));
    const made = trimPosts(next, at - width / 2, at + width / 2);
    return addPart(made, 'Minute repeater', home, {
      ...{ kind: 'repeater', faces: side, per, at, width, size: tidy(size * 0.98), direction: 0 },
    });
  },
  single: true,
  every: HAND_PERIOD.hour,
  numbers: {
    ...{ per: [0.01, 1e4], width: [1e-4, 1e5], size: [1e-3, 1e5], direction: [-1e5, 1e5] },
  },
  choices: () => ({ faces: ['up', 'down'] }),
  size: (p) => `Gongs Ø ${plain(p.size * 1.9)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.size,
  flats: flatsOf,
  bodies: (p) => bodiesFrom(p, flatsOf(p)),
  discs: (p, at) => discsFrom(p, at, flatsOf(p)),
  motions,
  act: {
    start: () => ({ time: -1 }),
    step: (_, memory, moment) => {
      const time = memory.time ?? -1;
      if (time < 0) return memory;
      const { all, ends } = told(memory.hour ?? 0, memory.quarter ?? 0, memory.minute ?? 0);
      const to = time + moment.dt * Math.min(1, moment.pace);
      sound(all, time === 0 ? -1 : time, to, moment);
      return { ...memory, time: to >= ends ? -1 : to };
    },
    buttons: (_, memory) => [{ key: 'tell', label: 'Tell the time now', off: (memory.time ?? -1) >= 0 }],
    push: (_, memory, _key, { days }) =>
      (memory.time ?? -1) >= 0 ? memory : { ...readTime(days), time: 0, told: 1 },
    click: () => 'tell',
    reads: (_, { memory = {} }) => [
      {
        label: 'Told last',
        text: memory.told
          ? [
              says(memory.hour ?? 0, 'hour'),
              ...(memory.quarter ? [says(memory.quarter, 'quarter')] : []),
              ...(memory.minute ? [says(memory.minute, 'minute')] : []),
            ].join(', ')
          : 'Has not been asked yet',
      },
    ],
  },
  review: (p, context) => {
    onRightArbor(p, HAND_PERIOD.hour, context);
    room(p, context);
  },
  fields: (p) => [
    { type: 'fact', label: 'Low gong', text: 'One blow for each hour' },
    { type: 'fact', label: 'Both gongs', text: 'One pair for each quarter' },
    { type: 'fact', label: 'High gong', text: 'One blow for each minute after it' },
    {
      type: 'number',
      ...{ label: 'Turned by', value: p.direction, unit: '°', step: 15, deep: true },
      to: (direction) => ({ direction }),
    },
    { type: 'fact', label: 'Driven by', text: 'The slide winds a spring of its own, not drawn', deep: true },
  ],
};

function motions(_: RepeaterPart, { days, memory = {} }: Now): Record<string, number> {
  const time = memory.time ?? -1;
  const blows = told(memory.hour ?? 0, memory.quarter ?? 0, memory.minute ?? 0);
  const own: Record<string, number> = { hour: -TAU * days * 2, minute: -TAU * days * 24 };
  for (const i of [0, 1])
    own[`hammer ${i}`] = -LIFT * hammerAt(time < 0 ? [] : blows.all.filter((b) => b.bell === i), time, 0.5);
  // The arms are let go together, and gathered one after the other.
  for (const name of NAMES)
    Object.assign(
      own,
      rackMotions(
        RACKS[name],
        name,
        blows[name].length,
        time < 0 ? 0 : progress(blows[name], time, BEATS[name]),
        time,
      ),
    );
  // The slide is pushed and comes back while it tells the time.
  own.slide = time < 0 ? 0 : time < 0.3 ? time / 0.3 : Math.max(0, 1 - (time - 0.3) / (blows.ends - 0.3));
  return own;
}

function flatsOf(p: RepeaterPart): Flat[] {
  const { size } = p;
  const thin = p.width / LAYERS;
  const level = (n: number) => (n - (LAYERS - 1) / 2) * thin;
  const thick = thin * 0.72;
  const flats = NAMES.flatMap((name, n): Flat[] => {
    const rack = { ...RACKS[name], size };
    const [sectors, value] = {
      hour: [12, (i: number) => (i === 0 ? 12 : i)] as const,
      quarter: [4, (i: number) => i] as const,
      minute: [60, (i: number) => i % 15] as const,
    }[name];
    return [
      {
        ...{ up: level(n), thick, tone: 'brass', motion: name === 'hour' ? 'hour' : 'minute' },
        loops: snail(rack, sectors, value),
        fills: [[0, 0, snailRadius(rack)]],
      },
      ...rackFlats(rack, name, level(n), thick),
    ];
  });
  const edge = size * 1.075;
  const slide: Vec2 = [0, 0.16 * size];
  return swung(
    [
      ...flats,
      { up: level(4), thick, tone: 'steel', ...round(0.045 * size) },
      ...gongFlats(size, level(3), thick * 1.4, -Math.PI / 2),
      {
        ...{
          up: level(3),
          thick: thick * 2.4,
          tone: 'gold',
          x: -edge,
          y: -0.16 * size,
          motion: 'slide',
          slide,
        },
        ...lever(
          [
            [0, -0.05 * size],
            [0, 0.07 * size],
          ],
          0.032 * size,
        ),
        fills: [[0, 0, 0.04 * size]],
      },
    ],
    p.direction * DEG,
  );
}

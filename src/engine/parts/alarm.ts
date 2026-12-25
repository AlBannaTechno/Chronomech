import { addPart } from '../compose';
import { arborOf, KITS } from '../design';
import { plateReach } from '../outline';
import { HAND_PERIOD } from '../regulator';
import { behindDial, hourly } from './calendar';
import { hand } from './chronograph';
import { onRightArbor, periodIn, room } from './seat';
import { plain, tidy } from './size';
import { edgeTowards, roomBehind } from './striking';
import { type Now, type OnArbor, type SpecOf, TIMED } from './types';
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
  swung,
  trimPosts,
} from './works';

/** Goes off when the hour hand reaches the alarm hand. */
export interface AlarmPart extends OnArbor {
  kind: 'alarm';
  faces: 'up' | 'down';
  /** Turns of its arbor in a day: two for the hour hand. */
  per: number;
  width: number;
  /** Radius of the room behind the dial, mm, and from the middle to the outside of the clock. */
  size: number;
  edge: number;
  /** Length of the alarm hand, mm. */
  length: number;
  /** The time it is set to, on a dial of 12 hours. */
  hour: number;
  minute: number;
  on: boolean;
  /** Seconds that it rings. */
  rings: number;
  /** Where the hammer stands, as it is read, degrees. */
  direction: number;
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const LAYERS = 4;
/** Blows in a second, and how far the hammer swings to each side, rad. */
const RATE = 11;
const SWING = 0.13;
const TEETH = { barrel: 60, pinion: 12, escape: 18 };

/** Share of a half day at which it goes off. */
export const setTo = (p: Pick<AlarmPart, 'hour' | 'minute'>) => (((p.hour % 12) * 60 + p.minute) % 720) / 720;

/** How often the hour hand has come past the alarm hand, for days since midnight. */
export const passes = (p: Pick<AlarmPart, 'hour' | 'minute'>, days: number) =>
  Math.floor(days * 2 - setTo(p) + 1e-6);

const clock = (p: Pick<AlarmPart, 'hour' | 'minute'>) => `${p.hour}:${String(p.minute).padStart(2, '0')}`;

export const alarm: SpecOf<'alarm'> = {
  label: 'Alarm',
  tool: {
    ...{ label: 'Alarm', shelf: 'Dial and displays', kinds: TIMED, icon: 'alarm' },
    text: 'A hand that you set, and a hammer that rings when the hour hand gets there',
    words: 'wake ring bell alarm clock buzzer cricket hammer',
  },
  add: (design, arborId) => {
    const { base, home, per } = hourly(design, arborId, periodIn(design, arborId));
    const clean = { ...base, parts: base.parts.filter((p) => p.kind !== 'alarm') };
    const width = tidy((design.kind === 'watch' ? 0.16 : 1.6) * LAYERS);
    const { next, side, at } = behindDial(clean, width);
    const middle = arborOf(next, home);
    const { size } = roomBehind(next, side, middle);
    const { plate } = faceOfDial(next, side);
    const reach = plate ? plateReach(plate) : KITS[design.kind].plate.radius;
    return addPart(trimPosts(next, at - width / 2, at + width / 2), 'Alarm', home, {
      ...{ kind: 'alarm', faces: side, per, at, width, size: tidy(size * 0.98), length: tidy(reach * 0.6) },
      ...{ edge: tidy(edgeTowards(next, side, middle, Math.PI / 2)), direction: 90 },
      ...{ hour: 10, minute: 30, on: true, rings: 20 },
    });
  },
  single: true,
  every: HAND_PERIOD.hour,
  numbers: {
    ...{ per: [0.01, 1e4], width: [1e-4, 1e5], size: [1e-3, 1e5], edge: [1e-3, 1e5], length: [1e-3, 1e5] },
    ...{ hour: [1, 12], minute: [0, 59], rings: [1, 600], direction: [-1e5, 1e5] },
  },
  choices: () => ({ faces: ['up', 'down'] }),
  size: (p) => `Hand ${plain(p.length)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.size * 0.9,
  flats: flatsOf,
  bodies: (p, design) => bodiesFrom(p, flatsOf(p, design)),
  discs: (p, at, design) =>
    discsFrom(
      p,
      at,
      flatsOf(p, design).filter((f) => !f.front),
    ),
  motions,
  act: {
    start: (p, { days }) => ({ passed: passes(p, days), set: setTo(p), left: 0, spent: 0 }),
    step: (p, memory, moment) => {
      const { days, dt, pace } = moment;
      const passed = passes(p, days);
      // Moving the alarm hand itself past the hour hand does not set it off.
      const moved = memory.set !== setTo(p);
      let left = memory.left ?? 0;
      if (!moved && passed > (memory.passed ?? passed)) left = p.rings;
      if (!p.on) left = 0;
      const by = Math.min(left, dt * Math.min(1, pace));
      const spent = (memory.spent ?? 0) + by;
      const blows = Math.floor(spent * RATE);
      if (by > 0 && blows > Math.floor((memory.spent ?? 0) * RATE))
        moment.sound({ on: 'alarm', tone: blows % 2 === 0 ? 0 : 3 });
      return { passed, set: setTo(p), left: left - by, spent };
    },
    buttons: (_, memory) =>
      (memory.left ?? 0) > 0
        ? [{ key: 'stop', label: 'Stop ringing' }]
        : [{ key: 'ring', label: 'Let it ring now' }],
    push: (p, memory, key) => ({ ...memory, left: key === 'ring' ? p.rings : 0 }),
    click: (_, memory) => ((memory.left ?? 0) > 0 ? 'stop' : 'ring'),
    reads: (p, { memory = {} }) => [
      {
        label: 'Right now',
        text: (memory.left ?? 0) > 0 ? 'It rings' : p.on ? `Waits for ${clock(p)}` : 'Switched off',
      },
    ],
  },
  review: (p, context) => {
    onRightArbor(p, HAND_PERIOD.hour, context);
    room(p, context);
  },
  fields: (p) => [
    {
      type: 'choice',
      ...{ label: 'The alarm is', value: p.on ? 1 : 0, switch: true },
      options: [
        { value: 1, label: 'On' },
        { value: 0, label: 'Off' },
      ],
      to: (v) => ({ on: Number(v) === 1 }),
    },
    {
      type: 'number',
      ...{ label: 'Goes off at, hour', value: p.hour, min: 1, max: 12, whole: true, buttons: true },
      to: (hour) => ({ hour }),
    },
    {
      type: 'number',
      ...{
        label: 'Goes off at, minute',
        value: p.minute,
        min: 0,
        max: 55,
        step: 5,
        whole: true,
        buttons: true,
      },
      to: (minute) => ({ minute }),
    },
    { type: 'fact', label: 'How often', text: 'Twice a day, because the dial has 12 hours' },
    {
      type: 'number',
      ...{ label: 'Rings for', value: p.rings, unit: 's', min: 1, max: 600, step: 5, deep: true },
      to: (rings) => ({ rings }),
    },
    {
      type: 'number',
      ...{ label: 'Way to the hammer', value: p.direction, unit: '°', step: 15, deep: true },
      to: (direction) => (design) => ({
        ...design,
        parts: design.parts.map((q) =>
          q.id === p.id
            ? {
                ...p,
                direction,
                edge: tidy(edgeTowards(design, p.faces, arborOf(design, p.arborId), direction * DEG)),
              }
            : q,
        ),
      }),
    },
    { type: 'fact', label: 'Driven by', text: 'A small mainspring of its own', deep: true },
  ],
};

function motions(p: AlarmPart, { days, memory = {} }: Now): Record<string, number> {
  const spent = memory.spent ?? 0;
  const rings = (memory.left ?? 0) > 0;
  const hammer = rings ? SWING * Math.sin(spent * RATE * Math.PI) : 0;
  // Each swing to and fro lets one tooth go.
  const beats = spent * RATE;
  const wheel = -((Math.floor(beats) + Math.min(1, (beats % 1) * 3)) * TAU) / (2 * TEETH.escape);
  const at = -setTo(p) * TAU;
  // The pin on the hour wheel lifts the lever, until the notch of the alarm disc comes by.
  const near = Math.abs(((days * 2 - setTo(p) + 0.5) % 1) - 0.5);
  return {
    ...{ hand: at, disc: at, hour: -TAU * days * 2, hammer, escape: wheel },
    barrel: -wheel * (TEETH.pinion / TEETH.barrel) + Math.PI / TEETH.barrel,
    lift: rings || (near < 0.012 && p.on) ? 0 : 0.07,
  };
}

function flatsOf(p: AlarmPart, design: Parameters<NonNullable<(typeof alarm)['flats']>>[1]): Flat[] {
  const { size } = p;
  const thin = p.width / LAYERS;
  const level = (n: number) => (n - (LAYERS - 1) / 2) * thin;
  const thick = thin * 0.72;
  const side = p.faces === 'down' ? -1 : 1;
  const scale = p.width / (0.16 * LAYERS);
  const face = side * (faceOfDial(design, p.faces).z - p.at);
  const wide = design.kind !== 'watch';
  // Everything but the disc on the arbor stands as if the hammer pointed up, and is turned there afterwards.
  const bell = 0.26 * size;
  const out = wide ? p.edge + bell * 0.95 : 0.86 * size;
  const foot = 0.64 * size;
  const at: [number, number] = [0, foot];
  const wheel = { x: 0, y: 0.42 * size };
  const module = (0.1 * size) / (TEETH.pinion / 2 + 4);
  const apart = (module * (TEETH.barrel + TEETH.pinion)) / 2;
  const spring = { x: apart * Math.cos(0.12), y: wheel.y + apart * Math.sin(0.12) };
  const head = out - foot;
  const swing = Math.sin(SWING) * head;
  const weight = wide ? 0.055 * size : 0.05 * size;
  const upright: Flat[] = [
    // The mainspring of the alarm, and the wheel that its hammer lets go tooth by tooth.
    {
      up: level(1),
      thick,
      tone: 'brass',
      ...spring,
      motion: 'barrel',
      turn: 0.12 + Math.PI,
      ...cogwheel(TEETH.barrel, module, 0.03 * size),
    },
    {
      up: level(2),
      thick,
      tone: 'brass',
      ...spring,
      motion: 'barrel',
      ...round(module * TEETH.barrel * 0.36, 0.05 * size),
    },
    {
      up: level(1),
      thick,
      tone: 'steel',
      ...wheel,
      motion: 'escape',
      turn: 0.12,
      ...cogwheel(TEETH.pinion, module, 0.01 * size),
    },
    {
      up: level(2),
      thick,
      tone: 'brass',
      ...wheel,
      motion: 'escape',
      ...star(TEETH.escape, 0.13 * size, 0.1 * size, 0.012 * size, 0.2),
    },
    {
      ...{ up: level(2), thick, tone: 'steel', x: 0, y: foot, motion: 'hammer' },
      ...lever(
        [
          [-0.1 * size, -0.095 * size],
          [-0.05 * size, 0],
          [0.05 * size, 0],
          [0.1 * size, -0.095 * size],
        ],
        [0.008 * size, 0.022 * size, 0.022 * size, 0.008 * size],
      ),
    },
    {
      ...{ up: level(2), thick, tone: 'steel', x: 0, y: foot, motion: 'hammer' },
      ...lever(
        [
          [0, 0],
          [0, head],
        ],
        [0.024 * size, 0.014 * size],
      ),
      fills: [],
    },
    {
      ...{ up: level(2), thick: thick * (wide ? 4 : 2), tone: 'brass', x: 0, y: foot, motion: 'hammer' },
      ...round(weight, 0, 0, head),
    },
    { up: level(2) + thick * 0.5, thick, tone: 'blued', x: at[0], y: at[1], ...round(0.018 * size) },
    // The lever that holds the hammer until the disc lets it go.
    {
      ...{ up: level(3), thick, tone: 'steel', x: -0.34 * size, y: 0.34 * size, motion: 'lift' },
      ...lever(
        [
          [0.24 * size, -0.185 * size],
          [0.08 * size, -0.1 * size],
          [0, 0],
          [0.16 * size, 0.2 * size],
          [0.3 * size, 0.26 * size],
        ],
        [0.01 * size, 0.016 * size, 0.024 * size, 0.016 * size, 0.01 * size],
      ),
    },
    {
      up: level(3) + thick * 0.4,
      thick,
      tone: 'blued',
      x: -0.34 * size,
      y: 0.34 * size,
      ...round(0.014 * size),
    },
  ];
  if (wide) {
    const off = weight + swing + bell;
    for (const s of [-1, 1])
      upright.push(
        {
          ...{ up: level(0), thick: thick * 1.2, tone: 'cast', x: s * off, y: out },
          ...lever(
            [
              [0, 0],
              [-s * off * 0.75, 0.84 * size - out],
            ],
            0.022 * size,
          ),
          fills: [],
        },
        { up: level(2), thick: bell * 0.62, tone: 'bell', form: 'bell', x: s * off, y: out, ...round(bell) },
        {
          up: level(2) + bell * 0.32,
          thick: thick * 0.8,
          tone: 'blued',
          x: s * off,
          y: out,
          ...round(bell * 0.13),
          fills: [],
        },
      );
  } else {
    // In a watch the hammer beats on two studs of a ring that sounds with the case.
    const off = weight + swing + 0.022 * size;
    const lean = Math.atan2(off, out);
    upright.push({
      ...{ up: level(0), thick, tone: 'blued' },
      loops: () => [arc(size * 0.93, size * 0.97, Math.PI / 2 - 0.75, Math.PI / 2 + 0.75)],
      fills: [],
    });
    for (const s of [-1, 1])
      upright.push({
        ...{ up: level(1.5), thick: thin * 3, tone: 'steel', turn: -s * lean },
        ...lever(
          [
            [0, out],
            [0, size * 0.95],
          ],
          0.02 * size,
        ),
      });
  }
  const thinHand = 0.045 * scale;
  return [
    { up: level(3), thick, tone: 'brass', motion: 'disc', ...notched(0.185 * size, 0.034 * size) },
    // The pin of the hour wheel, which goes round with the hour hand.
    {
      ...{ up: level(2), thick, tone: 'steel', motion: 'hour', turn: Math.PI / 2 },
      ...lever(
        [
          [0, 0],
          [0.155 * size, 0],
        ],
        [0.036 * size, 0.012 * size],
      ),
    },
    ...swung(upright, (p.direction - 90) * DEG),
    ...hand({ x: 0, y: 0 }, 'hand', p.length, p.length * 0.011, face + 0.16 * scale, thinHand, 'red'),
  ];
}

/** A disc with one notch at the top, into which the lever falls. */
const notched = (radius: number, bore: number) => ({
  loops: () => [
    [
      ...arc(0, radius, Math.PI / 2 + 0.14, Math.PI / 2 + TAU - 0.02, 90).slice(0, 91),
      [0, radius * 0.72] as [number, number],
    ],
    arc(0, bore, 0, TAU, 32).slice(0, 32),
  ],
  fills: [[0, 0, radius]] as Flat['fills'],
});

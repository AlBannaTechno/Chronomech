import { addPart, freeHeight } from '../compose';
import { arborOf, type Design, KITS, sameSpot } from '../design';
import { floorOf, mainPlate, staffsOf } from '../frame';
import type { Vec2 } from '../gear';
import { plateDistance, plateReach } from '../outline';
import { HAND_PERIOD } from '../regulator';
import { meshed, polar } from './calendar';
import { onRightArbor } from './seat';
import { plain, tidy } from './size';
import { type Memory, type Moment, type Now, type OnArbor, type SpecOf, TIMED } from './types';
import {
  arc,
  bodiesFrom,
  cogwheel,
  discsFrom,
  type Flat,
  faceOfDial,
  heart,
  lever,
  readFrom,
  round,
} from './works';

/** A stopwatch on top of a movement. It takes its drive from the arbor that turns once a minute. */
export interface ChronographPart extends OnArbor {
  kind: 'chronograph';
  faces: 'up' | 'down';
  /** Thickness of its wheels, mm. */
  width: number;
  /** Length of its long hand in the middle, mm. */
  length: number;
  /** Where the minute counter stands: from the middle of the dial, and in which direction as it is read. */
  distance: number;
  direction: number;
  /** Minutes in one turn of the counter. */
  counts: 30 | 60;
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** Teeth of the wheel on the arbor and of the one of the long hand, and of the one that joins them. */
const TEETH = { drive: 96, join: 54 };
/** Columns of the wheel that remembers whether it runs. */
export const COLUMNS = 6;
/** How far the lever swings the joining wheel out of the teeth, rad. */
const LETS_GO = 0.05;
/** Where the two buttons are, to both sides of the counter, degrees. */
const BUTTONS = 29;

/** Middle of the dial as it is read from the arbor of the part. */
function middleOf(design: Design, p: Pick<ChronographPart, 'arborId' | 'faces'>) {
  const home = arborOf(design, p.arborId);
  const { plate } = faceOfDial(design, p.faces);
  const hands = design.parts.find((q) => q.kind === 'hand' && q.shows === 'minute');
  const centre = design.arbors.find((a) => a.id === hands?.arborId) ?? plate ?? home;
  return readFrom(home, centre, p.faces);
}

/** Everything that is where it is because of the teeth. Counted from the arbor, as it is read. */
export function chronographWorks(p: ChronographPart, design: Design) {
  let o = middleOf(design, p);
  // Right in the middle there is no room for it. The checks say so, and the drawing shows it beside.
  if (Math.hypot(o.x, o.y) < p.width * 8) o = { x: p.width * 24, y: 0 };
  const d = Math.hypot(o.x, o.y);
  const way = Math.atan2(o.y, o.x);
  const r = 0.36 * d;
  const module = (2 * r) / TEETH.drive;
  const join = (module * TEETH.join) / 2;
  const lean = Math.acos(d / 2 / (r + join));
  // The joining wheel and the wheel with columns stand in the upper half, so that Start is over Reset.
  const up = Math.cos(way) < -1e-6 ? -1 : 1;
  const toJoin = way + up * lean;
  const c = { x: (r + join) * Math.cos(toJoin), y: (r + join) * Math.sin(toJoin) };
  const m = {
    x: o.x + p.distance * Math.cos(p.direction * DEG),
    y: o.y + p.distance * Math.sin(p.direction * DEG),
  };
  // The finger of the long hand, a wheel that turns the way round, and the one of the counter.
  const small = p.counts;
  const reach = Math.max(0.42 * d, p.distance * 0.42);
  const ring = (p.distance - reach) / 3;
  const to = p.direction * DEG;
  const pass = { x: o.x + (reach + ring) * Math.cos(to), y: o.y + (reach + ring) * Math.sin(to) };
  // The hammer stays on the side that is away from the joining wheel.
  const side = Math.cos(to) * (c.y - o.y) - Math.sin(to) * (c.x - o.x) >= 0 ? 1 : -1;
  return {
    ...{ o, m, c, pass, d, way, lean, r, module, join, reach, ring, small, to, side, up, toJoin },
    fine: (2 * ring) / small,
    joinToMiddle: Math.atan2(o.y - c.y, o.x - c.x),
  };
}

/** Minutes that the counter shows. It creeps ahead in the last second, and then jumps. */
export function minutesShown(turns: number): number {
  const whole = Math.floor(turns + 1e-9);
  const push = Math.max(0, (turns - whole - 1 + 0.025) / 0.025);
  return whole + 0.45 * push * push;
}

/** How far the long hand has come since it was set to zero, rad, clockwise. */
export const runOf = (memory: Memory | undefined, turned = 0) =>
  memory ? (memory.sum ?? 0) + (memory.on ? turned - (memory.from ?? 0) : 0) : 0;

/** Minutes, seconds and fifths of a second. */
export function stopped(run: number): string {
  const fifths = Math.floor((run / TAU) * 300 + 1e-6);
  const seconds = Math.floor(fifths / 5);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${(fifths % 5) * 2}`;
}

const ease = (from: number, to: number, by: number) =>
  from < to ? Math.min(to, from + by) : Math.max(to, from - by);

/** Heights of its levels, counted towards the reader, and which way is up in the works. */
function levels(p: ChronographPart, design: Design) {
  const side = p.faces === 'down' ? -1 : 1;
  const { z } = faceOfDial(design, p.faces);
  // The works are read from the side that is away from the dial.
  const back = side * (p.at - z) > 0 ? 1 : -1;
  const size = p.width / 0.16;
  return {
    level: (n: number) => back * n * p.width * 1.15,
    face: (off: number) => side * (z - p.at) + off * size,
    size,
  };
}

function flatsOf(p: ChronographPart, design: Design): Flat[] {
  const w = chronographWorks(p, design);
  const { level, face, size } = levels(p, design);
  const { d, o, m, c, module, reach } = w;
  const t = p.width;
  const pin = 0.018 * d;
  // Everything about the levers is laid out along the line from the arbor to the middle, and turned there.
  const at = (x: number, y: number): Vec2 => {
    const [a, b] = [Math.cos(w.way), Math.sin(w.way)];
    return [x * a - w.up * y * b, x * b + w.up * y * a];
  };
  // The frame of the hammer runs from the counter to the middle of the dial.
  const q = p.distance;
  const by = (x: number, y: number): Vec2 => {
    const [a, b] = [Math.cos(w.to), Math.sin(w.to)];
    return [o.x + x * a - w.side * y * b, o.y + x * b + w.side * y * a];
  };
  const press = by(0, -1);
  const notch = Math.atan2(press[1] - o.y, press[0] - o.x) + Math.PI / 2;
  const [least, most] = [0.045 * d, 0.115 * d];
  const pivot = by(q * 1.42, -least - 0.03 * d);
  const arm = [
    by(q * 1.42, -least - 0.03 * d),
    by(q * 1.12, -least - 0.1 * d),
    by(0.12 * q, -least - 0.1 * d),
  ].map(([x, y]): Vec2 => [x - pivot[0], y - pivot[1]]);
  const foot = (x: number) =>
    [by(x, -least - 0.1 * d), by(x, -least - 0.012 * d)].map(([u, v]): Vec2 => [u - pivot[0], v - pivot[1]]);
  const column = at(1.1 * d, 0.55 * d);
  const beak = at(0.96 * d, 0.5 * d);
  /** A button at the edge, with an arm on its rod that reaches to what it pushes. */
  const pusher = (off: number, inner: number, end: (rod: Vec2) => Vec2, name: string): Flat[] => {
    const a = w.to + off * DEG;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const edge = rimOf(design, p) + 0.1 * d;
    const [k, l] = [0.035 * d, 0.085 * d];
    const slide: Vec2 = [-0.06 * d * cos, -0.06 * d * sin];
    const base = { ...o, up: level(-1), motion: name, slide } as const;
    const from: Vec2 = [edge * inner * cos, edge * inner * sin];
    const to = end([o.x + from[0], o.y + from[1]]);
    return [
      {
        ...{ ...base, turn: a, thick: k * 1.4, tone: 'steel' },
        loops: () => [box(edge * inner, edge, k * 0.7)],
        fills: [],
      },
      {
        ...{ ...base, thick: k * 1.4, tone: 'steel' },
        ...lever([from, [to[0] - o.x, to[1] - o.y]], [k * 1.1, k * 0.6]),
        fills: [],
      },
      {
        ...{ ...base, turn: a, thick: l * 1.6, tone: 'gold' },
        loops: () => [box(edge, edge + 0.13 * d, l)],
        fills: [[edge + 0.07 * d, 0, l]],
      },
    ];
  };
  /** The tail of the hammer, on which the other button pushes. */
  const tail = by(0, 0).map((v, i) => {
    const a = w.to - w.side * BUTTONS * DEG;
    return v + rimOf(design, p) * 0.72 * (i === 0 ? Math.cos(a) : Math.sin(a));
  }) as Vec2;
  const thin = 0.045 * size;
  const l = p.length;
  const s = smallHand(p);
  return [
    // The lever that carries the joining wheel lies below it, and turns about the arbor itself.
    {
      ...{ up: level(-1), thick: t, tone: 'steel', motion: 'yoke' },
      ...lever([[0, 0], [c.x, c.y], beak], [0.05 * d, 0.045 * d, 0.02 * d]),
    },
    { up: level(0), thick: t, tone: 'brass', motion: 'drive', ...cogwheel(TEETH.drive, module, 0.03 * d, 5) },
    {
      ...{ up: level(0), thick: t, tone: 'steel', x: c.x, y: c.y, motion: 'join' },
      ...{ on: { x: 0, y: 0, motion: 'yoke' }, ...cogwheel(TEETH.join, module, pin, 4) },
    },
    {
      up: level(0),
      thick: t,
      tone: 'brass',
      ...o,
      motion: 'runner',
      ...cogwheel(TEETH.drive, module, pin, 5),
    },
    // The wheel with columns: the lever rests on one of them, or falls in between.
    {
      up: level(-1),
      thick: t,
      tone: 'blued',
      x: column[0],
      y: column[1],
      motion: 'column',
      ...ratchet(0.12 * d, w.up),
    },
    {
      up: level(0.5),
      thick: t * 2,
      tone: 'steel',
      x: column[0],
      y: column[1],
      motion: 'column',
      ...columns(0.1 * d),
    },
    // A finger under the long hand moves the counter on once in each turn.
    {
      up: level(1),
      thick: t,
      tone: 'steel',
      ...o,
      motion: 'run',
      turn: w.to,
      ...finger(reach + w.fine, 0.02 * d),
    },
    {
      ...{ up: level(1), thick: t, tone: 'steel', ...w.pass, motion: 'pass' },
      ...cogwheel(w.small, w.fine, pin * 0.8, 0),
    },
    {
      up: level(1),
      thick: t,
      tone: 'brass',
      ...m,
      motion: 'count',
      ...cogwheel(w.small, w.fine, pin * 0.8, 4),
    },
    // Two hearts and the hammer that sets both to zero at once.
    { up: level(2), thick: t, tone: 'red', ...o, motion: 'run', turn: notch, ...heart(least, most, pin) },
    { up: level(2), thick: t, tone: 'red', ...m, motion: 'count', turn: notch, ...heart(least, most, pin) },
    ...[
      lever(arm, [0.05 * d, 0.035 * d, 0.035 * d]),
      lever(
        [
          [0, 0],
          [tail[0] - pivot[0], tail[1] - pivot[1]],
        ],
        [0.045 * d, 0.03 * d],
      ),
      lever(foot(0), 0.05 * d),
      lever(foot(q), 0.05 * d),
    ].map(
      (shape): Flat => ({
        ...{ up: level(2), thick: t, tone: 'steel', x: pivot[0], y: pivot[1], motion: 'hammer', ...shape },
      }),
    ),
    { up: level(2.1), thick: t * 1.2, tone: 'blued', x: pivot[0], y: pivot[1], ...round(0.03 * d) },
    { up: level(-0.5), thick: t * 2.6, tone: 'blued', x: column[0], y: column[1], ...round(0.03 * d) },
    ...pusher(w.side * BUTTONS, 0.66, () => at(1.1 * d + 0.03 * d, 0.55 * d + 0.13 * d), 'start'),
    ...pusher(-w.side * BUTTONS, 0.82, () => tail, 'reset'),
    // Shafts that go through to the dial. The one of the long hand runs in the hollow centre arbor.
    ...[o, m].map((spot, i): Flat => {
      const [a, b] = [level(2.5), face(i === 0 ? HIGH.long : HIGH.count)];
      return {
        ...{ up: (a + b) / 2, thick: Math.abs(a - b), tone: 'steel', ...spot, ...round(pin) },
        fills: [],
      };
    }),
    {
      ...{ front: true, up: face(0.03), thick: 0.03 * size, tone: 'enamel', ...m },
      loops: () => [arc(0, s * 1.2, 0, TAU, 72)],
      print: {
        ticks: [
          { count: p.counts, from: s * 1.06, to: s * 1.16 },
          { count: 6, from: s * 0.98, to: s * 1.16, wide: true },
        ],
        words: [1, 2, 3].map((n) => {
          const spot = polar(s * 0.78, 90 - n * 120);
          return { text: String((p.counts * n) / 3), ...spot, size: s * 0.3 };
        }),
      },
    },
    ...hand(m, 'counter', s, s * 0.05, face(HIGH.count), thin, 'blued'),
    ...hand(o, 'sweep', l, l * 0.0075, face(HIGH.long), thin, 'red'),
  ];
}
/** Heights of its hands over the dial of a watch, mm. The long one passes over all others. */
const HIGH = { count: 0.2, long: 1.42 };
/** Length of the hand of the counter. */
export const smallHand = (p: Pick<ChronographPart, 'distance'>) => p.distance * 0.42;

const box = (left: number, right: number, half: number): Vec2[] => [
  [left, -half],
  [right, -half],
  [right, half],
  [left, half],
];

/** A slim hand that points up at zero. */
export const hand = (
  at: { x: number; y: number },
  motion: string,
  length: number,
  half: number,
  up: number,
  thick: number,
  tone: Flat['tone'],
  turn = 0,
): Flat[] => [
  {
    ...{ front: true, form: 'needle', up, thick, tone, ...at, motion, turn },
    loops: () => [
      [
        [half * 1.6, -length * 0.22],
        [half, 0],
        [half * 0.4, length],
        [-half * 0.4, length],
        [-half, 0],
        [-half * 1.6, -length * 0.22],
      ],
    ],
  },
  {
    front: true,
    up,
    thick: thick * 2.2,
    tone,
    ...at,
    ...round(Math.max(half * 2.6, length * 0.035)),
    fills: [],
  },
];

const ratchet = (radius: number, way: number) => ({
  loops: () => {
    const count = COLUMNS * 2;
    return [
      Array.from({ length: count * 2 }, (_, i): Vec2 => {
        const a = (Math.floor(i / 2) / count) * TAU;
        const q = i % 2 === 0 ? radius * 0.86 : radius * 1.12;
        return [q * Math.cos(a), way * q * Math.sin(a)];
      }),
    ];
  },
  fills: [[0, 0, radius * 1.12]] as Flat['fills'],
});
const columns = (radius: number) => ({
  loops: () => [
    Array.from({ length: COLUMNS * 24 }, (_, i): Vec2 => {
      const a = (i / (COLUMNS * 24)) * TAU;
      const q = Math.cos(a * COLUMNS) > 0 ? radius : radius * 0.62;
      return [q * Math.cos(a), q * Math.sin(a)];
    }),
  ],
  fills: [[0, 0, radius]] as Flat['fills'],
});
const finger = (reach: number, half: number) => ({
  loops: () => [
    [
      ...arc(0, half * 3, 0.5, TAU - 0.5, 24).slice(0, 25),
      [reach * 0.8, -half],
      [reach, -half * 0.35],
      [reach, half * 0.35],
      [reach * 0.8, half],
    ] as Vec2[],
  ],
  fills: [[0, 0, half * 3]] as Flat['fills'],
});

/** From the middle to the edge of the dial, or of the plate, where the buttons are. */
function rimOf(design: Design, p: ChronographPart): number {
  const { plate } = faceOfDial(design, p.faces);
  return Math.max(plate ? plateReach(plate) : 0, p.distance * 1.7);
}

function motionsOf(p: ChronographPart, now: Now, w?: ReturnType<typeof chronographWorks>) {
  const memory = now.memory ?? {};
  const turned = now.turned ?? 0;
  const run = runOf(memory, turned);
  const hit = memory.hit ?? 0;
  // The hearts are home when the hammer is, halfway through its blow.
  const left = Math.max(0, 2 * hit - 1);
  const back = (memory.back ?? 0) * left;
  const count = (memory.tally ?? 0) * left;
  const minutes = minutesShown(run / TAU);
  const small = -((minutes * TAU) / p.counts + count);
  const long = -(run + back);
  const up = w?.up ?? 1;
  const yoke = up * LETS_GO * (1 - (memory.yoke ?? 0));
  const motions = {
    ...{
      drive: -turned,
      runner: long + (memory.off ?? 0),
      run: long,
      sweep: long,
      count: small,
      counter: small,
    },
    ...{ yoke, column: (up * (memory.column ?? 0) * TAU) / (COLUMNS * 2) },
    // The hammer strikes home and is drawn back again.
    hammer: (w?.side ?? 1) * 0.2 * (1 - Math.sin(Math.PI * hit) ** 0.5),
    ...{ start: memory.start ?? 0, reset: memory.reset ?? 0 },
  };
  if (!w) return motions;
  return {
    ...motions,
    join: meshed(-turned, TEETH.drive, TEETH.join, w.toJoin),
    pass: meshed(small, p.counts, p.counts, w.to + Math.PI),
  };
}

/** Where the wheel of the long hand has to stand for its teeth to meet, rad. */
const engaged = (turned: number, w: ReturnType<typeof chronographWorks>) =>
  meshed(meshed(-turned, TEETH.drive, TEETH.join, w.toJoin), TEETH.join, TEETH.drive, w.joinToMiddle);

const places = new WeakMap<Design, Map<string, ReturnType<typeof chronographWorks>>>();
/** The same for a design that does not change, because it is asked for in every frame. */
function kept(p: ChronographPart, design: Design) {
  const known = places.get(design) ?? new Map<string, ReturnType<typeof chronographWorks>>();
  places.set(design, known);
  const found = known.get(p.id) ?? chronographWorks(p, design);
  known.set(p.id, found);
  return found;
}

export const chronograph: SpecOf<'chronograph'> = {
  label: 'Chronograph',
  tool: {
    ...{ label: 'Chronograph', shelf: 'Dial and displays', kinds: TIMED, icon: 'chronograph' },
    text: 'A stopwatch with its own hands. Click the arbor that turns once a minute',
    words: 'stopwatch start stop reset timer flyback racing heart cam column wheel',
  },
  add: (design, arborId) => {
    const base = { ...design, parts: design.parts.filter((p) => p.kind !== 'chronograph') };
    const faces = design.kind === 'watch' ? ('down' as const) : ('up' as const);
    const { plate } = faceOfDial(base, faces);
    const size = plate ? plateReach(plate) : KITS[design.kind].plate.radius;
    const width = design.kind === 'watch' ? 0.16 : 1.6;
    const o = middleOf(base, { arborId, faces });
    const shape = { kind: 'chronograph' as const, faces, width, counts: 30 as const, at: 0 };
    const spot = roomFor(
      base,
      arborId,
      faces,
      Math.min(size * 0.54, Math.max(Math.hypot(o.x, o.y), size * 0.4)),
    );
    const part = { ...shape, ...spot, length: tidy(size * 0.9) };
    return addPart(base, 'Chronograph', arborId, { ...part, at: seat(base, arborId, part) });
  },
  settle: (p, design) => {
    const own = { ...design, parts: design.parts.filter((q) => q.id !== p.id && q.kind !== 'rotor') };
    const at = seat(own, p.arborId, p);
    return (at - p.at) * (p.faces === 'down' ? 1 : -1) > 1e-6 ? { ...p, at } : p;
  },
  outside: true,
  single: true,
  every: HAND_PERIOD.second,
  numbers: {
    ...{ width: [1e-4, 1e5], length: [1e-3, 1e5], distance: [1e-3, 1e5], direction: [-1e5, 1e5] },
  },
  choices: () => ({ faces: ['up', 'down'], counts: [30, 60] }),
  size: (p) => `Hand ${plain(p.length)}, counts ${p.counts} minutes`,
  halfHeight: (p) => p.width * 3,
  // On its own arbor sits only the wheel that takes the drive.
  reach: (p) => p.width * 18,
  flats: flatsOf,
  bodies: (p, design) => bodiesFrom(p, flatsOf(p, design)),
  discs: (p, at, design) =>
    discsFrom(
      p,
      at,
      flatsOf(p, design).filter((f) => !f.front),
    ),
  motions: (p, now) => motionsOf(p, now, now.design && kept(p, now.design)),
  act: {
    start: () => ({}),
    step: (_, memory, { dt, pace }) => {
      const by = dt * Math.min(1, pace);
      const on = memory.on ?? 0;
      const next: Record<string, number> = { ...memory };
      next.yoke = ease(memory.yoke ?? 0, on, by * 14);
      next.column = ease(memory.column ?? 0, memory.pushed ?? 0, by * 14);
      next.hit = ease(memory.hit ?? 0, 0, by * 7);
      for (const key of ['start', 'reset']) next[key] = ease(memory[key] ?? 0, 0, by * 5);
      return next;
    },
    buttons: (_, memory) => [
      { key: 'start', label: memory.on ? 'Stop timing' : 'Start timing' },
      // It cannot be set to zero while it runs, because the wheel with columns holds the hammer back.
      { key: 'reset', label: 'Back to zero', off: Boolean(memory.on) || !memory.sum },
    ],
    push: (p, memory, key, moment) => pushed(p, memory, key, moment),
    click: () => 'start',
    reads: (_, { memory, turned }) => [{ label: 'Stopped time', text: stopped(runOf(memory, turned)) }],
  },
  review: (p, context) => {
    const { design, say } = context;
    const home = arborOf(design, p.arborId);
    const { dial, plate } = faceOfDial(design, p.faces);
    const middle = dial ?? plate;
    if (middle && Math.hypot(home.x - middle.x, home.y - middle.y) < p.width * 8) {
      say(
        'error',
        `${p.name} sits in the middle, where its own long hand has to turn. It needs an arbor beside the middle that turns once a minute.`,
        p.id,
      );
      return;
    }
    onRightArbor(p, HAND_PERIOD.second, context);
    const hit = through(design, home, p)[0];
    if (hit)
      say(
        'error',
        `The shaft of the counter of ${p.name} runs through ${hit}. Point the counter another way.`,
        p.id,
      );
  },
  fields: (p) => [
    {
      type: 'choice',
      ...{ label: 'Counter goes to', value: p.counts },
      options: [
        { value: 30, label: '30 minutes' },
        { value: 60, label: '60 minutes' },
      ],
      to: (v) => ({ counts: Number(v) === 60 ? 60 : 30 }),
    },
    {
      type: 'number',
      ...{ label: 'Way to the counter', value: p.direction, unit: '°', step: 5 },
      to: (direction) => ({ direction }),
    },
    {
      type: 'number',
      ...{
        label: 'Distance to the counter',
        value: p.distance,
        unit: 'mm',
        step: p.width,
        min: p.width * 12,
      },
      ...{ deep: true, to: (distance: number) => ({ distance }) },
    },
    {
      type: 'number',
      ...{ label: 'Length of the long hand', value: p.length, unit: 'mm', step: p.width, min: p.width },
      ...{ deep: true, to: (length: number) => ({ length }) },
    },
    {
      type: 'fact',
      label: 'Shaft of the long hand',
      text: 'Runs inside the hollow centre arbor',
      deep: true,
    },
  ],
};

function pushed(p: ChronographPart, memory: Memory, key: string, moment: Moment): Memory {
  const { turned, design } = moment;
  if (key === 'start') {
    const count = (memory.pushed ?? 0) + 1;
    if (memory.on) return { ...memory, on: 0, sum: runOf(memory, turned), start: 1, pushed: count };
    // The teeth fall into the nearest gap. The hand is where it was, only its wheel gives a little.
    const pitch = TAU / TEETH.drive;
    const off = engaged(turned, kept(p, design)) + (memory.sum ?? 0);
    return {
      ...{ ...memory, on: 1, from: turned, start: 1, pushed: count, hit: 0 },
      off: off - pitch * Math.round(off / pitch),
    };
  }
  if (key !== 'reset' || memory.on) return memory;
  const run = memory.sum ?? 0;
  // A heart goes back the short way round.
  const short = (a: number) => a - TAU * Math.round(a / TAU);
  return {
    ...{ ...memory, sum: 0, hit: 1, reset: 1, back: short(run) },
    tally: short((minutesShown(run / TAU) * TAU) / p.counts),
  };
}

/** Over everything on a watch. Behind the back plate of a clock, whose front belongs to the dial. */
function seat(design: Design, arborId: string, p: Omit<ChronographPart, 'id' | 'name' | 'arborId'>): number {
  const half = p.width * 3;
  const arbor = arborOf(design, arborId);
  const { gap } = KITS[design.kind];
  const base = mainPlate(design);
  if (p.faces === 'up' && base) return tidy(base.z - gap - half);
  const w = chronographWorks({ ...p, id: '', name: '', arborId }, design);
  const far = Math.max(w.d + w.r, Math.hypot(w.m.x, w.m.y) + w.ring);
  return freeHeight(design, arbor, far, half * 2, arborId, floorOf(design));
}

/** What the shaft of the counter would run through on its way from the works to the dial. */
function through(design: Design, home: { x: number; y: number }, p: ChronographPart): string[] {
  const { m } = chronographWorks(p, design);
  const side = p.faces === 'down' ? -1 : 1;
  const spot = { x: home.x + side * m.x, y: home.y + m.y };
  return blockers(design, spot, p.width * 1.2, p.id);
}
function blockers(design: Design, spot: { x: number; y: number }, r: number, own = ''): string[] {
  const near = (q: { x: number; y: number }, far: number) => Math.hypot(q.x - spot.x, q.y - spot.y) < far + r;
  const parts = design.parts.flatMap((q) => {
    const a = design.arbors.find((b) => b.id === q.arborId);
    if (!a || a.lying || q.id === own || q.kind === 'hand') return [];
    if (q.kind === 'gear' && q.type !== 'internal')
      return near(a, (q.module * (q.teeth + 2)) / 2) ? [q.name] : [];
    return q.kind === 'spring' && near(a, q.radius) ? [q.name] : [];
  });
  const staffs = staffsOf(design).filter((s) => !s.empty && near(s, s.diameter / 2));
  const swings = design.parts.filter(
    (q) =>
      q.kind === 'escapement' &&
      staffsOf(design).some((s) => s.owner === q.id && s.id.endsWith('/balance') && near(s, q.balanceRadius)),
  );
  return [...parts, ...staffs.map((s) => s.name), ...swings.map((s) => s.name)];
}

/** Opposite the arbor that drives it, or the next place where its shaft gets through to the dial. */
function roomFor(design: Design, arborId: string, faces: 'up' | 'down', distance: number) {
  const home = arborOf(design, arborId);
  const o = middleOf(design, { arborId, faces });
  const side = faces === 'down' ? -1 : 1;
  // Seen from the dial side a zero can be a negative one, which would point the wrong way.
  const start = Math.atan2(o.y + 0, o.x + 0) / DEG;
  const { plate } = faceOfDial(design, faces);
  const free = (direction: number, far: number) => {
    const at = polar(far, direction);
    const spot = { x: home.x + side * (o.x + at.x), y: home.y + o.y + at.y };
    const inside = !plate || plateDistance(plate, spot) < -far * 0.3;
    return (
      inside &&
      !sameSpot(spot, home) &&
      blockers(design, spot, 0.2 * (KITS[design.kind].arbor / 0.36)).length === 0
    );
  };
  // Straight across looks best, so it is rounded to a whole hour of the dial first.
  const across = Math.round(start / 30) * 30;
  for (const off of [0, 30, -30, 60, -60, 90, -90, 120, -120])
    for (const far of [distance, distance * 0.92, distance * 1.06])
      if (free(across + off, far)) return { direction: (across + off + 720) % 360, distance: tidy(far) };
  return { direction: (across + 720) % 360, distance: tidy(distance) };
}

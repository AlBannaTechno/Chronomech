import { type Design, KITS, type Point } from '../design';
import { solidPlates } from '../frame';
import type { Vec2 } from '../gear';
import { plateDistance, plateReach } from '../outline';
import type { Moment, Note } from './types';
import { arc, type Flat, faceOfDial, lever, round } from './works';

/** What striking clocks and repeaters share: counting on a snail, hammers, and what they sound on. */

const TAU = Math.PI * 2;

/** One blow of a hammer: when, in seconds after the start, on which bell, and what that sounds like. */
export interface Blow {
  at: number;
  bell: number;
  note: Note;
}
/** Seconds in which a rack falls, and until the first blow. */
export const FALL = 0.35;
export const FIRST = 0.8;

// ---------------------------------------------------------------- counting

/**
 * Counts by letting a toothed arm, the rack, fall on a snail: the deeper the step, the more teeth it has to be
 * gathered up again, and each one is a blow. All lengths are shares of `size`.
 */
export interface Rack {
  /** Largest number that it counts to. */
  steps: number;
  /** Depth of one step, and radius of the deepest one. */
  step: number;
  least: number;
  /** Direction in which the arm touches the snail, rad. */
  touch: number;
  size: number;
}

const PIVOT: Vec2 = [-0.24, -0.45];
/** Length of the tail, from the pivot to the teeth, and direction to the finger that gathers them. */
const TAIL = 0.45;
const REACH = 0.5;
const GATHER = 115 * (Math.PI / 180);

/** Turn of the rack for each step, rad. */
export const rackStep = (r: Rack) => r.step / TAIL;

/** Outline of a snail with a step for each number. `value` says what is counted at a share of its turn. */
export function snail(r: Rack, sectors: number, value: (sector: number) => number): () => Vec2[][] {
  return () => {
    const fine = Math.max(2, Math.ceil(120 / sectors));
    // The steps go by a little early, so that the arm never falls on an edge.
    const early = 0.12;
    return [
      Array.from({ length: sectors }, (_, i) => {
        const radius = (r.least + (r.steps - value(i)) * r.step) * r.size;
        return Array.from({ length: fine + 1 }, (__, n): Vec2 => {
          const a = r.touch + ((i - early + n / fine) / sectors) * TAU;
          return [radius * Math.cos(a), radius * Math.sin(a)];
        });
      }).flat(),
    ];
  };
}
export const snailRadius = (r: Rack) => (r.least + r.steps * r.step) * r.size;

/** The rack with its tail and teeth, the catch that holds it, and the finger that gathers it. */
export function rackFlats(r: Rack, name: string, up: number, thick: number): Flat[] {
  const { size } = r;
  const by = r.touch - Math.PI;
  const at = ([x, y]: Vec2) => {
    const [c, s] = [Math.cos(by), Math.sin(by)];
    return { x: (x * c - y * s) * size, y: (x * s + y * c) * size };
  };
  const pitch = rackStep(r);
  const from = GATHER - pitch * 0.5;
  const to = GATHER + pitch * (r.steps + 0.5);
  const mid = (from + to) / 2;
  const rest = r.least + r.steps * r.step;
  const tip: Vec2 = [(-rest - PIVOT[0] - 0.012) * size, -PIVOT[1] * size];
  const arm: Vec2 = [REACH * 0.94 * Math.cos(mid) * size, REACH * 0.94 * Math.sin(mid) * size];
  const pivot = { ...at(PIVOT), turn: by } as const;
  const finger: Vec2 = [
    PIVOT[0] + (REACH + 0.075) * Math.cos(GATHER),
    PIVOT[1] + (REACH + 0.075) * Math.sin(GATHER),
  ];
  const hold: Vec2 = [
    PIVOT[0] + (REACH + 0.2) * Math.cos(GATHER - 0.42),
    PIVOT[1] + (REACH + 0.2) * Math.sin(GATHER - 0.42),
  ];
  const caught: Vec2 = [
    PIVOT[0] + (REACH + 0.005) * Math.cos(from - 0.03),
    PIVOT[1] + (REACH + 0.005) * Math.sin(from - 0.03),
  ];
  const teeth = () => {
    const count = r.steps + 1;
    const outer = Array.from({ length: count }, (_, i): Vec2[] => {
      const a = from + i * pitch;
      const deep = Math.min(0.03, pitch * REACH * 0.9);
      return [
        [REACH - deep, a + pitch * 0.02],
        [REACH, a + pitch * 0.16],
        [REACH, a + pitch * 0.34],
        [REACH - deep, a + pitch * 0.98],
      ];
    }).flat();
    const inner = [
      [REACH - 0.075, to],
      [REACH - 0.075, mid],
      [REACH - 0.075, from],
    ] as Vec2[];
    return [[...outer, ...inner].map(([q, a]): Vec2 => [q * Math.cos(a) * size, q * Math.sin(a) * size])];
  };
  const spots = Array.from({ length: 5 }, (_, i): [number, number, number] => {
    const a = from + ((to - from) * i) / 4;
    return [(REACH - 0.035) * Math.cos(a) * size, (REACH - 0.035) * Math.sin(a) * size, 0.04 * size];
  });
  const base = { up, thick, tone: 'steel' } as const;
  return [
    {
      ...{ ...base, ...pivot, motion: `${name} rack` },
      ...lever([tip, [0, 0]], [0.014 * size, 0.032 * size]),
    },
    {
      ...{ ...base, ...pivot, motion: `${name} rack` },
      ...lever([[0, 0], arm], [0.032 * size, 0.024 * size]),
    },
    { ...base, ...pivot, tone: 'brass', motion: `${name} rack`, loops: teeth, fills: spots },
    { ...base, ...at(PIVOT), up: up + thick * 0.4, tone: 'blued', ...round(0.02 * size) },
    {
      ...{ ...base, ...at(finger), turn: by, motion: `${name} finger` },
      ...lever(
        [
          [-0.02 * size, 0],
          [0.068 * size, 0],
        ],
        [0.024 * size, 0.009 * size],
      ),
    },
    { ...base, ...at(finger), up: up + thick * 0.4, tone: 'blued', ...round(0.013 * size) },
    {
      ...{ ...base, ...at(hold), turn: by, motion: `${name} catch` },
      ...lever(
        [
          [0, 0],
          [(caught[0] - hold[0]) * size, (caught[1] - hold[1]) * size],
        ],
        [0.022 * size, 0.01 * size],
      ),
    },
    { ...base, ...at(hold), up: up + thick * 0.4, tone: 'blued', ...round(0.013 * size) },
  ];
}

/**
 * Where a rack stands. `fallen` is the number of steps it fell, `done` how many are gathered, with the share
 * of the one that is on its way, and `time` the seconds since it was let go.
 */
export function rackMotions(r: Rack, name: string, fallen: number, done: number, time: number) {
  const falls = time < 0 ? 0 : Math.min(1, (time / FALL) ** 2);
  const whole = Math.floor(done);
  const part = done - whole;
  // The finger only touches the rack in the first part of its turn.
  const pulled = whole + Math.min(1, part * 2.2);
  const down = time < 0 ? 0 : falls * fallen - pulled;
  const lifted =
    time >= 0 && time < FALL ? 1 : part > 0 && part < 0.45 ? Math.sin((part / 0.45) * Math.PI) : 0;
  return {
    [`${name} rack`]: -Math.max(0, down) * rackStep(r),
    [`${name} finger`]: -Math.PI / 2 - done * TAU,
    [`${name} catch`]: -0.09 * lifted,
  };
}

/** How many of some blows are done at a moment, with the share of the next one that is on its way. */
export function progress(blows: Blow[], time: number, beat: number): number {
  let done = 0;
  for (const b of blows) done += Math.min(1, Math.max(0, (time - b.at + beat * 0.55) / (beat * 0.9)));
  return done;
}

// ---------------------------------------------------------------- hammers

/** Share of its lift, 0 to 1, of a hammer that is drawn back slowly and falls on its bell. */
export function hammerAt(blows: Blow[], time: number, beat: number): number {
  let most = REST;
  for (const b of blows) {
    const before = b.at - time;
    const lift = Math.min(0.5, beat * 0.6);
    if (before >= 0 && before < lift) {
      const t = 1 - before / lift;
      most = Math.max(most, t < 0.8 ? REST + (1 - REST) * (t / 0.8) : 1 - ((t - 0.8) / 0.2) ** 2);
      if (t >= 0.8) return 1 - ((t - 0.8) / 0.2) ** 2;
    } else if (before < 0 && before > -0.12) return Math.min(REST, (-before / 0.12) * REST);
  }
  return most;
}
/** A spring holds it a little off the bell, so that the bell can ring. */
const REST = 0.22;

/** Sounds the blows that fell between two moments. */
export function sound(blows: Blow[], from: number, to: number, moment: Moment) {
  for (const b of blows) if (b.at > from && b.at <= to) moment.sound(b.note);
}

/** Where bells stand: outside the edge of the dial and the plates, in a direction as it is read, rad. */
export interface Peal {
  count: number;
  /** Radius of one bell, and from the middle to the middle of the bells. */
  radius: number;
  far: number;
  towards: number;
}
export function pealOf(count: number, size: number, edge: number, towards: number): Peal {
  const radius = size * ([0, 0.25, 0.2, 0.17, 0.15, 0.135][count] ?? 0.13);
  return { count, radius, far: edge + radius * 1.12, towards };
}
export const LIFT = 0.42;

/** The bells next to each other, the lowest and largest first, each with its hammer. */
export function pealFlats(p: Peal, up: number, thick: number, deep: number, foot: number): Flat[] {
  const gap = (2.3 * p.radius) / p.far;
  return Array.from({ length: p.count }, (_, i): Flat[] => {
    const a = p.towards - (i - (p.count - 1) / 2) * gap;
    const r = p.radius * (1 - 0.07 * i);
    const [c, s] = [Math.cos(a - Math.PI / 2), Math.sin(a - Math.PI / 2)];
    const b = { x: p.far * Math.cos(a), y: p.far * Math.sin(a) };
    const at = (x: number, y: number) => ({ x: b.x + x * c - y * s, y: b.y + x * s + y * c });
    const head = 0.2 * r;
    const near = (r * 1.02 + head) * Math.SQRT1_2;
    const long = 1.5 * r * Math.SQRT1_2;
    const pivot = at(-near + long, -near - long);
    const turn = a - Math.PI / 2;
    const away = p.far - foot;
    return [
      // The bracket on the plate that holds the bell and its hammer.
      {
        ...{ up: up - thick * 2.2, thick, tone: 'cast', ...b, turn },
        ...lever(
          [
            [0, 0],
            [0, -away],
          ],
          [0.1 * r, 0.16 * r],
        ),
        fills: [],
      },
      { up, thick: deep, tone: 'bell', form: 'bell', ...b, ...round(r) },
      { up: up + deep * 0.5, thick: thick * 0.7, tone: 'blued', ...b, ...round(r * 0.13), fills: [] },
      {
        ...{ up, thick, tone: 'steel', ...pivot, turn, motion: `hammer ${i}` },
        ...lever(
          [
            [0, 0],
            [-long, long],
          ],
          [0.07 * r, 0.045 * r],
        ),
        fills: [],
      },
      {
        ...{ up, thick: thick * 1.8, tone: 'brass', ...pivot, turn, motion: `hammer ${i}` },
        ...round(head, 0, -long, long),
        fills: [[-long, long, head]],
      },
      { up: up + thick * 0.6, thick, tone: 'blued', ...pivot, ...round(0.1 * r), fills: [] },
    ];
  }).flat();
}

/** Room for a mechanism behind the dial: the largest circle around the middle inside the plate and the dial. */
export function roomBehind(design: Design, faces: 'up' | 'down', at: Point) {
  const { dial, plate } = faceOfDial(design, faces);
  const base = solidPlates(design).filter((p) => p.role === 'plate')[0];
  const outer = plate ? plateReach(plate) : 0;
  const inside = base ? -plateDistance(base, at) : outer;
  // On an empty drawing it is as large as it would be in a usual movement.
  const size = Math.min(outer || inside, inside > 0 ? inside : outer) || KITS[design.kind].plate.radius;
  return { size, dial };
}

/** From the middle to outside everything in a direction as it is read, rad. */
export function edgeTowards(design: Design, faces: 'up' | 'down', at: Point, way: number): number {
  const side = faces === 'down' ? -1 : 1;
  let far = 0;
  for (const p of design.plates) {
    if (p.shape.type === 'bridge') continue;
    const most = plateReach(p) * 1.5;
    for (let r = most; r > far; r -= most / 200)
      if (plateDistance(p, { x: at.x + side * r * Math.cos(way), y: at.y + r * Math.sin(way) }) < 0) {
        far = r;
        break;
      }
  }
  return far || KITS[design.kind].plate.radius;
}

/** Wires that are bent around the movement and held at one end, with a hammer for each on the inside. */
export function gongFlats(size: number, up: number, thick: number, towards: number): Flat[] {
  const foot = towards + 0.5;
  return [0, 1]
    .flatMap((i): Flat[] => {
      const r = size * (0.955 - 0.035 * i);
      const half = size * 0.008;
      const a = towards - 0.3 - i * 0.34;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const long = 0.2 * size;
      const head = r - half - 0.045 * size;
      // The hammer turns about a pivot beside it, so that its head goes straight out to the wire.
      const pivot = { x: head * c - long * s, y: head * s + long * c };
      return [
        {
          ...{ up, thick: thick * 0.8, tone: 'blued', turn: foot },
          loops: () => [arc(r - half, r + half, 0, TAU * (0.86 - i * 0.06), 120)],
          fills: [],
        },
        {
          ...{ up, thick, tone: 'steel', ...pivot, turn: a, motion: `hammer ${i}` },
          ...lever(
            [
              [0, 0],
              [0.004 * size, -long],
            ],
            [0.02 * size, 0.04 * size],
          ),
        },
        { up: up + thick * 0.4, thick, tone: 'blued', ...pivot, ...round(0.013 * size) },
      ];
    })
    .concat([
      {
        ...{ up, thick: thick * 1.5, tone: 'steel', turn: foot },
        loops: () => [arc(size * 0.9, size * 0.975, -0.1, 0.03, 12)],
        fills: [[size * 0.94, 0, size * 0.035]],
      },
    ]);
}

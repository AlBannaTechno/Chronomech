import { frontOf } from '../compose';
import { type Design, find, type GearPart, KITS, type Point, partsOn } from '../design';
import { type Disc, overlap, staffsOf, top } from '../frame';
import { STANDARD_PRESSURE_ANGLE, type Vec2 } from '../gear';
import { periodOf } from '../regulator';
import { tidy } from './size';
import type { Change, Field, OnArbor, ReviewContext } from './types';

const TAU = Math.PI * 2;
const DAY = 86400;
/** Share of the day in which the finger pushes before it lets go at midnight. */
const PUSH = 2 / 24;

/** Something behind the dial that is moved on once a day. */
export interface Daily extends OnArbor {
  /** Turns of its arbor in a day: two for the hour hand. */
  per: number;
  faces: 'up' | 'down';
  width: number;
}

/** The wheel on the arbor and the one that turns once a day and carries the finger. */
export const DRIVE = { wheel: 30, day: 60 };
/** Module of these two wheels, from the distance that the finger reaches to. */
export const fingerWorks = (reachTo: number) => {
  const module = reachTo / ((DRIVE.wheel + DRIVE.day) / 2 + DRIVE.day / 2 + 3.2);
  return {
    module,
    distance: (module * (DRIVE.wheel + DRIVE.day)) / 2,
    finger: module * (DRIVE.day / 2 + 3.2),
  };
};

/** Days that have been shown so far. It creeps ahead before midnight, and then jumps. */
export function dayStep(days: number): number {
  const whole = Math.floor(days);
  const push = Math.max(0, (days - whole - 1 + PUSH) / PUSH);
  return whole + 0.45 * push * push;
}

/** Angle of gear B so that its teeth meet the gaps of gear A, which is in the direction `way` from A. */
export const meshed = (angleA: number, teethA: number, teethB: number, way: number) =>
  way + Math.PI - Math.PI / teethB + ((way - angleA) * teethA) / teethB;

/** A place as it is read, in the coordinates of the drawing. */
export const seen = (p: Point, faces: 'up' | 'down'): Point => ({ x: faces === 'up' ? p.x : -p.x, y: p.y });
export const polar = (r: number, degrees: number): Point => ({
  x: r * Math.cos((degrees * Math.PI) / 180),
  y: r * Math.sin((degrees * Math.PI) / 180),
});

/** A small wheel inside of a part, to be drawn like any other. */
export const innerWheel = (teeth: number, module: number, width: number, spokes = 0): GearPart => ({
  ...{ kind: 'gear', type: 'spur', id: '', name: '', arborId: '', at: 0, profile: 'watch' },
  ...{ teeth, module, width, spokes, pressureAngle: STANDARD_PRESSURE_ANGLE },
  material: spokes > 0 ? 'brass' : 'steel',
});

/** Outline of the finger on the wheel that turns once a day, pointing along x. */
export const fingerShape = (reachTo: number, module: number): Vec2[] => [
  [reachTo * 0.72, module * 2.2],
  [reachTo, module * 0.7],
  [reachTo, -module * 0.7],
  [reachTo * 0.72, -module * 2.2],
];

/** Teeth of a wheel that is moved on by a finger, around a circle or, with a negative depth, inside a ring. */
export const fingerTeeth = (count: number, radius: number, depth: number): Vec2[] =>
  Array.from({ length: count * 4 }, (_, i): Vec2 => {
    const a = ((i / 4 + 0.5) / count) * TAU;
    const r = i % 4 === 1 || i % 4 === 2 ? radius : radius - depth;
    return [r * Math.cos(a), r * Math.sin(a)];
  });

/** Where it goes: just behind the dial, which moves out with the hands. */
export function behindDial(design: Design, width: number) {
  const { gap } = KITS[design.kind];
  const { side, start } = frontOf(design);
  const sign = side === 'down' ? -1 : 1;
  const dial = design.plates.find((p) => p.role === 'dial');
  if (!dial) return { next: design, side, at: tidy(start + (sign * width) / 2) };
  const inner = side === 'down' ? top(dial) : dial.z;
  const by = sign * (width + gap);
  const front = (at: number) => (side === 'down' ? at < inner : at > inner);
  const next: Design = {
    ...design,
    plates: design.plates.map((p) => (p === dial ? { ...p, z: tidy(p.z + by) } : p)),
    parts: design.parts.map((p) => (front(p.at) ? { ...p, at: tidy(p.at + by) } : p)),
  };
  return { next, side, at: tidy(inner + (sign * width) / 2) };
}

/** Arbors that come through at some height, apart from one. */
export const staffsAt = (design: Design, at: number, width: number, arborId: string) =>
  staffsOf(design).filter(
    (s) => s.id !== arborId && !s.empty && overlap({ low: s.from, high: s.to }, around(at, width)) > 0,
  );
const around = (at: number, width: number) => ({ low: at - width / 2, high: at + width / 2 });

/**
 * The arbor that it belongs on: that of the hour hand, when the click was on the same axis, and how often
 * that one turns in a day. An arbor that was made for the click and is not needed goes away.
 */
export function hourly(design: Design, arborId: string, period: number | null) {
  const own = design.arbors.find((a) => a.id === arborId);
  const hour = design.parts.find((p) => p.kind === 'hand' && p.shows === 'hour');
  const home = design.arbors.find((a) => a.id === hour?.arborId);
  const empty = partsOn(design, arborId).length === 0;
  if (home && own && (empty || Math.hypot(home.x - own.x, home.y - own.y) < 1e-3)) {
    const arbors = empty && home !== own ? design.arbors.filter((a) => a !== own) : design.arbors;
    return { base: { ...design, arbors }, home: home.id, per: 2 };
  }
  const turns = period ? DAY / period : 2;
  const per = [1, 2, 24].sort((a, b) => Math.abs(Math.log(a / turns)) - Math.abs(Math.log(b / turns)))[0];
  return { base: design, home: arborId, per: per ?? 2 };
}

export const perField = <P extends Daily>(p: P): Field<P> => ({
  type: 'choice',
  ...{ label: 'Its arbor turns', value: p.per, deep: true },
  options: [
    { value: 2, label: 'every 12 hours' },
    { value: 1, label: 'once a day' },
    { value: 24, label: 'every hour' },
  ],
  to: (per) => ({ per: Number(per) }) as Change<P>,
});

/** Says when it does not change once a day. */
export function daily(p: Daily, { design, train, say }: ReviewContext) {
  const period = periodOf(design, train, p.arborId);
  if (train.ratio(p.arborId) === 0) {
    if (find(design, 'spring') || find(design, 'weight')) say('warning', `Nothing drives ${p.name}.`, p.id);
    return;
  }
  if (period === null) return;
  const hours = (period * p.per) / 3600;
  if (Math.abs(hours - 24) > 0.1)
    say(
      'warning',
      `${p.name} changes every ${Number(hours.toPrecision(3))} hours. It belongs on the arbor of the hour hand.`,
      p.id,
    );
  if (train.way(p.arborId) * (p.faces === 'up' ? -1 : 1) < 0)
    say('error', `${p.name} counts backwards. One more gear in between turns it around.`, p.id);
}

/** Discs of the wheel on its arbor and of the one with the finger. */
export function worksDiscs(p: Daily, at: Point, day: Point, module: number): Disc[] {
  const base = { partId: p.id, gear: false, low: p.at - p.width / 2, high: p.at + p.width / 2 };
  const wheel = seen(day, p.faces);
  return [
    { ...base, staffId: p.arborId, x: at.x, y: at.y, radius: module * (DRIVE.wheel / 2 + 1) },
    {
      ...{ ...base, staffId: `${p.id}/day`, x: at.x + wheel.x, y: at.y + wheel.y },
      radius: module * (DRIVE.day / 2 + 3.2),
    },
  ];
}

/** Angles of the two wheels, when the finger points in the direction `aim` at midnight. */
export function worksMotion(days: number, way: number, aim: number) {
  // The wheel on the arbor goes clockwise as it is read, so the other one goes back.
  const day = aim + TAU * (days % 1);
  const teeth = day - aim;
  return { day, wheel: meshed(teeth, DRIVE.day, DRIVE.wheel, way + Math.PI) };
}

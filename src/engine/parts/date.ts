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

/** A ring with the days of the month behind the dial, moved on by a finger around midnight. */
export interface DatePart extends Daily {
  kind: 'date';
  /** Outer radius of the ring. */
  radius: number;
  /** The day it starts with. */
  day: number;
  /** Where the window is, as on a clock face. */
  window: number;
  /** Direction to the wheel with the finger, as it is read, degrees. */
  direction: number;
}

export const DAYS = 31;
/** Inner radius of the ring, to the tips of its teeth, and the middle of its numbers. */
export const dateRing = (p: Pick<DatePart, 'radius'>) => ({
  inner: p.radius * 0.76,
  numbers: p.radius * 0.9,
  tooth: p.radius * 0.05,
});
export const dateWorks = (p: Pick<DatePart, 'radius'>) =>
  fingerWorks(dateRing(p).inner + dateRing(p).tooth * 0.6);
const DEG = Math.PI / 180;

export const date: SpecOf<'date'> = {
  label: 'Date',
  tool: {
    ...{ label: 'Date', shelf: 'Dial and displays', kinds: TIMED, icon: 'date' },
    text: 'The day of the month in a window of the dial. It changes at midnight',
    words: 'calendar day month ring window quickset',
  },
  add: (design, arborId) => {
    const { base, home, per } = hourly(design, arborId, periodOf(design, new Train(design), arborId));
    const clean = { ...base, parts: base.parts.filter((p) => p.kind !== 'date') };
    const width = design.kind === 'watch' ? 0.2 : 2;
    const { next, side, at } = behindDial(clean, width);
    const plate = design.plates.find((p) => p.role === 'dial') ?? design.plates[0];
    const radius = tidy((plate ? plateReach(plate) : KITS[design.kind].plate.radius) * 0.9);
    const made = addPart(next, 'Date', home, {
      ...{ kind: 'date', at, width, radius, per, faces: side, day: 1, window: 3 },
      direction: roomFor(next, home, { radius, at, width, faces: side }),
    });
    return made;
  },
  single: true,
  numbers: {
    ...{ radius: [1e-3, 1e5], width: [1e-4, 1e5], per: [0.01, 1e4], day: [1, 31], window: [0, 12] },
    direction: [-1e5, 1e5],
  },
  choices: () => ({ faces: ['up', 'down'] }),
  size: (p) => `Ø ${plain(p.radius * 2)} × ${plain(p.width)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  discs: (p, at) => {
    const { module, distance } = dateWorks(p);
    return [
      ...worksDiscs(p, at, polar(distance, p.direction), module),
      {
        ...{ partId: p.id, staffId: `${p.id}/ring`, gear: false, x: at.x, y: at.y, radius: p.radius },
        ...{ low: p.at - p.width / 2, high: p.at + p.width / 2, inner: dateRing(p).inner },
      },
    ];
  },
  motions: (p, { days }) => {
    const step = (2 * Math.PI) / DAYS;
    const aim = p.direction * DEG;
    return { ...worksMotion(days, aim, aim), ring: (p.day - 1 + dayStep(days)) * step };
  },
  windows: (p) => {
    const { numbers } = dateRing(p);
    const [w, h] = [p.radius * 0.092, p.radius * 0.078];
    const a = (90 - p.window * 30) * DEG;
    const corner = (x: number, y: number): Vec2 => [
      (numbers + x) * Math.cos(a) - y * Math.sin(a),
      (numbers + x) * Math.sin(a) + y * Math.cos(a),
    ];
    return [[corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h)]];
  },
  review: daily,
  fields: (p, design) => [
    {
      type: 'number',
      ...{ label: 'Day', value: p.day, min: 1, max: 31, whole: true, buttons: true },
      to: (day) => ({ day }),
    },
    {
      type: 'choice',
      ...{ label: 'Window at', value: p.window },
      options: [3, 4.5, 6, 9, 12].map((value) => ({
        value,
        label: value === 4.5 ? 'half past 4' : `${value} o’clock`,
      })),
      to: (at) => ({ window: Number(at) }),
    },
    {
      type: 'number',
      ...fine(design),
      label: 'Ring radius',
      value: p.radius,
      to: (radius) => ({ radius }),
      deep: true,
    },
    {
      type: 'number',
      ...{ label: 'Direction to the finger', value: p.direction, unit: '°', step: 5, deep: true },
      to: (direction) => ({ direction }),
    },
    perField(p),
    { type: 'fact', label: 'Short months', text: 'Set the day by hand', deep: true },
  ],
};

/** The way with most room for the wheel with the finger. */
function roomFor(
  design: Design,
  arborId: string,
  p: Pick<DatePart, 'radius' | 'at' | 'width' | 'faces'>,
): number {
  const { module, distance } = dateWorks(p);
  const home = design.arbors.find((a) => a.id === arborId) ?? { x: 0, y: 0 };
  const staffs = staffsAt(design, p.at, p.width, arborId);
  let best = { direction: 0, room: Number.NEGATIVE_INFINITY };
  for (let i = 0; i < 24; i++) {
    const direction = (150 + i * 15) % 360;
    const at = seen(polar(distance, direction), p.faces);
    const room = Math.min(
      module * 8,
      ...staffs.map(
        (s) => Math.hypot(s.x - home.x - at.x, s.y - home.y - at.y) - s.diameter / 2 - module * 33.2,
      ),
    );
    if (room > best.room + 1e-6) best = { direction, room };
  }
  return best.direction;
}

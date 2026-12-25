import type { MaterialId } from '../design';
import { MATERIALS } from '../design';
import type { Seat } from './bearing';

/** Ways in which something gives way. */
export type Mode =
  /** A tooth: breaks at once, cracks after many loads, its face crumbles, it gets thin. */
  | ('snaps' | 'cracks' | 'pits' | 'wears')
  /** A worm gets too hot. */
  | 'heats'
  /** An arbor: stays bent at once, or breaks after many turns. */
  | ('gives' | 'tires')
  /** A bearing: is crushed at once, gets loose, or its balls wear out. */
  | ('crushes' | 'slackens' | 'rolls');

export interface Facts {
  /** N */
  force: number;
  /** Loads or turns in an hour. */
  each: number;
  both?: boolean | undefined;
  own?: MaterialId | undefined;
  /** What it runs with. */
  mate?: string;
  seat?: Seat;
  stress?: number;
  lost?: number;
  warm?: number;
}

export interface Weak {
  /** The part or arbor. A bearing has the id of its arbor with "@0" or "@1" behind it. */
  id: string;
  name: string;
  mode: Mode;
  /** Hours of running until then. Zero when it gives way at once. */
  hours: number;
  /** How many times the load it could take, for the years that are wanted. */
  spare: number;
  facts: Facts;
  /** The reason, in one sentence. */
  why: string;
}

/** What to select to look at it. */
export const ownerOf = (weak: Pick<Weak, 'id'>) => weak.id.split('@')[0] as string;

const round = (v: number) => {
  const n = Number(v.toPrecision(v >= 1000 ? 3 : 2));
  return new Intl.NumberFormat('en', { maximumSignificantDigits: 3 }).format(n);
};
const newtons = (v: number) =>
  v < 0.1 ? `${round(v * 1000)} mN` : v >= 1e4 ? `${round(v / 1000)} kN` : `${round(v)} N`;
const often = (each: number) =>
  each >= 120
    ? `${round(each / 60)} times a minute`
    : each >= 2
      ? `${round(each)} times an hour`
      : `${round(Math.max(1, each * 24))} times a day`;

export function whyOf(mode: Mode, f: Facts): string {
  const metal = f.own ? MATERIALS[f.own].name.replace(/ \(.*/, '').toLowerCase() : 'steel';
  switch (mode) {
    case 'snaps':
      return `A push of ${newtons(f.force)} is more than one tooth of ${metal} bears.`;
    case 'cracks':
      return `Each tooth is bent ${often(f.each)}${f.both ? ', to one side and the other,' : ''} by ${newtons(f.force)}, until it cracks at its foot.`;
    case 'pits':
      return `With ${newtons(f.force)} on a narrow line, ${often(f.each)}, small pieces break out of the faces of its teeth.`;
    case 'wears':
      return `Its teeth of ${metal} rub on ${f.mate ?? 'another gear'} and get thinner.`;
    case 'heats':
      return `It turns ${round(f.lost ?? 0)} W into heat, which brings the oil to about ${round(f.warm ?? 0)} °C.`;
    case 'gives':
      return 'The push of its gears and belts bends it for good.';
    case 'tires':
      return `It bends to and fro ${often(f.each)}, with ${round(f.stress ?? 0)} MPa in the metal.`;
    case 'crushes':
      return `${newtons(f.force)} presses on too small a face.`;
    case 'slackens':
      return `The arbor pushes with ${newtons(f.force)} and wears the hole wider.`;
    case 'rolls':
      return `Its balls carry ${newtons(f.force)}, and the arbor turns ${often(f.each)}.`;
  }
}

/** What happens, for a list: "Gear 2: its teeth wear out after about 4 years". */
const HAPPENS: Record<Mode, [once: string, later: string]> = {
  snaps: ['a tooth breaks at full load', ''],
  cracks: ['', 'a tooth breaks'],
  pits: ['its teeth are crushed at full load', 'the faces of its teeth crumble'],
  wears: ['', 'its teeth are worn thin'],
  heats: ['the oil gets too hot', 'the oil gets too hot'],
  gives: ['it bends for good at full load', ''],
  tires: ['', 'it breaks'],
  crushes: ['it is crushed at full load', ''],
  slackens: ['', 'it is worn loose'],
  rolls: ['', 'its balls are worn out'],
};

const DAYS = 365.25;
/** Past this nobody can say anything, and nobody needs to. */
const LONG = 100;

/** Hours of running as time in use: "4 years", "3 weeks", "5 hours". */
export function lasting(hours: number, perDay: number): string {
  const days = hours / Math.max(perDay, 1e-9);
  const years = days / DAYS;
  const say = (v: number, unit: string) => {
    const n = v >= 10 ? Number(v.toPrecision(2)) : Math.max(1, Math.round(v));
    return `${n} ${unit}${n === 1 ? '' : 's'}`;
  };
  if (years > LONG) return `more than ${LONG} years`;
  if (years >= 1.5) return say(years, 'year');
  if (days >= 45) return say(days / 30.44, 'month');
  if (days >= 11) return say(days / 7, 'week');
  if (days >= 1.5) return say(days, 'day');
  return hours >= 1.5 ? say(hours, 'hour') : 'less than an hour';
}

export const happens = ({ mode, hours }: Pick<Weak, 'mode' | 'hours'>, perDay: number): string => {
  const [once, later] = HAPPENS[mode];
  if ((hours === 0 || mode === 'heats') && once) return once;
  const time = lasting(hours, perDay);
  return `${later} after ${time.startsWith('more') || time.startsWith('less') ? time : `about ${time}`}`;
};

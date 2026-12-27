import {
  bodyOf,
  type Design,
  type GearPart,
  isGear,
  isLoad,
  isMachine,
  isSource,
  KITS,
  type Part,
  partsOn,
  sourceOf,
} from '../engine/design';
import { EXAMPLES } from '../engine/examples';
import { periodOf } from '../engine/regulator';
import { type Stop, spineOf } from '../engine/spine';
import type { Train } from '../engine/train';
import { duration, significant } from '../ui/format';
import { madeBy } from '../ui/tools';
import { MEANINGS, type Meaning } from '../ui/words/parts';

/** What something is and does, in plain words. */
export const meaningOf = (design: Design, id: string): Meaning | undefined => {
  const key = madeBy(design, id);
  return key === undefined ? undefined : MEANINGS[key];
};

/** Whether it is read as a watch or clock is: by the time of a turn, and not by speed. */
export const timed = (design: Design) => design.parts.some((p) => p.kind === 'escapement');

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const listed = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** One or two lines about the whole design. An example has its own. */
export function aboutOf(design: Design): string {
  const example = design.id ? undefined : EXAMPLES.find((e) => e.design.name === design.name);
  if (example) return `${example.text}.`;
  const gears = design.parts.filter(isGear).length;
  const shaft = isMachine(design) ? 'shaft' : 'arbor';
  const drives = [...new Set(design.parts.filter(isSource).map((p) => p.name))];
  const parts = [
    ...(gears > 0 ? [count(gears, 'gear')] : []),
    ...(design.arbors.length > 0 ? [count(design.arbors.length, shaft)] : []),
    ...(design.plates.length > 0 ? [count(design.plates.length, 'plate')] : []),
  ];
  return `${KITS[design.kind].label} with ${listed(parts)}. ${
    drives.length > 0 ? `Driven by: ${listed(drives)}.` : 'Nothing drives it yet.'
  }`;
}

/** What a stop on the way of the power is called: by its wheel in a watch, and by its shaft in a machine. */
export function stopName(design: Design, stop: Stop, place: 'first' | 'last' | 'between'): string {
  const on = partsOn(design, stop.arbor.id);
  const source = on.find(isSource);
  if (place === 'first' && source) return source.name;
  const end = on.find((p) => p.kind === 'escapement' || isLoad(p));
  if (place === 'last' && end) return end.name;
  if (!timed(design)) return stop.arbor.name;
  const [wheel] = on.filter(isGear).sort((a, b) => b.teeth - a.teeth);
  return wheel?.name ?? stop.arbor.name;
}

/** How many times slower the last stop turns than the first. Null where the loads decide. */
export const overall = (stops: Stop[]): number | null =>
  stops.length < 2
    ? null
    : stops
        .slice(1)
        .reduce<number | null>((all, s) => (all === null || !s.slower ? null : all * s.slower), 1);

export interface Step {
  title: string;
  text: string;
  part: string | null;
  /** Shows only outlines, so that what lies inside can be seen. */
  xray?: boolean;
  explode?: number;
}

const teeth = (g: GearPart) =>
  count(g.teeth, g.type === 'worm' ? 'start' : 'tooth').replace('tooths', 'teeth');
const times = (n: number) =>
  String(Math.abs(n - Math.round(n)) < 0.02 ? Math.round(n) : Number(n.toPrecision(3)));

/** What a pair of wheels, a belt or a stage does to the speed. */
function change(slower: number | null): string {
  if (slower === null) return 'How fast each side turns depends on what it has to move.';
  if (Math.abs(slower - 1) < 0.01) return 'The speed stays the same.';
  return slower > 1
    ? `So it turns ${times(slower)} times slower, and pushes about ${times(slower)} times harder.`
    : `So it turns ${times(1 / slower)} times faster, but pushes less.`;
}

function pace(design: Design, train: Train, body: string): string {
  const period = periodOf(design, train, body);
  if (period) return ` One turn takes ${duration(period)}.`;
  const rpm = Math.abs(train.steadyOf(body));
  return rpm > 0 ? ` It turns at about ${significant(rpm)} rpm.` : '';
}

/** A tour along the way of the power, made from the design itself. */
export function tourOf(design: Design, train: Train): Step[] {
  const stops = spineOf(design, train);
  const steps: Step[] = [];
  const seen = new Set<string>();
  const add = (part: Part, title: string, text: string) => {
    if (seen.has(part.id)) return;
    seen.add(part.id);
    steps.push({ title, text, part: part.id });
  };
  const source = sourceOf(design);
  if (source) {
    const what = meaningOf(design, source.id)?.what ?? '';
    add(source, `It starts here: ${source.name}`, `${what}${pace(design, train, bodyOf(source))}`);
  }
  for (const stop of stops.slice(1)) {
    const via = stop.link?.via;
    if (!via) continue;
    if ('contact' in via) {
      const { driver, driven } = via;
      const text = `${driver.name} has ${teeth(driver)}, and ${driven.name} has ${teeth(driven)}. ${change(stop.slower)}`;
      add(driven, `${driver.name} turns ${driven.name}`, text);
    } else {
      // A stage of planets that makes it faster does the opposite of what is said about it.
      const usual = via.part.kind !== 'planetary' || (stop.slower ?? 1) >= 1;
      const does = (usual && meaningOf(design, via.part.id)?.does) || '';
      add(via.part, via.part.name, `${does} ${stop.slower === null ? '' : change(stop.slower)}`.trim());
    }
  }
  const last = stops.at(-1);
  const end = last && partsOn(design, last.arbor.id).find((p) => p.kind === 'escapement' || isLoad(p));
  if (end) {
    const { what = '', does = '' } = meaningOf(design, end.id) ?? {};
    // What is said about a load is about choosing one.
    add(end, `It ends here: ${end.name}`, isLoad(end) ? what : `${what} ${does}`.trim());
  }
  const hand = design.parts.find((p) => p.kind === 'hand' && p.shows === 'minute');
  if (hand) add(hand, 'The hands', meaningOf(design, hand.id)?.does ?? '');
  const all = overall(stops);
  const [first] = stops;
  if (first && last && all !== null)
    steps.push({
      title: 'All together',
      text: `From ${stopName(design, first, 'first')} to ${stopName(design, last, 'last')}, it gets ${
        all >= 1 ? `${times(all)} times slower and stronger` : `${times(1 / all)} times faster and lighter`
      }. Petrol dots turn fast, and red ones turn slowly with the most force.`,
      part: null,
      explode: 0.4,
    });
  return steps;
}

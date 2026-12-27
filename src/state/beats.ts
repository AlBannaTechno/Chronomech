import { BUILT, FACES, HELD, heldBy, isOfDesign, SEATS, seatOf } from '../engine/build';
import { CASES } from '../engine/case';
import { type Change, changeBetween } from '../engine/changes';
import { type GearSettings, gearSettings } from '../engine/compose';
import {
  arborOf,
  BASE,
  CASE,
  type Design,
  GEAR_TYPES,
  type GearType,
  isGear,
  MATERIALS,
  nameOf,
  type Part,
  type Point,
} from '../engine/design';
import type { Drawn, Tool } from '../engine/hand';
import { isOpen } from '../engine/openframe';
import { PARTS, specOf } from '../engine/parts';
import type { Act, Chapter } from '../engine/steps';
import { typedBetween } from '../engine/typing';
import { madeAt, noteOf } from './steps';

/** One movement of the hand that shows how something is built. */
export type Motion =
  /** Picks up a tool, or a type of gear. */
  | { to: 'tool'; tool: Tool; type?: GearType }
  /** Clicks a place on the drawing. */
  | { to: 'spot'; at: Point }
  /** Drags from one place to another. */
  | { to: 'drag'; tool?: Drawn; from: Point; at: Point }
  /** Types into a line of the panel. That of the gear tool has all its settings from then on. */
  | { to: 'field'; id: string | null; label: string; value: string; gear?: GearSettings }
  /** Clicks something in the list of parts. */
  | { to: 'row'; id: string; at: Point | null }
  | { to: 'button'; label: string };

/** What is shown in one go: a click and what comes of it, a drag, or a few settings that belong together. */
export interface Beat {
  /** The version that it begins with, and the one that it ends with. */
  from: number;
  to: number;
  motions: Motion[];
  /** What is selected afterwards. */
  chosen: string | null;
  text: string;
  /** How it is done. */
  how: string;
  chapter?: Chapter;
}

/** Steps of one kind that follow each other within this time belong together. */
export const TOGETHER = 60_000;

const known = new WeakMap<Design, { before: Design; change: Change }>();
/** Two versions never change, so what is between them is worked out once. */
export function changeOf(before: Design, after: Design): Change {
  const found = known.get(after);
  if (found?.before === before) return found.change;
  const change = changeBetween(before, after);
  known.set(after, { before, change });
  return change;
}

type Item = { id: string; name: string };
const itemsOf = (d: Design): Item[] => [
  ...(d.base ? [{ ...d.base, id: BASE }] : []),
  ...(d.case ? [{ ...d.case, id: CASE }] : []),
  ...[...d.parts, ...d.plates, ...d.arbors, ...d.groups],
];

/** What is new between two versions, the most important one first, or else what was changed. */
function leadOf(before: Design, after: Design): { id: string | null; fresh: string[] } {
  const old = new Map(itemsOf(before).map((i) => [i.id, i]));
  const items = itemsOf(after);
  const fresh = items.filter((i) => !old.has(i.id)).map((i) => i.id);
  const changed = items.find((i) => old.has(i.id) && JSON.stringify(old.get(i.id)) !== JSON.stringify(i));
  return { id: fresh[0] ?? changed?.id ?? null, fresh };
}

/** Whether only a name was given. */
const isNaming = (design: Design, change: Change) =>
  noteOf(design).acts?.every((a) => a.do === 'type' && a.label === 'Name') ??
  change.text.startsWith('Renamed ');

/** Puts the versions of a design together to what somebody would do in one go. The first version is a given. */
export function beatsOf(all: Design[]): Beat[] {
  const drafts: { from: number; to: number; key: string; fresh: string[]; named: boolean }[] = [];
  for (let i = 1; i < all.length; i++) {
    const [before, after] = [all[i - 1] as Design, all[i] as Design];
    const { chapter, back, acts } = noteOf(after);
    const last = drafts.at(-1);
    const change = back ? { text: '', key: '' } : changeOf(before, after);
    const named = !back && isNaming(after, change);
    const { id, fresh } = leadOf(before, after);
    if (last && !chapter) {
      // A name belongs to what has just been made.
      const own = named && id !== null && last.fresh.includes(id);
      const soon = (madeAt(after) ?? 0) - (madeAt(before) ?? 0) < TOGETHER;
      if (own || (!acts && change.key !== '' && change.key === last.key && soon)) {
        last.to = i;
        last.named ||= own;
        continue;
      }
    }
    drafts.push({ from: i - 1, to: i, key: change.key, fresh, named: false });
  }
  let inHand: Tool = 'select';
  return drafts.map(({ from, to, named }): Beat => {
    const [before, first, after] = [all[from], all[from + 1], all[to]] as [Design, Design, Design];
    const { acts, chapter, back } = noteOf(first);
    const lead = leadOf(before, first);
    const own = acts ?? (back ? [] : guess(before, to > from + 1 && !named ? after : first));
    const motions = own.flatMap((act) => {
      const made = motionsOf(act, first, inHand);
      if ('tool' in act) inHand = staysInHand(act.tool) ? act.tool : 'select';
      else if (act.do !== 'press') inHand = 'select';
      return made;
    });
    const typed = own.find((a) => a.do === 'type');
    const whole = own.some((a) => a.do === 'press' && isOfDesign(a.label));
    const chosen = typed?.do === 'type' ? typed.id : whole ? null : lead.id;
    return {
      ...{ from, to, motions: motions.length > 0 || back ? motions : moved(before, after) },
      ...{ chosen: chosen !== null && itemsOf(after).some((i) => i.id === chosen) ? chosen : null },
      text: back
        ? 'Went back to an earlier step'
        : // What was changed says more than the line alone, where it was not a build with words of its own.
          (own
            .map((a) => (acts || a.do !== 'type' ? say(a, first, after, lead.fresh) : null))
            .find(Boolean) ?? changeOf(before, to > from + 1 && !named ? after : first).text),
      how: back ? '' : (own.map((a) => sayHow(a, first)).find(Boolean) ?? ''),
      ...(chapter ? { chapter } : {}),
    };
  });
}

const staysInHand = (tool: Tool) =>
  tool === 'gear' || tool === 'arbor' || (tool in PARTS && PARTS[tool as Part['kind']].tool?.stays === true);

// ---------------------------------------------------------------- what the hand does

function motionsOf(act: Act, after: Design, inHand: Tool): Motion[] {
  switch (act.do) {
    case 'draw':
      return [
        { to: 'tool', tool: act.tool },
        { to: 'drag', tool: act.tool, from: act.from, at: act.to },
      ];
    case 'click':
      return [...pickUp(act, inHand), { to: 'spot', at: act.at }];
    case 'list': {
      const arbor = after.arbors.find((a) => a.id === act.on);
      return [...pickUp(act, inHand), { to: 'row', id: act.on, at: arbor ?? null }];
    }
    case 'bridge':
      return [
        { to: 'tool', tool: 'bridge' },
        ...act.at.map((at): Motion => ({ to: 'spot', at })),
        { to: 'button', label: 'Finish the bridge' },
      ];
    case 'type':
      return [{ to: 'field', id: act.id, label: act.label, value: sayValue(after, act) }];
    case 'press':
      return [{ to: 'button', label: act.label }];
    default:
      return [];
  }
}

function pickUp({ tool, gear }: Extract<Act, { do: 'click' | 'list' }>, inHand: Tool): Motion[] {
  const taken: Motion[] =
    tool === inHand && !gear ? [] : [{ to: 'tool', tool, ...(gear && { type: gear.type }) }];
  if (!gear) return taken;
  const label = gear.type === 'worm' ? 'Starts' : 'Teeth';
  return [
    ...(tool === inHand && gear.type === 'spur' ? [] : taken),
    { to: 'field', id: null, label, value: String(gear.teeth), gear },
  ];
}

function changed(before: Design, after: Design): Item[] {
  const old = new Map(itemsOf(before).map((i) => [i.id, JSON.stringify(i)]));
  return itemsOf(after).filter((i) => old.has(i.id) && old.get(i.id) !== JSON.stringify(i));
}

/** What somebody will have done, where only the versions before and after it are known. */
function guess(before: Design, after: Design): Act[] {
  const { fresh } = leadOf(before, after);
  if (before.face !== after.face) return [{ do: 'press', label: FACES[after.face ?? 'behind'] }];
  const part = after.parts.find((p) => fresh.includes(p.id));
  if (part) {
    const { x, y } = arborOf(after, part.arborId);
    const several = after.parts.filter((p) => fresh.includes(p.id)).length > 1;
    const own = { do: 'click', at: { x, y }, selected: undefined } as const;
    if (part.kind === 'hand' || (isGear(part) && several))
      return [{ ...own, tool: several ? 'hands' : 'seconds' }];
    if (!isGear(part)) return [{ ...own, tool: part.kind }];
    const { type, teeth, module, width, material } = part;
    const usual = gearSettings(before, type);
    return [{ ...own, tool: 'gear', gear: { ...usual, teeth, module, width, material } }];
  }
  const plate = after.plates.find((p) => fresh.includes(p.id));
  if (plate) {
    const { shape, x, y } = plate;
    if (shape.type === 'bridge') return [{ do: 'bridge', at: shape.points }];
    if (shape.type === 'round')
      return [{ do: 'draw', tool: 'plate', from: { x, y }, to: { x: x + shape.radius, y } }];
    const [w, h] = [shape.width / 2, shape.height / 2];
    const tool = isOpen(plate) ? 'frame' : 'rect';
    return [{ do: 'draw', tool, from: { x: x - w, y: y + h }, to: { x: x + w, y: y - h } }];
  }
  const arbor = after.arbors.find((a) => fresh.includes(a.id));
  if (arbor) return [{ do: 'click', tool: 'arbor', at: arbor, selected: undefined }];
  // Buttons of the panel for the whole design, or a line in that of one plate.
  if (before.case?.style !== after.case?.style && !(before.case && after.case))
    return [{ do: 'press', label: CASES[after.case?.style ?? 'none'] }];
  if (seatOf(before) !== seatOf(after)) return [{ do: 'press', label: SEATS[seatOf(after)] }];
  const other = after.plates.filter((p) => {
    const was = before.plates.find((b) => b.id === p.id);
    return was && isOpen(was) !== isOpen(p);
  });
  const held = heldBy(after);
  if (other[0] && held && (other.length > 1 || (other[0].role === 'plate' && after.plates.length === 1)))
    return [{ do: 'press', label: HELD[held] }];
  const named = itemsOf(after).find((i) => {
    const was = itemsOf(before).find((b) => b.id === i.id);
    return was && was.name !== i.name;
  });
  if (named) return [{ do: 'type', id: named.id, label: 'Name', value: named.name }];
  // The line that was typed brings other things along, so each of them is asked.
  for (const { id } of changed(before, after)) {
    const typed = typedBetween(before, after, id);
    if (typed) return [typed];
  }
  return [];
}

/** Something that stands in another place afterwards has been dragged there. */
function moved(before: Design, after: Design): Motion[] {
  const now = new Map([...after.arbors, ...after.plates].map((i) => [i.id, i]));
  for (const was of [...before.arbors, ...before.plates]) {
    const is = now.get(was.id);
    if (is && Math.hypot(is.x - was.x, is.y - was.y) > 1e-6)
      return [{ to: 'drag', from: { x: was.x, y: was.y }, at: { x: is.x, y: is.y } }];
  }
  return [];
}

// ---------------------------------------------------------------- in words

/** What was typed or chosen, as it reads in the panel. */
function sayValue(design: Design, { id, label, value }: Extract<Act, { do: 'type' }>): string {
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  const part = design.parts.find((p) => p.id === id);
  const field =
    part &&
    specOf(part)
      .fields?.(part as never, design)
      .find((f) => f.label === label);
  if (field?.type === 'choice') return field.options.find((o) => o.value === value)?.label ?? String(value);
  if (label === 'Held by') {
    const on = design.arbors.find((a) => a.id === id)?.on;
    return value === 'sleeve' && on
      ? `${nameOf(design, on)}, as a sleeve`
      : value === 'post'
        ? 'a fixed post'
        : 'two plates';
  }
  if (label === 'Built as') {
    const { role } = design.plates.find((p) => p.id === id) ?? { role: 'plate' };
    return lower(BUILT[role][value === 'frame' ? 'frame' : 'plates']);
  }
  if (label === 'Hours') return value === 'roman' ? 'numerals' : 'bars';
  if (label === 'Slab') return value === 'round' ? 'round' : 'with corners';
  if (label === 'Carried by') return value === 'board' ? 'a board behind it' : 'legs';
  if (label === 'Made for') return value === 'wrist' ? 'the wrist' : 'the pocket';
  if (label === 'Stands') return value === 'lying' ? 'lying flat' : 'upright';
  if (typeof value === 'string')
    return value in MATERIALS ? MATERIALS[value as keyof typeof MATERIALS].name : value;
  if (field?.type === 'number') return field.unit ? `${value} ${field.unit}` : String(value);
  if (label === 'Direction' || label.startsWith('Direction from')) return `${value}°`;
  return label === 'Teeth' || label === 'Spokes' ? String(value) : `${value} mm`;
}

function say(act: Act, first: Design, after: Design, fresh: string[]): string | null {
  switch (act.do) {
    case 'type':
      return act.label === 'Name'
        ? `The name: ${act.value}`
        : `${nameOf(after, act.id)}: ${lower(act.label)}, ${sayValue(first, act)}`;
    case 'press':
      return isOfDesign(act.label) ? null : `The button “${act.label}”`;
    case 'delete':
      return null;
    default: {
      // By the names that they were given a moment later.
      const names = fresh
        .filter((id) => !after.arbors.some((a) => a.id === id) || fresh.length === 1)
        .map((id) => nameOf(after, id));
      const gear = after.parts.filter(isGear).find((g) => g.id === fresh[0]);
      if (names.length === 0) return null;
      if (gear && names.length === 1)
        return `${gear.name}, ${gear.teeth} ${gear.type === 'worm' ? (gear.teeth === 1 ? 'thread' : 'threads') : 'teeth'}`;
      if ('tool' in act && act.tool === 'hands') return 'Hands, dial and the wheels between them';
      return names.length > 2 ? `${names[0]} and ${names.length - 1} more` : names.join(' and ');
    }
  }
}
const lower = (label: string) =>
  /^[A-Z]($|[ ,])/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);

function sayHow(act: Act, after: Design): string {
  switch (act.do) {
    case 'draw':
      if (act.tool === 'plate') return 'Round plate: press in the middle and drag to the edge';
      return `${act.tool === 'frame' ? 'Open frame' : 'Square plate'}: drag from corner to corner`;
    case 'click':
    case 'list': {
      const where = act.do === 'list' ? 'click the arbor in the list' : 'click the drawing';
      if (act.gear?.type === 'worm') return `Worm: type its threads, then ${where}`;
      if (act.gear) return `${GEAR_TYPES[act.gear.type].name} gear: type the teeth, then ${where}`;
      const entry = act.tool in PARTS ? PARTS[act.tool as Part['kind']].tool : undefined;
      const name =
        entry?.label ?? { arbor: 'Arbor', hands: 'Hands', seconds: 'Seconds hand' }[String(act.tool)];
      return `${name ?? 'A tool from the bar'}: ${where}`;
    }
    case 'bridge':
      return 'Bridge: click what it holds, then finish it';
    case 'type':
      return `Click ${nameOf(after, act.id)}, then type on the right`;
    case 'press':
      return isOfDesign(act.label) ? 'One click on the right, with nothing selected' : 'One click';
    default:
      return '';
  }
}

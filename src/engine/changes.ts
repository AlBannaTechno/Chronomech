import { BUILT, FACES } from './build';
import { type Arbor, BASE, CASE, type Design, MATERIALS, type Part, type Plate } from './design';

/** One step in the history of a design, in words. */
export interface Change {
  text: string;
  /** The same for steps that belong together, such as pressing "+" five times. */
  key: string;
}

type Item = { id: string; name: string };
type Fields = Record<string, unknown>;

/** Fields a person sets on purpose, with a name for each. When a step changes several, the first one counts. */
const NAMED: Record<string, string> = {
  ...{ teeth: 'teeth', torque: 'torque', rpm: 'speed', module: 'module', width: 'width' },
  ...{ radius: 'radius', size: 'size', thickness: 'thickness', diameter: 'diameter', length: 'length' },
  ...{ material: 'material', spokes: 'spokes', beat: 'beat', planets: 'planets', stroke: 'stroke' },
  ...{ hour: 'hour', minute: 'minute', year: 'year', month: 'month', day: 'day', counts: 'counting' },
  ...{ quarters: 'quarters', rings: 'ringing' },
  ...{ arm: 'width of the bars', depth: 'depth', air: 'air under it', marks: 'hours', wall: 'thickness' },
  ...{ style: 'style', round: 'shape', board: 'support' },
};
/** What follows from another change more often than not. */
const FOLLOWS = ['mateTeeth', 'profile', 'helix', 'facing', 'balanceAt', 'mass'];

const several = (names: string[]) => {
  const [one, two] = names;
  if (names.length === 2) return `${one} and ${two}`;
  return names.length > 2 ? `${one} and ${names.length - 1} more` : `${one}`;
};
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const say = (v: unknown) =>
  typeof v === 'number'
    ? String(Number(v.toPrecision(4)))
    : typeof v === 'string' && v in MATERIALS
      ? MATERIALS[v as keyof typeof MATERIALS].name.toLowerCase()
      : String(v);

function compare<T extends Item>(before: T[], after: T[]) {
  const old = new Map(before.map((i) => [i.id, i]));
  const now = new Map(after.map((i) => [i.id, i]));
  return {
    added: after.filter((i) => !old.has(i.id)),
    gone: before.filter((i) => !now.has(i.id)),
    changed: after.flatMap((i) => {
      const was = old.get(i.id);
      return was && !same(was, i) ? [{ was, now: i }] : [];
    }),
  };
}

const keysOf = (was: object, now: object) =>
  [...new Set([...Object.keys(was), ...Object.keys(now)])].filter(
    (k) => !same((was as Fields)[k], (now as Fields)[k]),
  );

/** What has been done between two versions of a design. */
export function changeBetween(before: Design, after: Design): Change {
  const parts = compare<Part>(before.parts, after.parts);
  const arbors = compare<Arbor>(before.arbors, after.arbors);
  const plates = compare<Plate>(before.plates, after.plates);
  const groups = compare(before.groups, after.groups);
  const once = (text: string): Change => ({ text, key: '' });
  // The wheels between the hands are made anew when their dial goes to the other side.
  if (before.face !== after.face) return once(`Put the dial ${FACES[after.face ?? 'behind'].toLowerCase()}`);
  const bases = [
    { id: BASE, was: before.base, now: after.base },
    { id: CASE, was: before.case, now: after.case },
  ].flatMap(({ id, was, now }) =>
    was && now && !same(was, now) ? [{ was: { ...was, id }, now: { ...now, id } }] : [],
  );

  // An arbor that comes or goes with a part is not worth a word.
  const added = [...plates.added, ...parts.added];
  const gone = [...plates.gone, ...parts.gone];
  const [fresh, lost] = [
    added.length > 0 ? added : arbors.added,
    gone.length > 0 ? gone : added.length > 0 ? [] : arbors.gone,
  ];
  if (fresh.length > 0) {
    const names = several(fresh.map((i) => i.name));
    return once(
      lost.length > 0 ? `Put in ${names} instead of ${several(lost.map((i) => i.name))}` : `Added ${names}`,
    );
  }
  if (lost.length > 0) return once(`Deleted ${several(lost.map((i) => i.name))}`);
  if (groups.added[0]) return once(`Grouped ${groups.added[0].members.length} things`);
  if (groups.gone[0]) return once(`Took ${groups.gone[0].name} apart`);

  const seat = seated(before, after);
  if (seat) return once(seat);
  const built = plates.changed.filter((c) => (c.was.open ?? false) !== (c.now.open ?? false));
  if (built[0]) {
    const [{ now }] = built as [(typeof built)[number]];
    const own = after.plates.filter((p) => p.role !== 'dial');
    const what = now.open ? 'an open frame' : own.length > 1 ? 'solid plates' : 'a solid plate';
    if (now.role === 'plate' && built.length === own.length) return once(`Built it with ${what}`);
    if (built.length > 1) return once(now.open ? 'Opened the frame' : 'Made the frame solid');
    const as = BUILT[now.role][now.open ? 'frame' : 'plates'].toLowerCase();
    return once(`Made ${now.name} ${as.endsWith('arms') ? 'of' : /^[aeiou]/.test(as) ? 'an' : 'a'} ${as}`);
  }

  const renamed = [...bases, ...parts.changed, ...arbors.changed, ...plates.changed, ...groups.changed].find(
    (c) => c.was.name !== c.now.name,
  );
  if (renamed) return once(`Renamed ${renamed.was.name} to ${renamed.now.name}`);

  // A plate that grew to stay under something that was moved is not worth a word either.
  const shifted = arbors.changed.some((c) => c.was.x !== c.now.x || c.was.y !== c.now.y);
  const set = settings([...bases, ...parts.changed, ...(shifted ? [] : plates.changed), ...arbors.changed]);
  if (set) return set;

  const moves = parts.changed.find((c) => c.was.arborId !== c.now.arborId);
  if (moves) {
    const arbor = after.arbors.find((a) => a.id === moves.now.arborId);
    return once(`Moved ${moves.now.name} to ${arbor?.name ?? 'another arbor'}`);
  }

  const laid = arbors.changed.find((c) => (c.was.lying === undefined) !== (c.now.lying === undefined));
  if (laid) return once(`${laid.now.lying ? 'Laid down' : 'Stood up'} ${carried(after, laid.now)}`);

  const moved = arbors.changed.filter((c) => c.was.x !== c.now.x || c.was.y !== c.now.y);
  const slid = plates.changed
    .filter((c) => same(c.was.shape, c.now.shape))
    .filter((c) => c.was.x !== c.now.x || c.was.y !== c.now.y);
  if (moved.length + slid.length > 0) {
    const names = [...moved.map((c) => carried(after, c.now)), ...slid.map((c) => c.now.name)];
    return { text: `Moved ${several(names)}`, key: `move ${names.join()}` };
  }
  const lifted = [...parts.changed, ...plates.changed, ...arbors.changed];
  if (lifted.length > 0) {
    const names = lifted.map((c) => c.now.name);
    return { text: `Changed the height of ${several(names)}`, key: `height ${names.join()}` };
  }

  for (const [list, on, off] of [
    ['hidden', 'Hid', 'Showed'],
    ['locked', 'Locked', 'Unlocked'],
  ] as const) {
    const names = (more: string[], less: string[]) =>
      more
        .filter((id) => !less.includes(id))
        .map((id) => [...after.plates, ...after.arbors, ...after.parts].find((i) => i.id === id)?.name ?? id);
    const [more, less] = [names(after[list], before[list]), names(before[list], after[list])];
    if (more.length > 0) return once(`${on} ${several(more)}`);
    if (less.length > 0) return once(`${off} ${several(less)}`);
  }
  if (before.hoursPerDay !== after.hoursPerDay)
    return { text: `Runs ${after.hoursPerDay ?? 'the usual'} hours a day`, key: 'hours' };
  if (before.name !== after.name) return once(`Named it ${after.name}`);
  return once('Changed the design');
}

/** How a design sits on the table, when that is what has changed. */
function seated(before: Design, after: Design): string | null {
  if (after.case && !before.case) return 'Put a case around it';
  if (before.case && !after.case) return 'Took the case away';
  if (after.base && !before.base) return 'Put it on a base';
  if (before.pose !== after.pose) return after.pose === 'flat' ? 'Laid it flat' : 'Stood it up';
  return before.base && !after.base ? 'Took the base away' : null;
}

/** A new number or choice for one or more things. */
function settings(changed: { was: Item; now: Item }[]): Change | null {
  const found = changed.flatMap(({ was, now }) => {
    const [a, b] = [flat(was), flat(now)];
    return keysOf(a, b).map((field) => ({ name: now.name, id: now.id, field, from: a[field], to: b[field] }));
  });
  const order = Object.keys(NAMED);
  const rank = (field: string) =>
    FOLLOWS.includes(field) ? 1000 : order.includes(field) ? order.indexOf(field) : 100;
  const [first] = found.sort((a, b) => rank(a.field) - rank(b.field));
  if (!first) return null;
  const all = found.filter((f) => f.field === first.field);
  const key = `${first.field} ${all.map((f) => f.id).join()}`;
  if (first.field === 'pulled')
    return { text: `${first.to ? 'Pulled out' : 'Pushed in'} ${first.name}`, key };
  const word = NAMED[first.field];
  if (all.length > 1 || !word || first.from === undefined || first.to === undefined)
    return {
      text: `Changed ${word ? `the ${word} of ` : ''}${several([...new Set(all.map((f) => f.name))])}`,
      key,
    };
  const [from, to] = [say(first.from), say(first.to)];
  return {
    text:
      first.field === 'teeth'
        ? `${first.name}: ${from} to ${to} teeth`
        : `${first.name}: ${word} ${from} to ${to}`,
    key,
  };
}

/** The fields that somebody sets, without places and names, which have words of their own. */
function flat(item: Item): Fields {
  const { x, y, z, at, name, arborId, lying, from, to, inLine, on, ...own } = item as Item & Fields;
  const { shape, ...rest } = own as { shape?: Fields } & Fields;
  if (!shape) return rest;
  const { points, ...size } = shape;
  return { ...rest, ...size };
}

/** An arbor by what it carries, as a person sees it. */
function carried(design: Design, arbor: Arbor): string {
  const own = design.parts.filter((p) => p.arborId === arbor.id);
  return own[0] ? own[0].name : arbor.name;
}

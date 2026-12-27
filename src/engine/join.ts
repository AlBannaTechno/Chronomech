import {
  type GearSettings,
  gearSettings,
  gearSpot,
  isLocked,
  linkedTo,
  type Made,
  makeRoom,
  matchTeeth,
  moveBy,
  moveToArbor,
  placeGear,
  remove,
} from './compose';
import { canPair, centreDistance, unlike } from './contact';
import {
  arborOf,
  bodyOf,
  type Design,
  type GearPart,
  isGear,
  isLoad,
  isSource,
  type Kind,
  outerRadius,
  type Part,
  type Point,
  partsOn,
  type SourcePart,
} from './design';
import { mainPlate } from './frame';
import { linksOf, PARTS, specOf } from './parts';
import { reviewOf } from './review';
import { along, axisOf } from './space';
import { grounded, holdAll, supportOf } from './support';
import { Train } from './train';

/** What stands between a drawing and something that turns, in plain words, with a way to put it right. */
export interface Advice {
  /** Something stands still, or the train locks. Without it, this is only a next step to take. */
  stuck: boolean;
  title: string;
  text: string;
  /** What it is about. */
  parts: string[];
  fix?: {
    label: string;
    /** The changed design, or null when there is no room for it. */
    make: () => Made | null;
  };
}

/** What people use to drive each kind of design. */
const DRIVES: Record<Kind, 'motor' | 'weight' | 'spring' | 'waterwheel'> = {
  ...{ watch: 'spring', clock: 'weight', machine: 'motor', large: 'waterwheel' },
};
/** A mainspring or weight turns slowly, so a large gear belongs on it. A motor wants a small one. */
const isSlow = (kind: Part['kind']) => ['spring', 'weight', 'waterwheel', 'crank', 'sails'].includes(kind);

const names = (parts: { name: string }[]) => {
  const list = parts.map((p) => p.name);
  const last = list.pop();
  if (parts.length > 3) return `${parts.length} parts`;
  return list.length === 0 ? `${last}` : `${list.join(', ')} and ${last}`;
};
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Gears and loads that no source turns, also not once a clutch takes hold. */
export function stillParts(design: Design, train: Train): Part[] {
  const sources = design.parts.filter(isSource);
  return design.parts.filter(
    (p) =>
      (isGear(p) || isLoad(p)) &&
      train.nodeOf(p).ratio === 0 &&
      !sources.some((s) => train.couldReach(s.arborId, bodyOf(p))),
  );
}

/** The first thing to say about a design that does not run yet, or null when everything turns. */
export function adviceFor(design: Design, train: Train): Advice | null {
  const falls = hanging(design);
  if (falls) return falls;
  const gears = design.parts.filter(isGear);
  const [source] = design.parts.filter(isSource);
  const [lock] = train.conflicts;
  if (lock) {
    const via = lock.via;
    const parts = 'contact' in via ? [via.driver, via.driven] : [via.part];
    return {
      ...{ stuck: true, title: 'It cannot turn: the gears lock each other' },
      text: `${names(parts)} would have to turn at two speeds at once. Move one away, or delete it.`,
      parts: parts.map((p) => p.id),
    };
  }
  // A part can know better than anything general why it stands still.
  const own = design.parts.flatMap((part) => specOf(part).advice?.(part, design, train) ?? []);
  if (!source) {
    if (gears.length === 0) return own[0] ?? null;
    const kind = DRIVES[design.kind];
    const what = PARTS[kind].label.toLowerCase();
    const seat = driveSeat(design, gears, isSlow(kind));
    return {
      ...{ stuck: false, title: `Nothing drives ${gears.length === 1 ? names(gears) : 'the gears'} yet` },
      text: `A ${what} on the arbor of a gear turns that gear, and every gear that meshes with it. Until then, Run turns only the first gear, by hand.`,
      parts: gears.map((g) => g.id),
      fix: {
        label: `Put a ${what} on ${seat.name}`,
        make: () => PARTS[kind].add?.(design, seat.arborId) ?? null,
      },
    };
  }

  const why = own.find((a) => a.stuck);
  if (why) return why;
  const still = stillParts(design, train);
  if (still.length > 0) return joining(design, train, source, still);
  if (own[0]) return own[0];

  const [gear] = gears;
  const alone = linkedTo(design, source.arborId).size === 1;
  if (!alone || design.parts.some((p) => ['planetary', 'hand', 'railwheel'].includes(p.kind))) return null;
  const word = source.name.toLowerCase();
  if (!gear)
    return {
      ...{ stuck: false, title: `The ${word} is ready. Now put a gear on it` },
      text: `A gear on the same arbor turns together with the ${word}.`,
      parts: [source.id],
      fix: { label: `Put a gear on the ${word}`, make: () => firstGear(design, source) },
    };
  if (gears.length > 1 || design.parts.some(isLoad)) return null;
  return {
    ...{ stuck: false, title: `The ${word} turns ${gear.name}. Now add a second gear` },
    text: 'Where the teeth of two gears touch, the first one turns the other.',
    parts: [gear.id],
    fix: { label: `Add a gear beside ${gear.name}`, make: () => secondGear(design, gear) },
  };
}

/** What nothing holds comes first, because it would fall down before it could turn. */
function hanging(design: Design): Advice | null {
  const air = supportOf(design);
  const arbors = [...air.arbors].filter((id) => partsOn(design, id).length > 0);
  if (arbors.length + air.plates.length === 0) return null;
  const base = mainPlate(design);
  const carried = design.parts.filter((p) => arbors.includes(p.arborId));
  const things = arbors.length > 0 ? carried : air.plates;
  const one = things.length === 1;
  return {
    stuck: true,
    title: `${names(things)} ${one ? 'hangs' : 'hang'} in the air`,
    text:
      arbors.length > 0
        ? 'Nothing holds it up, so it cannot turn. Every arbor has to stand in a plate or a bridge.'.replace(
            'it up, so it',
            one ? 'it up, so it' : 'them up, so they',
          )
        : 'A plate or bridge needs the main plate under it, for its pillars to stand on.',
    parts: things.map((p) => p.id),
    fix: {
      label: base
        ? `Make ${base.name} reach under ${one ? 'it' : 'them'}`
        : `Put a plate under ${one ? 'it' : 'them'}`,
      make: () => {
        const held = holdAll(design);
        return held && { design: held, id: things[0]?.id ?? '' };
      },
    },
  };
}

function joining(design: Design, train: Train, source: SourcePart, still: Part[]): Advice {
  const word = source.name.toLowerCase();
  const lone = still.length === 1 ? (still[0] as Part) : null;
  const bare = !design.parts.some((p) => isGear(p) && !still.includes(p));
  const why = still.every(isLoad)
    ? 'A load has work to do once it is on an arbor that turns.'
    : bare
      ? `No gear is on the arbor of the ${word}, so it turns alone.`
      : 'A gear turns when its teeth touch a gear that turns, or when both are on one arbor.';
  const mate = lone && isGear(lone) ? nearest(design, train, lone)?.name : undefined;
  return {
    stuck: true,
    title: `${names(still)} ${still.length === 1 ? 'stands' : 'stand'} still`,
    text: why,
    parts: still.map((p) => p.id),
    fix: {
      label: mate ? `Join it to ${mate}` : `Join ${still.length === 1 ? 'it' : 'them'} to the ${word}`,
      make: () => joinAll(design),
    },
  };
}

/** The gear that a drive goes on: in the longest train the smallest one, or the largest one for a slow drive. */
function driveSeat(design: Design, gears: GearPart[], slow: boolean): GearPart {
  const size = new Map(gears.map((g) => [g.id, linkedTo(design, g.arborId).size]));
  const score = (g: GearPart) => (size.get(g.id) ?? 0) * 1e4 + (slow ? g.teeth : -g.teeth);
  return gears.reduce((best, g) => (score(g) > score(best) ? g : best));
}

function firstGear(design: Design, source: SourcePart): Made {
  const settings = gearSettings(design);
  if (!isSlow(source.kind)) settings.teeth = 20;
  const at = arborOf(design, source.arborId);
  return placeGear(design, gearSpot(design, settings, at, { reach: 0, grid: 0 }, source.arborId));
}

const PARTNER = {
  spur: 'spur',
  helical: 'helical',
  internal: 'spur',
  bevel: 'bevel',
  worm: 'helical',
} as const;

function secondGear(design: Design, gear: GearPart): Made | null {
  const type = PARTNER[gear.type];
  const settings = gearSettings(design, type);
  if (type !== 'bevel') settings.teeth = gear.teeth > 30 || gear.type === 'internal' ? 20 : 60;
  for (const spot of spotsBeside(design, gear, settings)) {
    const made = placeGear(design, spot);
    const held = grounded(design, made.design);
    if (faults(held) <= faults(design)) return { ...made, design: held };
  }
  return null;
}

/** Everything that would mark a drawing red. */
const faults = (design: Design) =>
  reviewOf(design, new Train(design)).filter((i) => i.level === 'error').length;

/** Directions around a gear, starting with the one towards a point. */
const turns = Array.from({ length: 24 }, (_, i) => Math.ceil(i / 2) * 15 * (i % 2 ? 1 : -1));

/** Free places beside a gear where another one would mesh with it, the one nearest to a point first. */
function* spotsBeside(design: Design, mate: GearPart, settings: GearSettings, towards?: Point) {
  const home = arborOf(design, mate.arborId);
  const grip = { reach: mate.module * 2, grid: 0 };
  const rim = outerRadius(mate);
  const points: Point[] = [];
  if (home.lying) {
    const axis = axisOf(home);
    const [x, y] = along(axis, mate.at);
    const [dx, dy] = axis.d;
    for (const side of [1, -1]) points.push({ x: x - side * dy * rim, y: y + side * dx * rim });
    for (const step of [1, -1]) points.push({ x: x + step * dx * rim, y: y + step * dy * rim });
  } else {
    const start = towards ? Math.atan2(towards.y - home.y, towards.x - home.x) : 0;
    // A bevel gear is laid across the middle of its mate, and every other one beside the rim.
    for (const turn of turns) {
      const angle = start + (turn * Math.PI) / 180;
      points.push({ x: home.x + rim * Math.cos(angle), y: home.y + rim * Math.sin(angle) });
    }
  }
  for (const at of points) {
    const spot = gearSpot(design, settings, at, grip);
    if (!spot.arborId && !spot.clash && spot.mates.includes(mate.id)) yield spot;
  }
}

/** The turning gear that a still one could mesh with after the shortest way. */
function nearest(design: Design, train: Train, gear: GearPart): GearPart | undefined {
  return partners(design, train, gear)[0];
}
function partners(design: Design, train: Train, gear: GearPart): GearPart[] {
  const own = linkedTo(design, gear.arborId);
  const at = arborOf(design, gear.arborId);
  const gap = (m: GearPart) => Math.abs(apart(arborOf(design, m.arborId), at) - centreDistance(m, gear));
  return design.parts
    .filter(isGear)
    .filter((m) => train.nodeOf(m).ratio !== 0 && !own.has(m.arborId))
    .filter((m) => canPair(gear, m))
    .sort((a, b) => gap(a) - gap(b));
}
/** Joins every part that stands still to what turns, one after the other. Null when none of them could be. */
export function joinAll(design: Design): Made | null {
  let next = design;
  let id: string | null = null;
  for (let rounds = design.parts.length; rounds > 0; rounds--) {
    const train = new Train(next);
    const still = stillParts(next, train);
    const made = first(still, (p) => joinOne(next, train, p));
    if (!made) break;
    next = made.design;
    id ??= made.id;
  }
  return id === null ? null : { design: next, id };
}

function first<T, R>(list: T[], make: (one: T) => R | null): R | null {
  for (const one of list) {
    const made = make(one);
    if (made) return made;
  }
  return null;
}

function joinOne(design: Design, train: Train, part: Part): Made | null {
  if (isLocked(design, part.arborId)) return null;
  const least = faults(design);
  const good = (moved: Design | null): Made | null => {
    if (!moved) return null;
    const made = grounded(design, moved);
    const now = new Train(made);
    const own = made.parts.find((p) => p.id === part.id);
    if (!own || now.nodeOf(own).ratio === 0) return null;
    return faults(made) <= least ? { design: made, id: part.id } : null;
  };
  const group = linkedTo(design, part.arborId);
  if (isGear(part)) {
    const mates = partners(design, train, part).slice(0, 6);
    const settled = first(mates, (mate) =>
      group.size === 1 ? layBeside(design, part, mate, good) : bringBeside(design, part, mate, group, good),
    );
    if (settled) return settled;
  }
  // Without a gear to mesh with, it goes on an arbor that turns: the last one of the train.
  const ends = design.arbors
    .filter((a) => train.ratio(a.id) !== 0 && !group.has(a.id))
    .map((a) => ({ a, far: train.path(a.id).length, own: partsOn(design, a.id).filter(isLoad).length }))
    .sort((a, b) => a.own - b.own || b.far - a.far);
  if (group.size === 1 && linksOf(part).length === 0) {
    const old = part.arborId;
    return first(ends, ({ a }) => {
      let next = moveToArbor(design, part.id, a.id);
      if (partsOn(next, old).length === 0) next = remove(next, [old]);
      else if (partsOn(next, old).length > 0 && isGear(part)) return null;
      return good(makeRoom(next, [part.id], design));
    });
  }
  // A whole train that stands apart: the drive goes to it, when nothing else hangs on the drive.
  const source = design.parts.find(
    (p): p is SourcePart => isSource(p) && partsOn(design, p.arborId).length === 1,
  );
  if (!source || linkedTo(design, source.arborId).size > 1 || isLocked(design, source.arborId)) return null;
  const seat = driveSeat(
    design,
    design.parts.filter(isGear).filter((g) => group.has(g.arborId)),
    isSlow(source.kind),
  );
  const made = PARTS[source.kind].add?.(remove(design, [source.arborId]), seat.arborId);
  if (!made) return null;
  const parts = made.design.parts.map((p) =>
    p.id === made.id ? ({ ...source, arborId: p.arborId, at: p.at } as Part) : p,
  );
  return good({ ...made.design, parts });
}

type Check = (design: Design | null) => Made | null;

/** Moves an arbor with one gear to where that gear meshes with its new mate, whichever way that lies. */
function layBeside(design: Design, gear: GearPart, mate: GearPart, good: Check): Made | null {
  const home = arborOf(design, gear.arborId);
  const rest: Design = {
    ...design,
    arbors: design.arbors.filter((a) => a.id !== home.id),
    parts: design.parts.filter((p) => p.arborId !== home.id),
  };
  const { type, teeth, module, width, material } = gear;
  const settings: GearSettings = { type, teeth, module, width, material, match: true };
  const { arborId: _arbor, ...cut } = gear;
  for (const spot of spotsBeside(rest, mate, settings, home)) {
    const { lying: _lying, ...upright } = home;
    const { module: size, at, helix, profile, mateTeeth, facing } = spot.gear;
    const own = { size, at, helix, profile, mateTeeth, facing };
    const fresh: GearPart = { ...cut, arborId: home.id, module: size, at, profile };
    for (const key of ['helix', 'mateTeeth', 'facing'] as const)
      if (own[key] !== undefined) Object.assign(fresh, { [key]: own[key] });
    const next: Design = {
      ...design,
      arbors: design.arbors.map((a) =>
        a.id === home.id
          ? { ...upright, x: spot.x, y: spot.y, ...(spot.lying ? { lying: spot.lying } : {}) }
          : a,
      ),
      parts: design.parts.map((p) => {
        if (p.id === gear.id) return fresh;
        if (p.arborId === home.id) return { ...p, at: p.at + at - gear.at };
        return spot.cuts[p.id] ? ({ ...p, ...spot.cuts[p.id] } as Part) : p;
      }),
    };
    const made = good(makeRoom(next, [gear.id], design));
    if (made) return made;
  }
  return null;
}

/** Moves a whole train that stands still until one of its gears meshes with a gear that turns. */
function bringBeside(
  design: Design,
  gear: GearPart,
  mate: GearPart,
  group: Set<string>,
  good: Check,
): Made | null {
  if ([...group].some((id) => isLocked(design, id))) return null;
  const cut = unlike(gear, mate) ? matchTeeth(design, mate, gear) : design;
  if (!cut || arborOf(cut, gear.arborId).lying || arborOf(cut, mate.arborId).lying) return null;
  const [own, other] = [gear.id, mate.id].map((id) => cut.parts.find((p) => p.id === id) as GearPart) as [
    GearPart,
    GearPart,
  ];
  const lift = other.at - own.at;
  const level: Design = {
    ...cut,
    parts: cut.parts.map((p) =>
      group.has(p.arborId) && !arborOf(cut, p.arborId).lying ? { ...p, at: p.at + lift } : p,
    ),
  };
  const [from, to] = [arborOf(level, own.arborId), arborOf(level, other.arborId)];
  const start = Math.atan2(from.y - to.y, from.x - to.x);
  const distance = centreDistance(own, other);
  for (const turn of turns) {
    const angle = start + (turn * Math.PI) / 180;
    const [x, y] = [to.x + distance * Math.cos(angle), to.y + distance * Math.sin(angle)];
    const next = moveBy(level, { arbors: group, plates: new Set() }, x - from.x, y - from.y);
    const made = good(makeRoom(next, [own.id], design));
    if (made) return made;
  }
  return null;
}

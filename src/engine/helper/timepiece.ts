import {
  addEscapement,
  addHand,
  addMotionWork,
  addPlate,
  addSpring,
  addTourbillon,
  addWeight,
  updatePart,
  updatePlate,
} from '../compose';
import { arborOf, type Design, find, type HandPart, type Point, type SpringPart } from '../design';
import { Drawing } from '../examples/drawing';
import { findMovements, type Pair } from '../finder';
import { layTrain } from '../layTrain';
import { dateRing } from '../parts/date';
import { moonWorks } from '../parts/moon';
import {
  escapementFor,
  GRAVITY,
  gainOf,
  periodOf,
  Regulator,
  storesOf,
  storeTurns,
  usualSwing,
} from '../regulator';
import { strengthFor } from '../strength';
import { Train } from '../train';
import { durable, lifeOf } from './lasts';
import { best, type Made, many, plainTime, round } from './made';
import type { Wish } from './wish';

type Kind = 'watch' | 'clock';
const DEG = Math.PI / 180;
/** Tooth sizes from the barrel to the escape wheel, mm, for a movement of the usual size. */
const MODULES = { watch: [0.16, 0.11, 0.1, 0.09], clock: [1, 0.8, 0.7, 0.7] };
/** Radius of the main plate that these are made for, and how far a movement can be made smaller or larger. */
const PLATE = { watch: 15, clock: 95 };
const SCALE = { watch: [0.8, 1.6], clock: [0.85, 1.35] } as const;
/** Swing to each side on a full wind, degrees: lively, and clear of knocking. */
const SWING = { lever: 285, deadbeat: 3.6 };
/** Most that a mainspring stores in each mm³ of its barrel, J. Good alloys reach this. */
const STORES = 3e-3;
/** Hours that a movement can be made for when it cannot run as long as it should. */
const LASTING = [72, 120, 192, 360];
const SHAFT = { watch: 0.36, clock: 2.4 };
/** How far a weight can fall, mm: from a hook on the wall to the floor. */
const DROP = 1500;
/** Slowest beat of a clock on a table, with a pendulum of 25 cm. */
const SHELF = 7200;
/** Radius of the largest dial that a ring for the date is made for, mm. */
const DATED = { watch: 17, clock: 120 };
const USUAL_BEATS = {
  watch: [18000, 19800, 21600, 25200, 28800, 36000],
  clock: [3600, 5400, 7200, 9000, 10800, 14400],
};

interface Plan {
  kind: Kind;
  wish: Wish;
  scale: number;
  modules: number[];
  escape: number;
  beats: number;
  pairs: Pair[];
  /** Which arbor turns once an hour, counted from the barrel. */
  centre: number;
  /** The first arbor that turns once a minute, for a seconds hand. */
  minute: number | undefined;
}
type Known = 'kind' | 'wish' | 'scale';

/** Up to here one pair from the barrel to the minute hand is enough, h. */
const SHORT = 111;

/** Turns of a barrel or drum: few enough for a spring, and as many as a weight has way to fall. */
const turnsFor = (hours: number, spring: boolean) =>
  // With two pairs before the hands, fewer turns let the first wheel grow past the barrel.
  spring && hours > SHORT
    ? Math.min(9, hours / 21.3)
    : spring
      ? Math.min(9, Math.max(4, hours / 8))
      : Math.min(18, Math.max(3, hours / 12));

/** How often a list of trains is worked out before the best movement so far has to do. */
const SEARCHES = 14;

/** Trains that beat as wanted, the most usual ones first. */
function* trainsFor(
  plan: Pick<Plan, Known>,
  beats: number,
  modules: number[],
  left: { searches: number },
): Generator<Plan> {
  const { wish, kind } = plan;
  const watch = kind === 'watch';
  const hours = wish.hours as number;
  const spring = watch || wish.what === 'table';
  const turns = turnsFor(hours, spring);
  // One pair from the barrel to the arbor of the minute hand is enough for three or four days.
  const long = hours / turns > 12.4;
  const starts = long ? slowStart(hours / turns, kind) : [];
  if (long && watch && starts.length === 0) return;
  // A pendulum of a second lets a wheel with thirty teeth turn once a minute.
  const direct = !watch && beats === 3600;
  const seconds = (wish.seconds || wish.tourbillon) === true && !direct;
  const search = (teeth: number, least: number, time: number): Plan[] => {
    if (left.searches-- <= 0) return [];
    return findMovements(
      {
        ...{ beats, escape: teeth, seconds, turns, least, modules, shaft: SHAFT[kind] },
        ...{ hours: time, most: watch ? 100 : 120 },
      },
      6,
    )
      .map(({ pairs, centre, fourth }) => ({
        ...{ ...plan, pairs, centre, modules, escape: teeth, beats },
        minute: direct ? pairs.length : fourth,
      }))
      .filter((p) => wish.tourbillon || clears(p));
  };
  const usual = watch ? (beats >= 36000 ? 25 : beats >= 25200 ? 20 : 15) : 30;
  const wheels = [usual, ...[15, 16, 18, 20, 21, 24, 25, 28, 30, 32, 36, 40].filter((n) => n !== usual)];
  for (const teeth of wheels)
    for (const least of teeth === usual ? [8, 7, 10, 9] : [8]) {
      if (!long || !watch) yield* search(teeth, least, hours);
      if (starts.length === 0) continue;
      const trains = search(teeth, least, turns * 8);
      for (const start of starts)
        for (const t of trains)
          yield {
            ...t,
            pairs: [...start, ...t.pairs.slice(t.centre)],
            centre: 2,
            minute: t.minute === undefined ? t.minute : t.minute + 2 - t.centre,
            modules: [
              modules[0],
              round((modules[0] as number) * (watch ? 0.875 : 1)),
              ...modules.slice(1),
            ] as number[],
          };
    }
}

/** Radius of an escape wheel, mm. */
const wheelRadius = ({ kind, wish, scale }: Pick<Plan, Known>) =>
  kind === 'watch'
    ? round(2.1 * Math.min(1.05, scale))
    : round((wish.what === 'table' ? 17 : 24) * Math.min(1, scale), 1);
/** Whether the escape wheel turns beside the arbor that drives it. */
function clears(plan: Plan): boolean {
  const last = plan.pairs.at(-1);
  if (!last) return false;
  const module = plan.modules[Math.min(plan.pairs.length, plan.modules.length) - 1] ?? 0;
  return (module * (last.driver + last.driven)) / 2 > wheelRadius(plan) + SHAFT[plan.kind] / 2;
}

/** Two pairs between the barrel and the minute hand. The second is large, to pass beside the centre wheel. */
const slowStart = (ratio: number, kind: Kind): Pair[][] =>
  (kind === 'watch' ? [18, 16, 20] : [20, 22])
    .flatMap((pinion) =>
      [
        [72, 10],
        [72, 9],
        [80, 10],
      ].map(([wheel, next]): Pair[] => {
        const second = { driver: wheel as number, driven: next as number };
        return [
          { driver: Math.round((pinion * ratio * second.driven) / second.driver), driven: pinion },
          second,
        ];
      }),
    )
    .filter(([first]) => (first?.driver ?? 0) <= 100);

const WATCHMAKERS = ['Centre', 'Third', 'Fourth', 'Fifth', 'Sixth'];

/** Watchmakers have names for the arbors, and for the wheel and pinion on each. */
function named(plan: Plan): string[] {
  const { pairs, centre, kind } = plan;
  return [...pairs, null].map((_, i) => {
    if (i === pairs.length) return 'Escape';
    if (i === 0) return kind === 'watch' || plan.wish.what === 'table' ? 'Barrel' : 'Great';
    return i < centre ? 'Intermediate' : (WATCHMAKERS[i - centre] ?? 'Next');
  });
}

/** Barrel or drum, wheels and frame, up to the hands. */
function movement(plan: Plan): Design {
  const { kind, wish, scale, modules } = plan;
  const watch = kind === 'watch';
  const caged = wish.tourbillon === true;
  const d = new Drawing(kind, '');
  const plate = { type: 'round', radius: round(PLATE[kind] * scale) } as const;
  d.take(addPlate(d.design, plate, { x: 0, y: 0 }), watch ? undefined : 'Back plate');
  const names = named(plan);
  const pairs = caged ? plan.pairs.slice(0, -1) : plan.pairs;
  const laid = layTrain(d.design, {
    ...{ pairs, modules, start: plan.centre },
    names: names.map((n) => `${n} arbor`),
  });
  d.design = laid.design;
  nameGears(d, laid.arbors, names);
  const [first, last] = [laid.arbors[0] as string, laid.arbors.at(-1) as string];

  if (caged) d.take(addTourbillon(d.design, last));
  else {
    const e = d.take(addEscapement(d.design, last));
    // A balance twice as fast takes four times the work, so fast ones are small, and
    // those that have to last on one spring as well.
    const hours = wish.hours as number;
    const lasting = Math.min(1, (90 / (hours > SHORT ? Math.max(192, hours) : hours)) ** 0.35);
    const size = Math.min(1.05, scale) * Math.min(1, (21600 / plan.beats) ** 0.4) * lasting;
    d.design = updatePart(d.design, e, {
      ...{ teeth: plan.escape, radius: wheelRadius(plan) },
      ...(watch
        ? { hz: plan.beats / 7200, balanceRadius: round(4.4 * size) }
        : {
            ...{ pendulum: pendulumFor(plan.beats, 0), bob: bobFor(plan.beats) },
          }),
    });
  }
  if (watch || wish.what === 'table') d.take(addSpring(d.design, first));
  else d.take(addWeight(d.design, first));
  d.design = strong(powered(d.design, wish.hours as number));
  if (watch) {
    d.bridge('Barrel bridge', [first]);
    d.bridge('Train bridge', laid.arbors.slice(1, -1));
    if (!caged) {
      d.bridge('Escape bridge', [last]);
      d.bridge('Lever bridge', [d.staff('Lever')]);
      d.bridge('Balance cock', [d.staff('Balance')]);
    }
  } else d.take(addPlate(d.design, plate, { x: 0, y: 0 }), 'Front plate');

  const centre = laid.arbors[plan.centre] as string;
  d.take(addMotionWork(d.design, centre));
  const pipe = d.idOf('Hour pipe');
  if (wish.date) dated(d, pipe);
  faced(d, wish, centre);
  if (wish.seconds && plan.minute !== undefined && !caged)
    d.take(addHand(d.design, laid.arbors[plan.minute] as string, 'second'));
  if (wish.moon) d.part('moon', pipe);
  if (wish.reserve) gauge(d);
  if (wish.stopwatch && plan.minute !== undefined && !caged)
    d.part('chronograph', laid.arbors[plan.minute] as string);
  if (wish.perpetual) d.part('perpetual', pipe);
  if (wish.strikes) {
    if (watch) d.part('repeater', pipe);
    else d.part('strike', pipe, undefined, { quarters: 'melody' });
  }
  if (wish.alarm) d.part('alarm', pipe);
  if (watch) d.part('crown', first);
  if (wish.automatic) d.part('rotor', centre);
  return d.design;
}

function nameGears(d: Drawing, arbors: string[], names: string[]) {
  arbors.forEach((id, i) => {
    const gears = d.design.parts.filter((p) => p.kind === 'gear' && p.arborId === id);
    for (const g of gears)
      if (g.kind === 'gear') d.name(g.id, `${names[i]} ${g.teeth <= 14 ? 'pinion' : 'wheel'}`);
  });
}

/** A ring with the days, no larger than the wheels behind the dial leave room for. */
function dated(d: Drawing, pipe: string) {
  const dial = d.design.plates.find((p) => p.role === 'dial');
  const small = Math.min(
    dial?.shape.type === 'round' ? dial.shape.radius : Infinity,
    DATED[d.design.kind as Kind],
  );
  if (dial && small < Infinity)
    d.design = updatePlate(d.design, dial.id, { shape: { type: 'round', radius: small } });
  d.part('date', pipe);
  if (dial) d.design = updatePlate(d.design, dial.id, { shape: dial.shape });
}

/** The dial of a clock is often larger than its movement. */
function faced(d: Drawing, wish: Wish, centre: string) {
  const dial = d.design.plates.find((p) => p.role === 'dial');
  const radius = round((wish.size as number) / 2);
  if (!dial || wish.what === 'watch' || dial.shape.type !== 'round' || radius <= dial.shape.radius) return;
  d.design = updatePlate(d.design, dial.id, { shape: { type: 'round', radius } });
  d.take(addHand(d.design, d.idOf('Hour pipe'), 'hour'));
  d.take(addHand(d.design, centre, 'minute'));
}

/** A small hand for what is left of the wind, on the free spot of the dial that is farthest from the rest. */
function gauge(d: Drawing) {
  const dial = d.design.plates.find((p) => p.role === 'dial');
  // Its arbor turns in the main plate, which can be smaller than the dial.
  const size = Math.min(
    ...[dial, d.design.plates[0]].map((p) => (p?.shape.type === 'round' ? p.shape.radius : Infinity)),
  );
  const busy: Point[] = d.design.parts.flatMap((p) => {
    const at = arborOf(d.design, p.arborId);
    if (p.kind === 'hand' && p.shows === 'second') return [at];
    if (p.kind === 'date') return [{ x: at.x + (p.faces === 'up' ? 1 : -1) * p.radius, y: at.y }];
    if (p.kind !== 'moon') return [];
    const { disc } = moonWorks(p);
    return [{ x: at.x + (p.faces === 'up' ? 1 : -1) * disc.x, y: at.y + disc.y }];
  });
  // The ring with the days is in the way further out.
  const ring = find(d.design, 'date');
  const free = ring ? dateRing(ring).inner * 0.88 : Infinity;
  const out = Math.min(size * 0.53, free);
  const tries = Array.from({ length: 12 }, (_, i) => {
    const at = { x: out * Math.cos((90 + i * 30) * DEG), y: out * Math.sin((90 + i * 30) * DEG) };
    const room = Math.min(size, ...busy.map((b) => Math.hypot(b.x - at.x, b.y - at.y)));
    return { at, room: room - (i === 0 ? 0 : 1e-3) };
  }).sort((a, b) => b.room - a.room);
  const before = d.design;
  const made = best(tries, ({ at }) => {
    d.design = before;
    d.part('reserve', d.arbor(round(at.x), round(at.y), 'Reserve arbor'));
    return d.design;
  });
  if (made) d.design = made.design;
}

/** Length of a pendulum, mm. A wide swing takes a little longer, so it is made shorter for that. */
const pendulumFor = (beats: number, swing: number) =>
  round(1000 * GRAVITY * (7200 / beats / (2 * Math.PI * (1 + swing ** 2 / 16))) ** 2, 3);
const bobFor = (beats: number) => round(Math.min(45, Math.max(14, (26 * 7200) / beats)));

/** Gives the source as much as the balance or pendulum needs, for as long as it is asked to run. */
function powered(design: Design, hours: number): Design {
  const train = new Train(design);
  const e = find(design, 'escapement');
  const store = design.parts.find((p) => p.kind === 'spring' || p.kind === 'weight');
  if (!e || !store || (store.kind !== 'spring' && store.kind !== 'weight')) return design;
  const wanted = SWING[e.type] * DEG;
  const now = usualSwing(train, { ...e, hz: e.hz });
  // The swing grows with the root of the torque, up to where it knocks.
  const probe = store.kind === 'spring' ? { torque: store.torque / 100 } : { mass: store.mass / 100 };
  const weak = { ...design, parts: design.parts.map((p) => (p.id === store.id ? { ...p, ...probe } : p)) };
  const small = usualSwing(new Train(weak as Design), e);
  const times = small > 0 ? (wanted / small) ** 2 / 100 : now > 0 ? (wanted / now) ** 2 : 1;
  const period = periodOf(design, train, store.arborId) ?? 1;
  const turns = Math.ceil(((hours * 3600) / period) * 20) / 20;
  if (e.type === 'deadbeat') {
    const beats = 7200 / (2 * Math.PI * Math.sqrt(e.pendulum / 1000 / GRAVITY));
    design = updatePart(design, e.id, { pendulum: pendulumFor(beats, wanted) });
  }
  if (store.kind === 'spring') {
    const torque = Number((store.torque * times).toPrecision(3));
    // A longer run takes more spring, which takes a higher barrel, up to a point.
    const need = energyOf({ torque, turns, fade: store.fade }) / STORES / (Math.PI * store.radius ** 2);
    const height = round(Math.min(store.height * 1.8, Math.max(store.height, need)));
    return updatePart(design, store.id, { torque, turns, height });
  }
  const drum = round(Math.min(store.drum, Math.max(8, DROP / (2 * Math.PI * turns))));
  const mass = Number(((store.mass * times * store.drum) / drum).toPrecision(3));
  return updatePart(design, store.id, { drum, mass, drop: Math.ceil(2 * Math.PI * drum * turns) });
}

/** Work that a mainspring gives until it has run down, J. */
const energyOf = (s: Pick<SpringPart, 'torque' | 'turns' | 'fade'>) =>
  s.torque * ((1 + s.fade) / 2) * s.turns * 2 * Math.PI;

/** Takes a stronger metal for the wheels that need it. */
function strong(design: Design): Design {
  let next = design;
  for (const material of ['bronze', 'steel'] as const) {
    const { gears } = strengthFor(next, new Train(next));
    const parts = next.parts.map((p) =>
      p.kind === 'gear' && (gears.get(p.id)?.safety ?? 9) < 1 ? { ...p, material } : p,
    );
    next = { ...next, parts };
  }
  return next;
}

/** Beats and running times to fall back on, the nearest first. */
const nearest = (list: number[], to: number) => [
  ...new Set([to, ...[...list].sort((a, b) => Math.abs(Math.log(a / to)) - Math.abs(Math.log(b / to)))]),
];

/** A watch, or a clock for the wall or a shelf. */
export function timepiece(wish: Wish): Made | null {
  const kind: Kind = wish.what === 'watch' ? 'watch' : 'clock';
  const size = wish.size as number;
  const natural = (size / 2 / PLATE[kind]) * (kind === 'clock' ? 0.92 : 1);
  const scale = Math.min(SCALE[kind][1], Math.max(SCALE[kind][0], natural));
  const modules = MODULES[kind].map((m) => round(m * scale, kind === 'watch' ? 2 : 1));
  const long = (wish.hours as number) > 48;
  // A watch that stops before the next morning is no use to anybody.
  const least = kind === 'watch' ? 24 : 1;
  // A pendulum longer than this does not hang on a clock that stands on a table.
  const swift = wish.what === 'table' ? Math.max(SHELF, wish.beats as number) : (wish.beats as number);
  let almost: { design: Design; faults: number; beats: number } | null = null;
  const left = { searches: SEARCHES };
  for (const hours of long ? nearest(LASTING, wish.hours as number) : [Math.max(least, wish.hours as number)])
    for (const beats of nearest(USUAL_BEATS[kind], swift).slice(0, 4)) {
      const made = best(trainsFor({ kind, scale, wish: { ...wish, hours } }, beats, modules, left), movement);
      if (!made) continue;
      if (made.faults === 0) {
        const design = durable(made.design);
        return { design, ...told(wish, design, beats) };
      }
      if (!almost || made.faults < almost.faults) almost = { ...made, beats };
    }
  return almost && { design: almost.design, ...told(wish, almost.design, almost.beats) };
}

/** How it performs, and where it falls short. */
function told(wish: Wish, design: Design, beats: number): { facts: string[]; misses: string[] } {
  const train = new Train(design);
  const e = find(design, 'escapement');
  const misses: string[] = [];
  const facts: string[] = [];
  if (!e) return { facts, misses };
  const reading = new Regulator(train, e, storesOf(train, e.arborId)).read();
  const hours = reading.remaining / 3600;
  const watch = design.kind === 'watch';
  facts.push(`It runs for ${plainTime(hours)} on one winding.`);
  facts.push(
    watch
      ? `The balance beats ${many(beats)} times an hour and swings ${Math.round(reading.amplitude)}° to each side.`
      : `The pendulum is ${Math.round(e.pendulum)} mm long and ticks ${beats === 3600 ? 'once' : `${many(round(beats / 3600))} times`} a second.`,
  );
  const hands = design.parts.filter((p): p is HandPart => p.kind === 'hand');
  const off = Math.max(...hands.map((h) => Math.abs(gainOf(design, train, h) ?? 0)));
  facts.push(
    off < 1 ? 'The hands keep exact time.' : `The hands are within ${Math.ceil(off)} seconds a day.`,
  );
  if (hours < (wish.hours as number) * 0.99)
    misses.push(
      `It runs for ${plainTime(hours)}, not ${plainTime(wish.hours as number)}. A longer train did not fit in this size.`,
    );
  if (wish.what === 'table' && (wish.beats as number) < SHELF)
    misses.push('Its pendulum would be too long to stand on a table, so it beats faster.');
  else if (beats !== wish.beats)
    misses.push(
      `No wheels beat exactly ${many(wish.beats as number)} times an hour, so it beats ${many(beats)}.`,
    );
  const plate = design.plates[0]?.shape;
  const dial = design.plates.find((p) => p.role === 'dial')?.shape;
  const across =
    2 *
    ((watch ? plate : dial)?.type === 'round' ? ((watch ? plate : dial) as { radius: number }).radius : 0);
  if (Math.abs(across - (wish.size as number)) > (wish.size as number) * 0.02)
    misses.push(
      `It is ${round(across, 1)} mm across instead of ${wish.size}, because ${across > (wish.size as number) ? 'smaller teeth would break or could not be cut' : 'a larger movement would only be heavier'}.`,
    );
  const spring = find(design, 'spring');
  if (spring) {
    const share = energyOf(spring) / (STORES * Math.PI * spring.radius ** 2 * spring.height);
    if (share > 1.05)
      misses.push(
        `A real mainspring of this size would last about ${plainTime(hours / share)}. For ${plainTime(hours)} it needs a barrel ${round(Math.sqrt(share), 1)} times as wide, or two barrels.`,
      );
  }
  const weight = find(design, 'weight');
  if (weight) facts.push(`A weight of ${weight.mass} kg drives it and sinks ${many(weight.drop)} mm.`);
  if (wish.tourbillon && wish.seconds)
    facts.push('The cage of the tourbillon turns once a minute and shows the seconds.');
  if (escapementFor(design, train, e.arborId) && spring && storeTurns(spring) > 20)
    misses.push('The mainspring needs more turns than a real one has.');
  const life = lifeOf(design);
  if (life.fact) facts.push(life.fact);
  if (life.miss) misses.push(life.miss);
  return { facts, misses };
}

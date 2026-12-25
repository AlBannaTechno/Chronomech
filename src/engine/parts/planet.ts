import { addArbor, addPart, type Made } from '../compose';
import {
  type Arbor,
  arborOf,
  type Design,
  KITS,
  type Part,
  partsOn,
  reach,
  sameSpot,
  spanOn,
} from '../design';
import { type Disc, floorOf, solidPlates, staffsOf, top } from '../frame';
import type { Vec2 } from '../gear';
import { gearAdvice } from '../orrery';
import { capsule, circle, plateDistance } from '../outline';
import { periodOf } from '../regulator';
import { Train } from '../train';
import { placed } from './bodies';
import { fine, plain, sizeOf, tidy } from './size';
import type { Body, Field, OnArbor, SpecOf } from './types';

export type Heavenly = 'sun' | 'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'other';

/** An arm with a planet at its end, as in a planetarium. The Sun is the same without an arm. */
export interface PlanetPart extends OnArbor {
  kind: 'planet';
  body: Heavenly;
  /** From the arbor to the planet, mm. Zero for the Sun. */
  radius: number;
  /** Radius of the ball. */
  size: number;
  /** Thickness of the arm. */
  width: number;
  /** From the middle of the arm up to the middle of the ball. All balls of a planetarium are level. */
  rise: number;
  /** Days in which it should go around once. */
  days: number;
  /** Direction at the start, degrees. */
  angle: number;
  /** The Moon goes along, and its path leans by this many degrees. */
  moon?: boolean;
  tilt?: number;
}

/** Days in which the Earth goes around the Sun, seen against the stars. */
export const YEAR = 365.25636;
/** Days in which the Moon goes around the Earth, seen against the stars. */
export const MONTH = 27.321662;
const DEG = Math.PI / 180;

interface Known {
  name: string;
  days: number;
  /** Mean direction seen from the Sun at noon on 1 January 2000, degrees. */
  angle: number;
  /** Sizes for a planetarium of a hand's breadth or two. True to scale nothing could be seen. */
  radius: number;
  size: number;
}
/** Periods against the stars, after the tables of the Jet Propulsion Laboratory. */
export const BODIES: Record<Heavenly, Known> = {
  sun: { name: 'Sun', days: YEAR, angle: 0, radius: 0, size: 20 },
  mercury: { name: 'Mercury', days: 87.96926, angle: 252, radius: 38, size: 4.5 },
  venus: { name: 'Venus', days: 224.7008, angle: 182, radius: 57, size: 7 },
  earth: { name: 'Earth', days: YEAR, angle: 100, radius: 86, size: 7.5 },
  mars: { name: 'Mars', days: 686.9796, angle: 355, radius: 114, size: 5.5 },
  jupiter: { name: 'Jupiter', days: 4332.589, angle: 34, radius: 146, size: 13 },
  saturn: { name: 'Saturn', days: 10759.22, angle: 50, radius: 186, size: 11 },
  other: { name: 'Planet', days: 1000, angle: 0, radius: 130, size: 6 },
};
const ORDER = Object.keys(BODIES) as Heavenly[];

/** Outside of the ring of Saturn, over the radius of its ball. */
export const RING = 1.9;
/** How far a planet reaches from the middle of its ball, with its moon or ring. */
export const roomOf = (p: PlanetPart) =>
  p.body === 'saturn' ? p.size * RING : p.moon ? moonOf(p).orbit + moonOf(p).size : p.size;

/** The Moon beside its Earth: how far away, and how large. */
export const moonOf = (p: Pick<PlanetPart, 'size'>) => ({ orbit: p.size * 2.05, size: p.size * 0.3 });

/**
 * The gears on the arm that turn the Moon. The first one stands still, and the others roll around it as the
 * arm goes around: 94 to 19, and 60 over 20 to 24. That makes 235 months in 19 years, as Meton counted them.
 */
export const MOON_GEARS = { still: 94, small: 19, large: 60, between: 20, last: 24 } as const;
/** Turns of the Moon against its arm for each turn of the arm. */
export const MOON_TURNS = (MOON_GEARS.still * MOON_GEARS.large) / (MOON_GEARS.small * MOON_GEARS.last);

/** Where these gears stand along the arm, with one tooth size for all. */
export function moonTrain(p: PlanetPart) {
  const g = MOON_GEARS;
  const module = (2 * p.radius) / (g.still + g.small + g.large + 2 * g.between + g.last);
  const second = (module * (g.still + g.small)) / 2;
  const third = second + (module * (g.large + g.between)) / 2;
  const thick = p.width * 0.5;
  const low = p.at - halfOf(p) + p.width * 1.15;
  return { module, second, third, thick, lower: low + thick / 2, upper: low + thick * 1.7 };
}

/** Half the height of the arm, with the gears on it. */
const halfOf = (p: Pick<PlanetPart, 'width' | 'moon'>) => (p.width * (p.moon ? 2.45 : 1)) / 2;
/** Height of the middle of the bar itself. */
export const barAt = (p: PlanetPart) => p.at - halfOf(p) + p.width / 2;

/** Where the Moon stands, seen from the middle of its Earth, for the angle that the arm has turned. */
export function moonAt(p: PlanetPart, turned: number) {
  const { orbit } = moonOf(p);
  const angle = p.angle * DEG + turned + moonTurn(turned);
  const lean = (p.tilt ?? 5.1) * DEG;
  // It crosses the plane of the Earth's path where the angle is zero.
  return {
    x: orbit * Math.cos(angle),
    y: orbit * Math.sin(angle) * Math.cos(lean),
    z: orbit * Math.sin(angle) * Math.sin(lean),
    angle,
  };
}
/** How far the Moon has turned against its arm. It starts as a half moon. */
export const moonTurn = (turned: number) => Math.PI / 2 + turned * MOON_TURNS;

const isPlanet = (p: Part): p is PlanetPart => p.kind === 'planet';
/** Everything on the axis of a planetarium. */
const onAxis = (design: Design, arborId: string) => {
  const home = arborOf(design, arborId);
  return home.lying ? [home] : design.arbors.filter((a) => !a.lying && sameSpot(a, home));
};
export const armsOn = (design: Design, arborId: string) => {
  const ids = new Set(onAxis(design, arborId).map((a) => a.id));
  return design.parts.filter((p): p is PlanetPart => isPlanet(p) && ids.has(p.arborId));
};

/**
 * Puts the arms of one axis in order: the longest at the bottom, so that every planet can pass over those that
 * are farther out, and all balls level with the Sun.
 */
export function arranged(design: Design, arborId: string): Design {
  const home = arborOf(design, arborId);
  const arms = armsOn(design, arborId).sort((a, b) => b.radius - a.radius);
  const [widest] = arms;
  if (!widest || home.lying) return design;
  const { gap } = KITS[design.kind];
  const axis = new Set(onAxis(design, arborId).map((a) => a.id));
  const reachTo = Math.max(...arms.map((p) => p.radius + roomOf(p)));
  // They pass over the plates, and over every shaft beside the axis with what is on it.
  const bare = { ...design, parts: design.parts.filter((p) => !isPlanet(p)) };
  let z = Math.max(
    floorOf(design),
    ...solidPlates(design)
      .filter((p) => plateDistance(p, home) < reachTo)
      .map(top),
    ...bare.parts.filter((p) => axis.has(p.arborId)).map((p) => spanOn(p, p.arborId).high),
    ...staffsOf(bare)
      .filter((s) => !s.empty && !axis.has(s.id) && Math.hypot(s.x - home.x, s.y - home.y) < reachTo)
      .map((s) => s.to),
    ...bare.parts.flatMap((p) => {
      const { lying, x, y } = arborOf(design, p.arborId);
      return lying && Math.hypot(x - home.x, y - home.y) < reachTo ? [lying.z + reach(p)] : [];
    }),
  );
  const places = new Map<string, number>();
  for (const p of arms.filter((a) => a.radius > 0)) {
    z += gap * 0.6 + halfOf(p);
    places.set(p.id, tidy(z));
    z += halfOf(p);
  }
  const level = Math.max(
    ...arms.map((p) => (places.get(p.id) ?? z) + (p.radius > 0 ? halfOf(p) : 0) + p.size * 1.25),
  );
  return {
    ...design,
    parts: design.parts.map((p) => {
      if (!isPlanet(p) || !arms.includes(p)) return p;
      const at = places.get(p.id) ?? tidy(level);
      const rise = tidy(level - barAt({ ...p, at }));
      const next = { ...p, at, rise: p.radius > 0 ? rise : 0 };
      return next.at === p.at && next.rise === p.rise ? p : next;
    }),
  };
}
/** The arm that all others are measured by: the Earth, or else the first one that turns. */
export function measureOf(design: Design, train: Train): PlanetPart | undefined {
  const arms = design.parts.filter((p): p is PlanetPart => isPlanet(p) && p.radius > 0);
  const turning = arms.filter((p) => train.ratio(p.arborId) !== 0);
  return turning.find((p) => p.body === 'earth') ?? turning[0];
}

/** Days in which an arm goes around, when the one it is measured by keeps its own time. Negative backwards. */
export function daysOf(design: Design, train: Train, p: PlanetPart): number | null {
  const by = measureOf(design, train);
  const own = train.ratio(p.arborId);
  return by && own !== 0 ? (by.days * train.ratio(by.arborId)) / own : null;
}
/** Degrees by which an arm is ahead of its planet after a year. */
export const aheadIn = (days: number, aim: number) => 360 * YEAR * (1 / days - 1 / aim);
/** Share of its speed by which an arm may be off before it is worth a word. */
export const CLOSE = 0.01;

const degrees = (v: number) =>
  `${Number(Math.abs(v).toFixed(Math.abs(v) < 0.1 ? 3 : Math.abs(v) < 10 ? 2 : 0))}°`;
const inDays = (v: number) => `${Number(Math.abs(v).toPrecision(6)).toLocaleString('en')} days`;

/** The arm from above, at the start of its turn, without its hole. */
export function armOutline(p: PlanetPart, bore: number): Vec2[] {
  const { hub, foot } = armSizes(p, bore);
  const thin = p.width * 0.75;
  const arc = (x: number, r: number, from: number, to: number) =>
    Array.from({ length: 33 }, (_, i): Vec2 => {
      const a = from + ((to - from) * i) / 32;
      return [x + r * Math.cos(a), r * Math.sin(a)];
    });
  const [a, b] = [Math.asin(Math.min(1, thin / hub)), Math.asin(Math.min(1, thin / foot))];
  // A short tail balances it for the eye.
  return [...arc(0, hub, a, 2 * Math.PI - a), ...arc(p.radius, foot, -Math.PI + b, Math.PI - b)];
}
/** Radius of the round piece at the axis, of the one under the planet, and of the post it stands on. */
export const armSizes = (p: PlanetPart, bore: number) => ({
  hub: Math.max(bore * 1.35, p.width * 1.3),
  foot: p.width * 1.15,
  post: Math.min(p.width * 0.38, p.size * 0.4),
});

/** A ball in slices, for a file that only knows flat bodies. */
const ball = (x: number, z: number, r: number, count = 13): Body[] =>
  Array.from({ length: count }, (_, i): Body => {
    const [low, high] = [-r + (2 * r * i) / count, -r + (2 * r * (i + 1)) / count];
    const mid = (low + high) / 2;
    const outline = placed(circle(Math.sqrt(r * r - mid * mid), 64), x, 0);
    // From above, only its edge is worth a line.
    return { outline, holes: [], low: z + low, high: z + high, slice: i !== Math.floor(count / 2) };
  });

/** The next planet that this axis does not have yet. */
function nextBody(design: Design, arborId: string): Heavenly {
  const there = armsOn(design, arborId).map((p) => p.body);
  const bare = onAxis(design, arborId).every((a) => partsOn(design, a.id).length === 0);
  const order = there.length > 0 || bare ? ORDER : ['earth' as const, ...ORDER.slice(1)];
  return order.find((b) => !there.includes(b)) ?? 'other';
}

/** A pipe around everything that stands on this axis. */
function pipeAround(design: Design, arborId: string, name: string): Made {
  const host = onAxis(design, arborId).reduce((a, b) => (b.diameter > a.diameter ? b : a));
  const { x, y } = host;
  const wall = 1.5 * sizeOf(design);
  return addArbor(
    design,
    { x, y },
    {
      ...{ name, hold: 'sleeve', on: host.id, diameter: tidy(host.diameter + 2 * wall) },
    },
  );
}

const shaped = (design: Design, body: Heavenly) => {
  const u = sizeOf(design);
  const { radius, size, days, angle } = BODIES[body];
  return { body, radius: tidy(radius * u), size: tidy(size * u), days, angle };
};

const become = (id: string, body: Heavenly) => (design: Design) => {
  const own = design.parts.find((p) => p.id === id);
  if (own?.kind !== 'planet') return design;
  const { moon: _moon, ...rest } = own;
  const named = Object.values(BODIES).some((b) => own.name.replace(/ \d+$/, '') === b.name);
  const next: PlanetPart = {
    ...{ ...rest, ...shaped(design, body), ...(body === 'earth' ? { moon: true } : {}) },
    name: named ? BODIES[body].name : own.name,
  };
  return arranged({ ...design, parts: design.parts.map((p) => (p.id === id ? next : p)) }, own.arborId);
};
const changed = (id: string, patch: Partial<PlanetPart>) => (design: Design) => {
  const own = design.parts.find((p) => p.id === id);
  if (!own) return design;
  const parts = design.parts.map((p) => (p.id === id ? ({ ...p, ...patch } as Part) : p));
  return arranged({ ...design, parts }, own.arborId);
};

export const planet: SpecOf<'planet'> = {
  label: 'Planet arm',
  tool: {
    label: 'Planet arm',
    ...{ shelf: 'Special motions', stays: true },
    text: 'A planet on an arm. Click the same axis again for the Sun and all planets, each on a pipe of its own',
    words: 'planetarium orrery solar system sun moon earth mars jupiter saturn astronomy space tellurion',
  },
  add: (design, arborId) => {
    const body = nextBody(design, arborId);
    const { name } = BODIES[body];
    const taken = partsOn(design, arborId).some(isPlanet);
    const u = sizeOf(design);
    // The rod in the middle is thin, so that the pipes around it stay slim.
    const slim = (a: Arbor) =>
      a.id === arborId && a.diameter === KITS[design.kind].arbor && partsOn(design, a.id).length === 0
        ? { ...a, diameter: tidy(6 * u) }
        : a;
    const base = { ...design, arbors: design.arbors.map(slim) };
    const home = taken ? pipeAround(base, arborId, `${name} pipe`) : { design: base, id: arborId };
    const made = addPart(home.design, name, home.id, {
      ...{ kind: 'planet', at: 0, rise: 0, width: tidy(3 * u), ...shaped(design, body) },
      ...(body === 'earth' ? { moon: true } : {}),
    });
    return { ...made, design: arranged(made.design, home.id) };
  },
  numbers: {
    ...{ radius: [0, 1e5], size: [1e-4, 1e5], width: [1e-4, 1e5], rise: [-1e6, 1e6] },
    ...{ days: [1e-3, 1e9], angle: [-1e5, 1e5], 'tilt?': [-90, 90] },
  },
  choices: () => ({ body: ORDER }),
  size: (p) =>
    p.radius > 0 ? `Arm ${plain(p.radius)}, ball Ø ${plain(p.size * 2)}` : `Ball Ø ${plain(p.size * 2)}`,
  outside: true,
  settle: (p, design) =>
    arranged(design, p.arborId).parts.find((q): q is PlanetPart => q.id === p.id && isPlanet(q)) ?? p,
  halfHeight: (p) => (p.radius > 0 ? halfOf(p) : p.size),
  reach: (p) => p.radius + roomOf(p),
  // The rod ends inside of the Sun.
  span: (p) => {
    const half = p.radius > 0 ? halfOf(p) : 0;
    return { low: p.at - half, high: p.at + half };
  },
  discs: (p, at) => {
    const ring = (radius: number, half: number, middle: number, inner?: number): Disc => ({
      ...{ partId: p.id, staffId: p.arborId, gear: false, x: at.x, y: at.y, radius },
      ...{ low: middle - half, high: middle + half, ...(inner !== undefined && inner > 0 ? { inner } : {}) },
    });
    if (p.radius === 0) return [ring(p.size, p.size, p.at)];
    const [room, ball] = [roomOf(p), barAt(p) + p.rise];
    const post = p.width * 0.4;
    const low = p.at + halfOf(p);
    const high = Math.max(low, ball - p.size);
    return [
      ring(p.radius + p.width * 1.15, halfOf(p), p.at),
      ...(high > low ? [ring(p.radius + post, (high - low) / 2, (high + low) / 2, p.radius - post)] : []),
      ring(p.radius + room, p.size, ball, p.radius - room),
    ];
  },
  bodies: (p, design) => {
    const bore = arborOf(design, p.arborId).diameter / 2;
    if (p.radius === 0) return ball(0, p.at, p.size);
    const { post } = armSizes(p, bore);
    const [mid, level] = [barAt(p), barAt(p) + p.rise];
    const flat = (x: number, r: number, low: number, high: number, hole = 0): Body => ({
      outline: placed(circle(r, 96), x, 0),
      holes: hole > 0 ? [placed(circle(hole, 48), x, 0)] : [],
      ...{ low, high },
    });
    const list = [
      {
        outline: armOutline(p, bore),
        holes: [circle(bore, 48)],
        low: mid - p.width / 2,
        high: mid + p.width / 2,
      },
      flat(p.radius, post, mid + p.width / 2, level - p.size * 0.9),
      ...ball(p.radius, level, p.size),
    ];
    if (p.body === 'saturn')
      list.push(flat(p.radius, p.size * RING, level - p.size * 0.04, level + p.size * 0.04, p.size * 1.3));
    if (!p.moon) return list;
    // The gears of the Moon as plain discs, as large as where their teeth meet.
    const { module: m, second, third, thick, lower, upper } = moonTrain(p);
    const disc = (x: number, teeth: number, z: number, hole: number) =>
      flat(x, (m * teeth) / 2, z - thick / 2, z + thick / 2, hole);
    const { orbit, size } = moonOf(p);
    const pin = m * 3;
    list.push(
      disc(0, MOON_GEARS.still, lower, bore * 1.1),
      disc(second, MOON_GEARS.small, lower, pin),
      disc(second, MOON_GEARS.large, upper, pin),
      disc(third, MOON_GEARS.between, upper, pin),
      disc(p.radius, MOON_GEARS.last, upper, post),
      {
        outline: placed(capsule(0, 0, orbit, 0, post * 0.7), p.radius, 0),
        ...{ holes: [], low: level - p.size * 1.15, high: level - p.size * 1.02 },
      },
      ...ball(p.radius + orbit, level, size, 9),
    );
    return list;
  },
  // A thin arm with a small ball. It never matters next to the gears.
  inertia: (p) => (0.02 * p.width ** 2 * p.radius + 0.03 * p.size ** 3) * 1e-6 * (p.radius / 1000) ** 2,
  review: (p, { design, train, say }) => {
    if (p.radius === 0) return;
    const days = daysOf(design, train, p);
    if (days === null) {
      if (measureOf(design, train)) say('warning', `Nothing turns ${p.name} yet.`, p.id);
      return;
    }
    if (days < 0) {
      say('error', `${p.name} goes around backwards. One more gear in between turns it around.`, p.id);
      return;
    }
    if (Math.abs(p.days / days - 1) > CLOSE)
      say('warning', `${p.name} goes around in ${inDays(days)} instead of ${inDays(p.days)}.`, p.id);
    const own = arborOf(design, p.arborId);
    const crossed = armsOn(design, p.arborId).find((q) => {
      const other = arborOf(design, q.arborId);
      return q.radius > 0 && q.at > p.at && other.diameter > own.diameter && own.id !== other.id;
    });
    if (crossed)
      say(
        'error',
        `The pipe of ${crossed.name} is in the way of ${p.name}. The longer arm belongs on the wider pipe.`,
        p.id,
        crossed.id,
      );
  },
  advice: (p, design, train) => gearAdvice(design, train, p),
  fields: (p, design) => {
    const { train, days } = known(design, p);
    const choice: Field<PlanetPart> = {
      type: 'choice',
      ...{ label: 'Planet', value: p.body },
      options: ORDER.map((value) => ({
        value,
        label: value === 'other' ? 'A planet of your own' : BODIES[value].name,
      })),
      to: (v) => become(p.id, v as Heavenly),
    };
    const size: Field<PlanetPart> = {
      ...{ type: 'number', ...fine(design), label: 'Radius of the ball', value: p.size },
      to: (v: number) => changed(p.id, { size: v }),
    };
    if (p.radius === 0) return [choice, size];
    const lines: Field<PlanetPart>[] = [
      choice,
      {
        ...{ type: 'number', ...fine(design), label: 'Length of the arm', value: p.radius },
        to: (radius: number) => changed(p.id, { radius }),
      },
      size,
      {
        type: 'number',
        ...{ label: 'Should go around in', value: p.days, unit: 'days', min: 0.01, step: 1 },
        to: (v) => ({ days: v }),
      },
    ];
    if (days !== null) {
      const off = aheadIn(days, p.days);
      const text = days < 0 ? 'Backwards' : `${degrees(off)} a year, ${off > 0 ? 'ahead' : 'behind'}`;
      const by = measureOf(design, train);
      const real = periodOf(design, train, p.arborId);
      if (by?.id !== p.id)
        lines.push(
          { type: 'fact', label: 'Its gears give', text: inDays(days), bad: days < 0 },
          {
            type: 'fact',
            ...{ label: 'Off by', text: Math.abs(off) < 5e-4 ? 'Nothing' : text },
            bad: days < 0 || Math.abs(p.days / days - 1) > CLOSE,
          },
        );
      else
        lines.push({
          type: 'fact',
          label: 'Off by',
          text:
            real !== null && Math.abs(real / 86400 / p.days - 1) < 0.05
              ? `${degrees(aheadIn(real / 86400, p.days))} a year`
              : 'Nothing, all others are measured by it',
        });
      const turn = real ?? 60 / (Math.abs(train.steadyOf(p.arborId)) || Number.NaN);
      if (Number.isFinite(turn))
        lines.push({ type: 'fact', label: 'Goes around here in', text: lasts(turn) });
    }
    if (p.body === 'earth' || p.moon)
      lines.push({
        type: 'check',
        ...{ label: 'The Moon goes along', value: p.moon === true },
        to: (moon) => changed(p.id, { moon }),
      });
    if (p.moon) {
      const month = 1 / MOON_TURNS;
      const off = 360 * (MOON_TURNS + 1 - YEAR / MONTH);
      lines.push({
        type: 'fact',
        ...{
          label: 'Full moon to full moon',
          text: `${(YEAR * month).toFixed(4)} days, ${degrees(off)} a year off`,
        },
      });
      lines.push({
        type: 'number',
        ...{ label: "Lean of the Moon's path", value: p.tilt ?? 5.1, unit: '°', min: 0, max: 60, step: 1 },
        ...{ deep: true, to: (tilt: number) => ({ tilt }) },
      });
    }
    lines.push(
      {
        type: 'number',
        ...{ label: 'Stands at the start', value: p.angle, unit: '°', step: 15, deep: true },
        to: (angle) => ({ angle }),
      },
      {
        ...{ type: 'number', ...fine(design), label: 'Thickness of the arm', value: p.width, deep: true },
        to: (width: number) => changed(p.id, { width }),
      },
    );
    return lines;
  },
};

const lasts = (seconds: number) =>
  seconds < 120
    ? `${Number(seconds.toPrecision(3))} seconds`
    : seconds < 7200
      ? `${Number((seconds / 60).toPrecision(3))} minutes`
      : seconds < 172800
        ? `${Number((seconds / 3600).toPrecision(3))} hours`
        : inDays(seconds / 86400);

/** The train of a design is the same for all lines of a panel. */
const trains = new WeakMap<Design, Train>();
function known(design: Design, p: PlanetPart) {
  const train = trains.get(design) ?? new Train(design);
  trains.set(design, train);
  return { train, days: daysOf(design, train, p) };
}

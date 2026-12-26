import { addArbor, gearName, type Made, movedBy, raise, shapeGear } from './compose';
import {
  type Arbor,
  arborOf,
  type Design,
  type GearPart,
  isGear,
  KITS,
  nextId,
  type Part,
  type Point,
  sameSpot,
} from './design';
import { floorOf } from './frame';
import { PINION, pitchRadius, STANDARD_PRESSURE_ANGLE } from './gear';
import type { Advice } from './join';
import type { MotorPart } from './parts/motor';
import { arranged, measureOf, type PlanetPart } from './parts/planet';
import { sizeOf, tidy } from './parts/size';
import { reviewOf } from './review';
import { grounded } from './support';
import { Train } from './train';

/** Two gears that fit between two arbors where they stand. */
export interface Fit {
  driver: number;
  driven: number;
  module: number;
  /** Share by which they turn too fast, or too slow when negative. */
  error: number;
}

interface Room {
  distance: number;
  modules: number[];
  /** Largest radius of the driven gear, where something else stands beside it. */
  most?: number;
  /** Thickness of the arbor of each gear, which passes beside the other one, mm. */
  driverArbor: number;
  drivenArbor: number;
}

/** Few teeth get thin feet, and no wheel here has more than a hand can count. */
const LEAST = 18;
const MOST = 200;
/** A gear with one module of tip, and a little air. */
const passes = (teeth: number, module: number, room: number, arbor: number) =>
  module * (teeth / 2 + 1) < room - arbor / 2 - module * 0.5;
const holds = (teeth: number, module: number, arbor: number) => module * (teeth / 2 - 1.25) * 0.9 > arbor / 2;

/** Every pair of gears for two arbors at a distance. */
function* pairsAt(r: Room): Generator<Omit<Fit, 'error'>> {
  for (const module of r.modules) {
    const sum = (2 * r.distance) / module;
    if (Math.abs(sum - Math.round(sum)) > 1e-6) continue;
    for (let driver = LEAST; driver <= Math.min(MOST, Math.round(sum) - LEAST); driver++) {
      const driven = Math.round(sum) - driver;
      if (
        driven <= MOST &&
        module * (driven / 2 + 1) < (r.most ?? 1 / 0) &&
        passes(driver, module, r.distance, r.drivenArbor) &&
        passes(driven, module, r.distance, r.driverArbor) &&
        holds(driver, module, r.driverArbor) &&
        holds(driven, module, r.drivenArbor)
      )
        yield { driver, driven, module };
    }
  }
}

/** The pair that comes closest to a ratio: turns of the driven arbor for one of the driver. */
export function fitPair(room: Room, ratio: number): Fit | null {
  let best: Fit | null = null;
  for (const p of pairsAt(room)) {
    const error = p.driver / p.driven / ratio - 1;
    if (!best || Math.abs(error) < Math.abs(best.error) - 1e-12) best = { ...p, error };
  }
  return best;
}

const modulesOf = (design: Design, more: number[] = []) => {
  const { module, modules } = KITS[design.kind];
  // Large teeth look right on a large axis, and small ones give more to choose from.
  const near = modules.filter((m) => m <= module && m >= module * 0.35);
  return [...new Set([...more, ...near])];
};
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const teethOf = (f: Pick<Fit, 'driver' | 'driven'>) => `${f.driver} and ${f.driven} teeth`;

const isWheel = (g: Part): g is GearPart => isGear(g) && (g.type === 'spur' || g.type === 'helical');

/** The wheel of an arm that nothing turns, and the turning gear at its height that comes closest to it. */
function missed(design: Design, train: Train, p: PlanetPart) {
  const wheels = design.parts.filter(isWheel);
  const pairs = wheels
    .filter((g) => g.arborId === p.arborId)
    .flatMap((driven) =>
      wheels
        .filter((g) => train.ratio(g.arborId) !== 0 && !arborOf(design, g.arborId).lying)
        .filter((g) => Math.abs(g.at - driven.at) < (g.width + driven.width) / 2)
        .map((driver) => {
          const [a, b] = [arborOf(design, driver.arborId), arborOf(design, driven.arborId)];
          return { driver, driven, off: Math.abs(apart(a, b) - pitchRadius(driver) - pitchRadius(driven)) };
        }),
    );
  return pairs.sort((a, b) => a.off - b.off)[0] ?? null;
}

/** The gears that turn an arm now, or should, and those that would turn it right from the same arbor. */
export function betterPair(design: Design, train: Train, p: PlanetPart) {
  const link = train.nodes.get(p.arborId)?.drivenBy;
  const by = measureOf(design, train);
  if (!by || by.id === p.id) return null;
  const pair = link ? ('contact' in link.via ? link.via : null) : missed(design, train, p);
  if (!pair) return null;
  const { driver, driven } = pair;
  const [from, to] = [arborOf(design, driver.arborId), arborOf(design, driven.arborId)];
  if (from.lying || to.lying || driven.arborId !== p.arborId) return null;
  if (![driver, driven].every((g) => g.type === 'spur' || g.type === 'helical')) return null;
  const pace = Math.abs(train.ratio(driver.arborId) / train.ratio(by.arborId)) * (p.days / by.days);
  const room: Room = {
    ...{ distance: apart(from, to), modules: modulesOf(design, [driver.module]) },
    ...{ driverArbor: from.diameter, drivenArbor: to.diameter },
  };
  const fit = fitPair(room, 1 / pace);
  return fit && { driver, driven, fit };
}

/** Cuts both gears anew where they are. */
function recut(design: Design, driver: GearPart, driven: GearPart, fit: Fit): Design {
  const cut = (g: GearPart, teeth: number) => ({ ...g, teeth, module: fit.module });
  return {
    ...design,
    parts: design.parts.map((g) =>
      g.id === driver.id
        ? cut(g as GearPart, fit.driver)
        : g.id === driven.id
          ? cut(g as GearPart, fit.driven)
          : g,
    ),
  };
}

/** What to do about an arm that turns at the wrong speed, or not at all. */
export function gearAdvice(design: Design, train: Train, p: PlanetPart): Advice | null {
  if (p.radius === 0 || arborOf(design, p.arborId).lying) return null;
  const own = train.ratio(p.arborId);
  if (own === 0) {
    if (hasWheel(design, p)) {
      const better = betterPair(design, train, p);
      if (!better) return null;
      return {
        ...{ stuck: true, title: `The gears of ${p.name} do not meet` },
        text: `Both stand on a fixed axis, so they only fit together. ${rightTeeth(better)}`,
        ...{ parts: [p.id, better.driver.id, better.driven.id], fix: recutting(design, better) },
      };
    }
    const arms = waiting(design, train);
    // One word for all of them, at the first.
    if (arms[0]?.id !== p.id) return null;
    const near = drawnNear(design, train);
    const plan = planOf(near.design, train);
    if (!plan) return null;
    const all = arms.length > 1;
    const cut = plan.filter((c) => c.arm).length;
    const left = arms.filter((a) => plan.every((c) => c.arm?.id !== a.id)).map((a) => a.name);
    const how = plan
      .slice(0, 3)
      .map(({ arm, fit }) => (fit && arm ? `${arm.name} takes ${teethOf(fit)}` : ''))
      .filter(Boolean);
    return {
      ...{ stuck: false, title: `${all ? `${arms.length} planet arms have` : `${p.name} has`} no gears yet` },
      text: `${how.join(', ')}${plan.length > 3 ? ' and so on' : ''}. The first gear goes on the shaft beside them.${near.by > 0 ? ` It moves ${tidy(near.by)} mm, so that whole teeth fit there.` : ''}${left.length > 0 ? ` There is no room for ${left.join(' and ')}. That takes a shaft farther from the axis.` : ''}`,
      parts: arms.map((a) => a.id),
      fix: {
        label: left.length
          ? `Cut the gears for ${cut} ${cut === 1 ? 'arm' : 'arms'}`
          : all
            ? 'Cut the gears for all arms'
            : `Cut the gears for ${p.name}`,
        make: () => cutGears(design),
      },
    };
  }
  const by = measureOf(design, train);
  if (by?.id === p.id) return calmer(design, train, p);
  if (!by) return null;
  const days = (by.days * train.ratio(by.arborId)) / own;
  const wrong = Math.abs(p.days / days - 1);
  if (days < 0 || wrong <= 0.01) return null;
  const better = betterPair(design, train, p);
  if (!better || Math.abs(better.fit.error) > wrong / 2)
    return {
      ...{ stuck: false, title: `${p.name} turns at the wrong speed` },
      text: `No two gears at this distance come close. Drive it from an arbor that turns ${days > p.days ? 'faster' : 'slower'}.`,
      parts: [p.id],
    };
  return {
    ...{ stuck: false, title: `${p.name} turns at the wrong speed`, text: rightTeeth(better) },
    ...{ parts: [p.id, better.driver.id, better.driven.id], fix: recutting(design, better) },
  };
}

/** Planets that race around their Sun show nothing. Their motor can turn slowly by itself. */
function calmer(design: Design, train: Train, p: PlanetPart): Advice | null {
  const speed = train.steadyOf(p.arborId);
  const motor = design.parts.find(
    (q): q is MotorPart => q.kind === 'motor' && train.mechanism(q.arborId) === train.mechanism(p.arborId),
  );
  if (!motor || speed < 30) return null;
  const rpm = Math.max(1, Math.round((motor.rpm * 4) / speed));
  return {
    ...{
      stuck: false,
      title: `The planets race: ${p.name} goes around in ${Number((60 / speed).toPrecision(1))} seconds`,
    },
    text: `At ${rpm} rpm it takes a quarter of a minute, and the eye can follow. Motors with a gearbox of their own turn so slowly.`,
    parts: [p.id, motor.id],
    fix: {
      label: 'Slow the motor down',
      make: () => ({
        design: { ...design, parts: design.parts.map((q) => (q.id === motor.id ? { ...motor, rpm } : q)) },
        id: p.id,
      }),
    },
  };
}

type Better = NonNullable<ReturnType<typeof betterPair>>;
const rightTeeth = ({ driver, driven, fit }: Better) =>
  `It would be right with ${fit.driver} teeth for ${driver.name} and ${fit.driven} for ${driven.name}${fit.module === driver.module ? '' : `, both with module ${fit.module}`}.`;
const recutting = (design: Design, { driver, driven, fit }: Better) => ({
  label: 'Cut these gears',
  make: () => ({ design: recut(design, driver, driven, fit), id: driven.id }),
});

// ---------------------------------------------------------------- all gears at once

const isArm = (p: { kind: string }): p is PlanetPart => p.kind === 'planet';

const hasWheel = (design: Design, p: PlanetPart) =>
  design.parts.some((g) => isWheel(g) && g.arborId === p.arborId);

/** Arms without a gear, those on the thinnest pipes first. */
const waiting = (design: Design, train: Train) =>
  design.parts
    .filter(isArm)
    .filter((p) => p.radius > 0 && train.ratio(p.arborId) === 0 && !arborOf(design, p.arborId).lying)
    .filter((p) => !hasWheel(design, p))
    .sort((a, b) => arborOf(design, a.arborId).diameter - arborOf(design, b.arborId).diameter);

/** A standing arbor that turns beside the axis of the arms, not too close and not too far, in units of the kit. */
function shaftBeside(design: Design, train: Train, arms: PlanetPart[], [near, far] = [40, 90]) {
  const [first] = arms;
  if (!first) return undefined;
  const home = arborOf(design, first.arborId);
  const u = sizeOf(design);
  return design.arbors
    .filter((a) => !a.lying && !sameSpot(a, home) && train.ratio(a.id) !== 0)
    .filter((a) => apart(a, home) > near * u && apart(a, home) < far * u)
    .sort((a, b) => apart(a, home) - apart(b, home))[0];
}

/**
 * Whole teeth only fill whole distances. A shaft that stands anywhere is drawn to the next one, with all that
 * hangs on it.
 */
function drawnNear(design: Design, train: Train): { design: Design; by: number } {
  const same = { design, by: 0 };
  const arms = waiting(design, train);
  const shaft = shaftBeside(design, train, arms) ?? shaftBeside(design, train, arms, [5, 300]);
  if (!shaft || !arms[0]) return same;
  const home = arborOf(design, arms[0].arborId);
  const now = apart(shaft, home);
  const step = sizeOf(design);
  const by = Math.min(85, Math.max(60, Math.round(now / step))) * step - now;
  if (Math.abs(by) < 1e-3) return same;
  const { arbors } = movedBy(design, [shaft.id], true);
  if (arbors.has(home.id) || !arbors.has(shaft.id)) return same;
  const [dx, dy] = [((shaft.x - home.x) / now) * by, ((shaft.y - home.y) / now) * by];
  // Not rounded: the distance has to be right, not the place.
  const go = (a: Arbor) => (arbors.has(a.id) ? { ...a, x: a.x + dx, y: a.y + dy } : a);
  return { design: { ...design, arbors: design.arbors.map(go) }, by: Math.abs(by) };
}

interface Cut {
  /** The arbor with the driving gear, or null for the slow shaft that has to be added. */
  from: string | null;
  /** The arm that is driven, or null for the slow shaft. */
  arm: PlanetPart | null;
  fit: Fit;
}

/** Gears for every arm that has none: from the shaft beside them, or from a slower one for the far planets. */
export function planOf(design: Design, train: Train): (Cut[] & { slow?: Point }) | null {
  const arms = waiting(design, train);
  const shaft = shaftBeside(design, train, arms);
  if (!shaft) return null;
  const home = arborOf(design, (arms[0] as PlanetPart).arborId);
  const modules = modulesOf(design);
  const to = (p: PlanetPart): Room => ({
    ...{ distance: tidy(apart(shaft, home)), modules },
    ...{ driverArbor: shaft.diameter, drivenArbor: arborOf(design, p.arborId).diameter },
  });
  const there = measureOf(design, train);
  const lead = there ?? arms.find((p) => p.body === 'earth') ?? (arms[0] as PlanetPart);
  const others = arms.filter((p) => p.id !== lead.id);
  /** The pairs for the others, when the shaft turns so many times for one turn of the leading arm. */
  const follow = (pace: number) => others.map((p) => ({ p, fit: fitPair(to(p), lead.days / p.days / pace) }));
  let first: Fit | null = null;
  let pace = 0;
  if (there) pace = Math.abs(train.ratio(shaft.id) / train.ratio(there.arborId));
  else {
    // The pair of the Earth decides how close all others can come.
    let least = Number.POSITIVE_INFINITY;
    for (const pair of pairsAt(to(lead))) {
      const turns = pair.driven / pair.driver;
      if (turns < 0.8 || turns > 2.2) continue;
      const worst = Math.max(
        0,
        ...follow(turns).map(({ p, fit }) =>
          fit && Math.abs(fit.error) < 0.05 ? (Math.abs(fit.error) * lead.days) / p.days : 0,
        ),
      );
      if (worst < least) {
        least = worst;
        first = { ...pair, error: 0 };
        pace = turns;
      }
    }
    if (!first) return null;
  }
  const cuts: Cut[] & { slow?: Point } = first ? [{ from: shaft.id, arm: lead, fit: first }] : [];
  const far: PlanetPart[] = [];
  for (const { p, fit } of follow(pace)) {
    if (fit && Math.abs(fit.error) < 0.01) cuts.push({ from: shaft.id, arm: p, fit });
    else far.push(p);
  }
  if (far.length > 0) {
    // The first shaft goes up past the wheels of the far planets.
    const most = apart(shaft, home) - shaft.diameter / 2 - sizeOf(design) * 0.5;
    const slow = slowShaft(design, lead, far, most);
    if (slow) {
      cuts.push({ from: lead.arborId, arm: null, fit: slow.step });
      cuts.push(...slow.fits.map(({ p, fit }) => ({ from: null, arm: p, fit })));
      const away = Math.atan2(home.y - shaft.y, home.x - shaft.x) - Math.PI / 3;
      cuts.slow = {
        x: tidy(home.x + slow.distance * Math.cos(away)),
        y: tidy(home.y + slow.distance * Math.sin(away)),
      };
    }
  }
  return cuts.length > 0 ? cuts : null;
}

/** A second shaft that the leading arm turns slowly, for planets that take many years. */
function slowShaft(design: Design, lead: PlanetPart, far: PlanetPart[], most: number) {
  const u = sizeOf(design);
  const { module } = KITS[design.kind];
  const thick = 6 * u;
  const pipe = arborOf(design, lead.arborId).diameter;
  const modules = modulesOf(design).filter((m) => m <= module / 2);
  let best: { distance: number; step: Fit; fits: { p: PlanetPart; fit: Fit }[]; worst: number } | null = null;
  for (const m of modules)
    for (let sum = Math.ceil((120 * u) / m); sum <= Math.floor((150 * u) / m); sum++) {
      const distance = tidy((sum * m) / 2);
      for (const pair of pairsAt({ distance, modules: [m], driverArbor: pipe, drivenArbor: thick })) {
        if (pair.driven < pair.driver * 2) continue;
        const pace = pair.driver / pair.driven;
        const fits: { p: PlanetPart; fit: Fit }[] = [];
        for (const p of far) {
          const room = { distance, modules, most, driverArbor: thick };
          const own = { ...room, drivenArbor: arborOf(design, p.arborId).diameter };
          const fit = fitPair(own, lead.days / p.days / pace);
          if (!fit) break;
          fits.push({ p, fit });
        }
        if (fits.length < far.length) continue;
        const worst = Math.max(...fits.map((f) => Math.abs(f.fit.error)));
        if (!best || worst < best.worst) best = { distance, step: { ...pair, error: 0 }, fits, worst };
      }
    }
  return best && best.worst < 0.01 ? best : null;
}

/** Puts a pair of gears on two arbors, at the one height that the pipes around the axis leave for it. */
function putPair(design: Design, from: string, to: string, fit: Fit, names: [string, string]): Design {
  const { gap } = KITS[design.kind];
  const width = tidy(5 * sizeOf(design));
  const [a, b] = [arborOf(design, from), arborOf(design, to)];
  const axis = design.parts.some((p) => isArm(p) && p.arborId === to) ? b : a;
  // Everything on a thinner pipe reaches farther down, so its gears lie below.
  const below = design.parts.filter((p) => {
    const own = arborOf(design, p.arborId);
    return isGear(p) && !own.lying && sameSpot(own, axis) && own.diameter <= axis.diameter;
  }) as GearPart[];
  const floor = Math.max(floorOf(design), ...below.map((g) => g.at + g.width / 2));
  const at = tidy(floor + gap + width / 2);
  let next = raise(design, floor + 1e-6, tidy(width + gap));
  for (const [arborId, teeth, name] of [
    [from, fit.driver, names[0]],
    [to, fit.driven, names[1]],
  ] as const) {
    const settings = {
      ...{ type: 'spur' as const, teeth, module: fit.module, width, match: false },
      material: teeth <= PINION + 12 ? ('steel' as const) : ('brass' as const),
    };
    const shape = shapeGear(next, settings);
    const gear: GearPart = {
      ...shape,
      id: nextId(next, 'g'),
      name: name || gearName(next, shape),
      arborId,
      at,
    };
    gear.pressureAngle = STANDARD_PRESSURE_ANGLE;
    next = { ...next, parts: [...next.parts, gear] };
  }
  return next;
}

/** Cuts the gears for all arms that have none, and adds the slow shaft when the far planets need it. */
export function cutGears(given: Design): Made | null {
  const { design } = drawnNear(given, new Train(given));
  const train = new Train(design);
  const plan = planOf(design, train);
  if (!plan) return null;
  let next = design;
  let slow: string | null = null;
  if (plan.slow) {
    const made = addArbor(next, plan.slow, { name: 'Slow shaft', diameter: tidy(6 * sizeOf(design)) });
    next = made.design;
    slow = made.id;
  }
  for (const { from, arm, fit } of plan) {
    const [start, end] = [from ?? slow, arm?.arborId ?? slow];
    if (!start || !end) return null;
    const word = arm?.name ?? 'Slow shaft';
    next = putPair(next, start, end, fit, [`${word} drive`, `${word} wheel`]);
  }
  const first = plan.find((c) => c.arm)?.arm as PlanetPart;
  next = grounded(design, arranged(next, first.arborId));
  const faults = (d: Design) => reviewOf(d, new Train(d)).filter((i) => i.level === 'error').length;
  return faults(next) > faults(design) ? null : { design: next, id: first.id };
}

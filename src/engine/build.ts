import { arrange, closeGaps } from './arrange';
import { checkMachine } from './checks';
import { Clockwork } from './clockwork';
import { Drivetrain } from './drivetrain';
import {
  addGearOnShaft,
  addMeshingGear,
  attachBrake,
  attachMotor,
  finishFor,
  nextId,
  nextLabel,
  place,
  shaftOf,
  TEETH,
} from './edit';
import { type EscapementSpec, palletDistance } from './escapement';
import { STANDARD_PRESSURE_ANGLE, tipRadius } from './gear';
import { CLEARANCE, type Disc, discsOf, shaftRadius, shaftSpan } from './layout';
import {
  BRAKE,
  type ClockSpec,
  ESCAPE,
  type GearSpec,
  type Machine,
  type OscillatorSpec,
  type SourceSpec,
} from './machine';
import { centreDistance } from './meshing';

/** Building with whole assemblies: what drives a machine, what it drives, and the hands of a clock. */

export type Power = 'motor' | 'spring' | 'weight';
export type End = 'load' | 'balance' | 'pendulum';

const DEG = Math.PI / 180;
/** Lets a wheel turn a pinion this many times at most. More needs wheels too large for a clock. */
const MAX_STAGE = 12;

const SPRING: SourceSpec = { type: 'spring', turns: 4.5, torque: 0.012, fade: 0.55 };
const WEIGHT: SourceSpec = {
  type: 'weight',
  turns: 2.5,
  torque: 1.4 * 9.81 * 0.5 * 0.018,
  drumRadius: 18,
  drop: Math.PI * 18 * 2.5,
};
const LEVER: EscapementSpec & { layer: number } = {
  type: 'lever',
  teeth: 15,
  radius: 31,
  span: 2.5,
  axis: 60 * DEG,
  palletSwing: 10 * DEG,
  layer: 0,
};
const DEADBEAT: EscapementSpec & { layer: number } = {
  type: 'deadbeat',
  teeth: 30,
  radius: 24,
  span: 7.5,
  axis: 90 * DEG,
  palletSwing: 3 * DEG,
  layer: 0,
};
/** From the pivot of the lever to the staff of the balance, mm. */
const LEVER_REACH = 56;
const BALANCE: OscillatorSpec = {
  type: 'balance',
  hz: 2.5,
  x: 0,
  y: 0,
  radius: 60,
  layer: 1,
  swing: 295 * DEG,
  limit: 325 * DEG,
  lift: 50 * DEG,
  quality: 180,
};
const PENDULUM: OscillatorSpec = {
  type: 'pendulum',
  length: 248.3,
  bobRadius: 26,
  swing: 4.5 * DEG,
  limit: 7 * DEG,
  lift: 3 * DEG,
  quality: 900,
};

export const powerOf = (m: Machine): Power => m.clock?.source.type ?? 'motor';
export const endOf = (m: Machine): End => m.clock?.oscillator.type ?? 'load';

/** Turns of the escape wheel for each turn of the minute hand that keep time. */
export function neededTurns(clock: ClockSpec): number {
  const o = clock.oscillator;
  const hz =
    o.type === 'balance'
      ? o.hz
      : Math.sqrt(9.81 / (o.length / 1000)) / (2 * Math.PI) / (1 + o.swing ** 2 / 16);
  return (hz * 3600) / clock.escapement.teeth;
}

/** Shafts from the minute hand to the escape wheel, or null when one does not drive the other. */
function handPath(train: Drivetrain) {
  const { clock } = train.machine;
  const from = train.path.findIndex((s) => s.spec.id === clock?.hands.minute);
  return clock && train.reduction !== null && from >= 0 ? train.path.slice(from) : null;
}

/** Takes the hands away, with the four wheels behind them. */
function withoutHands(machine: Machine): Machine {
  const gears = machine.gears.filter((g) => !g.motion);
  const used = new Set([machine.motor.shaftId, machine.brake.shaftId, ...gears.map((g) => g.shaftId)]);
  const under = new Set(machine.gears.filter((g) => g.motion).map((g) => g.shaftId));
  return { ...machine, gears, shafts: machine.shafts.filter((s) => used.has(s.id) || !under.has(s.id)) };
}

/** Puts the hands on a shaft, with the wheels that slow the hour hand down twelve times. */
export function setHands(machine: Machine, shaftId: string): Machine {
  const bare = withoutHands(machine);
  const { clock } = bare;
  if (!clock || !bare.shafts.some((s) => s.id === shaftId)) return machine;
  const { x, y } = shaftOf(bare, shaftId);
  const motion = nextId(bare, 'm');
  const hour = 'hour';
  const wheel = (n: number, label: string, on: string, layer: number, teeth: number): GearSpec => ({
    id: `hand${n}`,
    label,
    shaftId: on,
    layer,
    teeth,
    module: 1.2,
    pressureAngle: STANDARD_PRESSURE_ANGLE,
    width: teeth < 20 ? 7 : 3.5,
    finish: teeth < 20 ? 'steel' : 'bronze',
    motion: true,
  });
  const layer = frontOf(bare) + 1;
  return refit({
    ...bare,
    shafts: [
      ...bare.shafts,
      { id: motion, x: x + 36 * Math.cos(2.6), y: y + 36 * Math.sin(2.6) },
      { id: hour, x, y },
    ],
    gears: [
      ...bare.gears,
      wheel(1, 'Cannon pinion', shaftId, layer, 15),
      wheel(2, 'Minute wheel', motion, layer, 45),
      wheel(3, 'Minute pinion', motion, layer + 1, 12),
      wheel(4, 'Hour wheel', hour, layer + 1, 48),
    ],
    clock: { ...clock, hands: { minute: shaftId, hour } },
  });
}

/** First layer that everything except the hands stays behind. */
function frontOf(machine: Machine): number {
  const discs = discsOf(machine);
  const motion = new Set(machine.gears.filter((g) => g.motion).map((g) => g.id));
  return Math.max(0, ...discs.filter((d) => !motion.has(d.partId)).map((d) => d.layer));
}

/** Swings the balance and its lever around the escape wheel. */
export function turnBalance(machine: Machine, degrees: number): Machine {
  const { clock } = machine;
  const o = clock?.oscillator;
  if (!clock || o?.type !== 'balance') return machine;
  const { x, y } = shaftOf(machine, machine.brake.shaftId);
  const axis = degrees * DEG;
  const reach = Math.hypot(o.x - x, o.y - y);
  return {
    ...machine,
    clock: {
      ...clock,
      escapement: { ...clock.escapement, axis },
      oscillator: { ...o, x: x + reach * Math.cos(axis), y: y + reach * Math.sin(axis) },
    },
  };
}

/** Turns the ends around when a train would run the wrong way for its new job. */
function facing(machine: Machine, speedsUp: boolean): Machine {
  const { reduction } = new Drivetrain(machine);
  if (reduction === null || Math.abs(reduction - 1) < 1e-9 || reduction < 1 === speedsUp) return machine;
  return {
    ...machine,
    motor: { ...machine.motor, shaftId: machine.brake.shaftId },
    brake: { ...machine.brake, shaftId: machine.motor.shaftId },
  };
}

function toClock(machine: Machine, source: SourceSpec, pendulum: boolean): Machine {
  const turned = facing(machine, true);
  const { path } = new Drivetrain(turned);
  const minute = (path[1] ?? path[0])?.spec.id ?? turned.motor.shaftId;
  const clock: ClockSpec = {
    style: pendulum ? 'wall' : 'pocket',
    scale: pendulum ? 1 : 0.1,
    pitch: 11,
    source,
    escapement: pendulum ? DEADBEAT : LEVER,
    // Matched to the train as soon as it is complete.
    driveTorque: 1,
    oscillator: pendulum ? PENDULUM : BALANCE,
    hands: { minute, hour: minute },
    dial: { outer: 0, inner: 0 },
  };
  const gears = turned.gears.map((g) => ({ ...g, width: Math.min(g.width, 8) }));
  return setHands({ ...turned, gears, clock }, minute);
}

function toGearbox(machine: Machine): Machine {
  const { clock: _, ...rest } = withoutHands(machine);
  const shafts = rest.shafts.map(({ id, x, y }) => ({ id, x, y }));
  const gears = rest.gears.map((g) => ({ ...g, width: Math.max(g.width, 10) }));
  const motor = { shaftId: rest.motor.shaftId, stallTorque: 1.2, noLoadRpm: 6000, rotorInertia: 4e-5 };
  const gearbox = { ...rest, shafts, gears, motor, brake: { ...rest.brake, inertia: 0.01 } };
  return facing(gearbox, false);
}

/** Why a machine cannot take a part, or null when it can. */
export const refusal = (machine: Machine, part: Power | End): string | null =>
  part !== 'motor' && part !== 'load' && machine.planetaries.length > 0
    ? 'Planetary stages do not fit in a clock yet. Remove them first.'
    : null;

/** Changes what drives the machine. A spring or weight makes it a clock, a motor makes it a gearbox. */
export function setPower(machine: Machine, power: Power, shaftId?: string): Machine {
  if (refusal(machine, power)) return machine;
  let now = machine;
  if (power === 'motor') now = machine.clock ? toGearbox(machine) : machine;
  else if (!machine.clock) now = toClock(machine, power === 'spring' ? SPRING : WEIGHT, power === 'weight');
  else if (machine.clock.source.type !== power) {
    now = { ...machine, clock: { ...machine.clock, source: power === 'spring' ? SPRING : WEIGHT } };
    // A weight needs room to sink, which only a clock on the wall has.
    if (power === 'weight') now = setEnd(now, 'pendulum');
  }
  return refit(shaftId ? attachMotor(now, shaftId) : now);
}

/** Changes what the machine drives: a load, or something that keeps time. */
export function setEnd(machine: Machine, end: End, shaftId?: string): Machine {
  if (refusal(machine, end)) return machine;
  let now = machine;
  if (end === 'load') now = machine.clock ? toGearbox(machine) : machine;
  else if (!machine.clock) now = toClock(machine, end === 'balance' ? SPRING : WEIGHT, end === 'pendulum');
  else if (machine.clock.oscillator.type !== end) {
    const balance = end === 'balance';
    now = {
      ...machine,
      clock: {
        ...machine.clock,
        style: balance ? 'pocket' : 'wall',
        scale: balance ? 0.1 : 1,
        source: balance && machine.clock.source.type === 'weight' ? SPRING : machine.clock.source,
        escapement: balance ? LEVER : DEADBEAT,
        oscillator: balance ? BALANCE : PENDULUM,
        rotor: undefined,
        dial: { outer: 0, inner: 0 },
      },
    };
  }
  return refit(shaftId ? attachBrake(now, shaftId) : now);
}

/**
 * Makes a clock whole again after a change to its wheels: finds a clear place for the escapement and the
 * balance, keeps the hands in the middle and in front, and cuts the dial and plate to size.
 */
export function refit(machine: Machine): Machine {
  if (!machine.clock) return machine;
  let now: Machine = { ...machine, clock: { ...machine.clock } };
  const has = (id: string | undefined) => now.shafts.some((s) => s.id === id);
  let { clock } = now as { clock: ClockSpec };
  if (!has(clock.hands.minute) || !has(clock.hands.hour)) {
    const { path } = new Drivetrain(now);
    const minute = (path[1] ?? path[0])?.spec.id;
    return minute ? setHands(now, minute) : machine;
  }

  // Shafts made for the old layout are cut again to fit the new one.
  if (faultsOf(now).length > 0) now = { ...now, shafts: now.shafts.map(({ id, x, y }) => ({ id, x, y })) };
  now = centred(now);
  clock = now.clock as ClockSpec;
  const { second } = clock.hands;
  if (second) {
    const at = has(second) ? Math.hypot(shaftOf(now, second).x, shaftOf(now, second).y) : -1;
    const fits = clock.style === 'pocket' ? at > 60 && at < clock.dial.inner - 36 : at >= 0 && at < 0.01;
    if (!fits)
      now = { ...now, clock: { ...clock, hands: { hour: clock.hands.hour, minute: clock.hands.minute } } };
  }
  now = placeEscapement(now);
  now = raiseHands(now);
  now = sizeDial(now);
  return matched(now);
}

const faultsOf = (machine: Machine) =>
  checkMachine(new Drivetrain(machine)).filter((i) => i.level === 'error' && i.parts.length > 0);

/** Moves everything so that the hands turn around the middle of the dial. */
function centred(machine: Machine): Machine {
  const clock = machine.clock as ClockSpec;
  const { x, y } = shaftOf(machine, clock.hands.minute);
  const hour = clock.hands.hour;
  const cannon = machine.gears.find((g) => g.motion && g.shaftId === clock.hands.minute);
  const wheel = machine.gears.find((g) => g.motion && g.layer === cannon?.layer && g !== cannon);
  const old = shaftOf(machine, hour);
  const o = clock.oscillator;
  return {
    ...machine,
    shafts: machine.shafts.map((s) => {
      // The wheels behind the hands follow the shaft that carries them.
      if (s.id === hour) return { ...s, x: 0, y: 0 };
      if (s.id === wheel?.shaftId) return { ...s, x: s.x - old.x, y: s.y - old.y };
      return { ...s, x: s.x - x, y: s.y - y };
    }),
    clock: { ...clock, oscillator: o.type === 'balance' ? { ...o, x: o.x - x, y: o.y - y } : o },
  };
}

/** The parts of the escapement as discs, for one place of it. */
function escapementDiscs(machine: Machine, clock: ClockSpec): Disc[] {
  const { x, y } = shaftOf(machine, machine.brake.shaftId);
  const e = clock.escapement;
  const reach = palletDistance(e);
  const o = clock.oscillator;
  const discs: Disc[] = [
    { partId: ESCAPE, shaftId: machine.brake.shaftId, x, y, layer: e.layer, radius: e.radius },
    {
      partId: 'lever',
      shaftId: 'lever',
      x: x + reach * Math.cos(e.axis),
      y: y + reach * Math.sin(e.axis),
      layer: e.layer,
      radius: e.radius * 0.55,
    },
  ];
  if (o.type === 'balance')
    discs.push({ partId: BRAKE, shaftId: 'balance', x: o.x, y: o.y, layer: o.layer, radius: o.radius + 3 });
  return discs;
}

function placeEscapement(machine: Machine): Machine {
  const clock = machine.clock as ClockSpec;
  const own = new Set([ESCAPE, BRAKE]);
  const others = discsOf(machine).filter((d) => !own.has(d.partId));
  const gears = others.filter((d) => !machine.gears.find((g) => g.id === d.partId)?.motion);
  const from = shaftOf(machine, machine.brake.shaftId);

  const room = (c: ClockSpec, among: Disc[]) => {
    const trial = { ...machine, clock: c };
    let least = Number.POSITIVE_INFINITY;
    for (const d of escapementDiscs(trial, c)) {
      for (const o of among) {
        if (o.layer !== d.layer) continue;
        const gap =
          o.shaftId === d.shaftId ? -d.radius : Math.hypot(o.x - d.x, o.y - d.y) - o.radius - d.radius;
        least = Math.min(least, gap - CLEARANCE);
      }
      for (const s of machine.shafts) {
        const span = shaftSpan(trial, s.id);
        if (s.id === d.shaftId || d.layer < span.from || d.layer > span.to) continue;
        least = Math.min(
          least,
          Math.hypot(s.x - d.x, s.y - d.y) - d.radius - shaftRadius(machine, s.id) - CLEARANCE,
        );
      }
    }
    return least;
  };
  const o = clock.oscillator;
  const attached =
    o.type === 'pendulum' ||
    Math.hypot(o.x - from.x, o.y - from.y) < palletDistance(clock.escapement) + LEVER_REACH + 1;
  if (attached && clock.dial.outer > 0 && room(clock, others) >= 0) return machine;

  let best: { clock: ClockSpec; score: number } | null = null;
  const top = Math.max(0, ...gears.map((d) => d.layer));
  const angles = o.type === 'balance' ? Array.from({ length: 36 }, (_, i) => i * 10 * DEG) : [90 * DEG];
  for (let layer = 0; layer <= top + 1; layer++) {
    for (const axis of angles) {
      const escapement = { ...clock.escapement, axis, layer };
      const reach = palletDistance(escapement) + LEVER_REACH;
      const trial: ClockSpec = {
        ...clock,
        escapement,
        oscillator:
          o.type === 'balance'
            ? {
                ...o,
                x: from.x + reach * Math.cos(axis),
                y: from.y + reach * Math.sin(axis),
                layer: layer + 1,
              }
            : o,
      };
      const free = room(trial, gears);
      const wide = Math.max(...escapementDiscs(machine, trial).map((d) => Math.hypot(d.x, d.y) + d.radius));
      const score = Math.min(0, free) * 50 - wide - layer * 8;
      if (!best || score > best.score) best = { clock: trial, score };
    }
  }
  return best ? { ...machine, clock: best.clock } : machine;
}

/** Keeps the wheels behind the hands clear of the movement. */
function raiseHands(machine: Machine): Machine {
  const motion = machine.gears.filter((g) => g.motion);
  if (motion.length === 0) return machine;
  const low = Math.min(...motion.map((g) => g.layer));
  const inWay = (step: number) => {
    const moved = lift(machine, step);
    const ids = new Set(motion.map((g) => g.id));
    return faultsOf(moved).some((i) => i.parts.some((p) => ids.has(p)));
  };
  const front = frontOf(machine) + 1 - low;
  // In a flat watch some of these wheels lie beside the balance. That is fine as long as nothing touches.
  if (Math.abs(front) <= 2 && !inWay(0)) return machine;
  return lift(machine, front);
}

const lift = (machine: Machine, step: number): Machine => ({
  ...machine,
  gears: machine.gears.map((g) => (g.motion ? { ...g, layer: g.layer + step } : g)),
});

function sizeDial(machine: Machine): Machine {
  const clock = machine.clock as ClockSpec;
  const { outer } = clock.dial;
  const reach = Math.max(...discsOf(machine).map((d) => Math.hypot(d.x, d.y) + d.radius)) + 9;
  if (outer >= reach && outer <= reach * 1.3) return machine;
  const size = Math.ceil(Math.max(110, reach));
  return { ...machine, clock: { ...clock, dial: { outer: size, inner: Math.round(size * 0.81) } } };
}

/** Matches the escapement to the train, so that a full wind gives the full swing. */
function matched(machine: Machine): Machine {
  const clock = machine.clock as ClockSpec;
  const train = new Drivetrain(machine);
  if (train.reduction === null) return machine;
  return { ...machine, clock: { ...clock, driveTorque: clock.source.torque / train.reflectedLoad(1) } };
}

/** Adds a pair of gears at the end of the train: slower and stronger in a gearbox, faster in a clock. */
export function addStage(machine: Machine): { machine: Machine; id: string } {
  const { clock } = machine;
  const last = machine.gears.filter((g) => g.shaftId === machine.brake.shaftId && !g.motion)[0];
  const [first, second] = clock ? [80, 10] : [20, 60];
  // In a gearbox every shaft runs from plate to plate, so the new one has to clear the last wheel.
  const end = shaftOf(machine, machine.brake.shaftId);
  const inLine = (d: Disc) => Math.hypot(d.x - end.x, d.y - end.y) < 0.01;
  const wheel = Math.max(
    0,
    ...discsOf(machine)
      .filter(inLine)
      .map((d) => d.radius),
  );
  // Placed on a layer of its own first, where it always fits. Then everything is laid out again.
  const layer =
    Math.max(-1, ...machine.gears.map((g) => g.layer), ...machine.planetaries.map((p) => p.layer)) + 1;
  const base: GearSpec = {
    id: nextId(machine, 'g'),
    label: nextLabel(machine),
    shaftId: machine.brake.shaftId,
    layer,
    teeth: first,
    module: last?.module ?? (clock ? 1.7 : 1.5),
    pressureAngle: STANDARD_PRESSURE_ANGLE,
    width: clock ? 4 : (last?.width ?? 16),
    finish: clock ? 'bronze' : 'steel',
  };
  if (clock) {
    // Finer towards the escapement, as in real clocks, and small enough to clear the shaft before it.
    const before = new Drivetrain(machine).shaft(base.shaftId).drivenBy?.via;
    const room = before && 'mesh' in before ? centreDistance(before.mesh.driver, before.mesh.driven) - 6 : 99;
    base.module = Math.max(0.5, Math.min(base.module * 0.88, room / (first / 2 + 1)));
    base.module = Math.floor(base.module * 20) / 20;
  }
  let teeth = second;
  if (!clock) {
    const clear = () => Math.ceil((2 * (wheel + 8)) / base.module) - first;
    while (clear() > 150 && base.module < 4) base.module += 0.5;
    teeth = Math.min(200, Math.max(second, clear()));
  }
  base.finish = finishFor(first);
  const on = { ...machine, gears: [...machine.gears, base] };
  const made = addMeshingGear(on, base.id, teeth);
  const gears = made.machine.gears.map((g) => (g.id === made.id && clock ? { ...g, width: 8 } : g));
  return { machine: tidy({ ...made.machine, gears }), id: made.id };
}

/** Lays the machine out afresh, so that nothing collides. */
export const tidy = (machine: Machine): Machine => refit(arrange(refit(machine)));

const errorsOf = (machine: Machine) =>
  checkMachine(new Drivetrain(machine)).filter((i) => i.level === 'error').length;

/**
 * Changes gears that no layout can fit. A driven gear gets enough teeth for its shaft to clear the wheels
 * beside the one that drives it, and a wheel that reaches back to the shaft before it gets fewer.
 */
function resize(machine: Machine): Machine {
  const train = new Drivetrain(machine);
  const wanted = new Map<string, number>();
  const discs = discsOf(machine);
  for (const node of train.shafts) {
    const via = node.drivenBy?.via;
    if (!node.drivenBy || !via || !('mesh' in via)) continue;
    const { driver, driven } = via.mesh;
    const span = shaftSpan(machine, node.spec.id);
    const beside = discs.filter(
      (d) =>
        d.shaftId === driver.shaftId && d.partId !== driver.id && d.layer >= span.from && d.layer <= span.to,
    );
    const reach = Math.max(0, ...beside.map((d) => d.radius)) + shaftRadius(machine, node.spec.id) + 2;
    const teeth = Math.ceil((2 * reach) / driver.module) - driver.teeth;
    if (teeth > driven.teeth && teeth <= TEETH.max) wanted.set(driven.id, teeth);

    const distance = ((driver.teeth + (wanted.get(driven.id) ?? driven.teeth)) * driver.module) / 2;
    const free = distance - shaftRadius(machine, driver.shaftId) - 2;
    for (const g of node.gears) {
      if (g.id !== driven.id && !g.motion && tipRadius(g) > free)
        wanted.set(g.id, Math.max(TEETH.min, Math.floor((2 * free) / g.module) - 2));
    }
  }
  const gears = machine.gears.map((g) => ({ ...g, teeth: wanted.get(g.id) ?? g.teeth }));
  return slide(train, { ...machine, gears });
}

/** Mends what can be mended without changing how the machine works, or returns null. */
export function repair(machine: Machine): Machine | null {
  let now = closeGaps(machine);
  const train = new Drivetrain(now);
  if (train.reduction === null) {
    // The end of the machine moves to the last shaft that turns.
    const turning = train.shafts.filter((s) => s.ratio !== 0 && !s.gears.some((g) => g.motion));
    const end = turning.at(-1);
    if (end) now = refit(attachBrake(now, end.spec.id));
  }
  // First with everything that meshes kept in mesh, then with only what is needed to drive every shaft.
  // Changing a gear is the last resort.
  const ways = [
    () => tidy(now),
    () => refit(arrange(refit(now), true)),
    () => tidy(resize(now)),
    () => refit(arrange(refit(resize(now)), true)),
  ];
  let best = machine;
  for (const way of ways) {
    const next = way();
    if (errorsOf(next) < errorsOf(best)) best = next;
    if (errorsOf(best) === 0) break;
  }
  return best === machine ? null : best;
}

/** What the wheels between the minute hand and the escapement need before a clock can keep time. */
export function timing(train: Drivetrain): { missing: number; off: number; between: boolean } | null {
  const { clock } = train.machine;
  if (!clock) return null;
  const path = handPath(train);
  const stages = Math.ceil(Math.log(neededTurns(clock)) / Math.log(MAX_STAGE));
  return {
    missing: path ? Math.max(0, stages - (path.length - 1)) : 0,
    off: new Clockwork(train).read().gain,
    between: path !== null,
  };
}

/**
 * Chooses tooth counts between the minute hand and the escape wheel that make the hands turn at the right
 * speed. Returns null when there are too few stages for it.
 */
export function keepTime(machine: Machine): Machine | null {
  const { clock } = machine;
  if (!clock) return null;
  const train = new Drivetrain(machine);
  const path = handPath(train);
  const meshes = (path ?? []).slice(1).flatMap((s) => {
    const via = s.drivenBy?.via;
    return via && 'mesh' in via ? [via.mesh] : [];
  });
  if (!path || meshes.length === 0 || meshes.length !== path.length - 1) return null;
  const needed = neededTurns(clock);
  const each = needed ** (1 / meshes.length);
  if (each > MAX_STAGE + 0.5) return null;

  // Leaves few enough to try every combination, and enough of them to find an exact one.
  const leaves = each > 6 ? [8, 10, 12] : [10, 12, 15];
  let best: { teeth: [number, number][]; cost: number } | null = null;
  const choose = (left: number, rest: number, chosen: [number, number][], cost: number) => {
    if (best && cost >= best.cost) return;
    for (const pinion of leaves) {
      if (left === 1) {
        const wheel = Math.round(rest * pinion);
        if (wheel < 24 || wheel > 160) continue;
        const error = Math.abs(wheel / pinion / rest - 1);
        const total = cost + Math.abs(Math.log(wheel / pinion / each)) + error * 1e5;
        if (!best || total < best.cost) best = { teeth: [...chosen, [wheel, pinion]], cost: total };
        continue;
      }
      const middle = Math.round(each * pinion);
      for (let wheel = Math.max(24, middle - 24); wheel <= middle + 24; wheel++) {
        const step = wheel / pinion;
        choose(left - 1, rest / step, [...chosen, [wheel, pinion]], cost + Math.abs(Math.log(step / each)));
      }
    }
  };
  // With many stages the first ones take an even share, which leaves three to search.
  const even = Math.max(0, meshes.length - 3);
  const start: [number, number][] = Array.from({ length: even }, () => [Math.round(each * 10), 10]);
  const done = start.reduce((r, [w, p]) => (r * w) / p, 1);
  choose(meshes.length - even, needed / done, start, 0);
  if (!best) return null;

  const { teeth } = best as { teeth: [number, number][] };
  const cut = new Map<string, { teeth: number; module: number }>();
  const into = path[0]?.drivenBy?.via;
  let before =
    into && 'mesh' in into ? centreDistance(into.mesh.driver, into.mesh.driven) : Number.POSITIVE_INFINITY;
  meshes.forEach((m, i) => {
    const [wheel, pinion] = teeth[i] as [number, number];
    // Finer teeth where a wheel would otherwise reach the shaft before it.
    const fits = Math.floor(((2 * (before - 6)) / (wheel + 2)) * 20) / 20;
    const module = Math.max(0.3, Math.min(m.driver.module, fits));
    before = ((wheel + pinion) * module) / 2;
    cut.set(m.driver.id, { teeth: wheel, module });
    cut.set(m.driven.id, { teeth: pinion, module });
  });
  const gears = machine.gears.map((g) => {
    const as = cut.get(g.id);
    return as ? { ...g, ...as, finish: finishFor(as.teeth) } : g;
  });
  const slid = slide(train, { ...machine, gears });
  const tuned = [tidy(slid), refit(arrange(refit(slid), true))].find((m) => errorsOf(m) === 0);
  return tuned ? exact(tuned) : null;
}

/** A pendulum can always be cut to the length that suits its wheels. */
function exact(machine: Machine): Machine {
  const clock = machine.clock as ClockSpec;
  const path = handPath(new Drivetrain(machine));
  const o = clock.oscillator;
  const [first, last] = [path?.[0], path?.at(-1)];
  if (o.type !== 'pendulum' || !first || !last) return machine;
  const turns = Math.abs(last.ratio / first.ratio);
  const length = o.length * (neededTurns(clock) / turns) ** 2;
  return { ...machine, clock: { ...clock, oscillator: { ...o, length } } };
}

/** Moves driven shafts to the meshing distance of their new gears, in the direction they were. */
function slide(before: Drivetrain, after: Machine): Machine {
  const gears = new Map(after.gears.map((g) => [g.id, g]));
  const moved = new Map<string, { x: number; y: number }>();
  const settle = (node: (typeof before.shafts)[number]): { x: number; y: number } => {
    const known = moved.get(node.spec.id);
    if (known) return known;
    const { x, y } = node.spec;
    let at = { x, y };
    const link = node.drivenBy;
    if (link && 'mesh' in link.via) {
      const from = settle(link.from);
      const { mesh } = link.via;
      const [a, b] = [gears.get(mesh.driver.id), gears.get(mesh.driven.id)];
      if (a && b) {
        const distance = (a.teeth * a.module + b.teeth * b.module) / 2;
        at = {
          x: from.x + distance * Math.cos(mesh.direction),
          y: from.y + distance * Math.sin(mesh.direction),
        };
      }
    }
    moved.set(node.spec.id, at);
    return at;
  };
  for (const node of before.shafts) settle(node);
  return place(after, moved);
}

/** Where a gear from the tray would go. */
export type Spot =
  | { on: 'mesh'; gearId: string; x: number; y: number; layer: number; module: number }
  | { on: 'shaft'; shaftId: string; x: number; y: number; layer: number; module: number }
  | { on: 'bench'; x: number; y: number; layer: number; module: number };

/** Finds what a gear held at a point belongs to: a shaft it covers, a gear it can mesh with, or nothing. */
export function spotFor(
  machine: Machine,
  teeth: number,
  /** Where the pointer meets the plane of a layer, mm. */
  at: (layer: number) => { x: number; y: number },
  reach: number,
): Spot {
  let best: { spot: Spot; score: number } | null = null;
  const offer = (spot: Spot, score: number) => {
    if (!best || score < best.score) best = { spot, score };
  };
  for (const g of machine.gears) {
    if (g.motion) continue;
    const s = shaftOf(machine, g.shaftId);
    const p = at(g.layer);
    const away = Math.hypot(p.x - s.x, p.y - s.y);
    const pitch = (g.teeth * g.module) / 2;
    const distance = pitch + (teeth * g.module) / 2;
    if (away < Math.max(10, pitch * 0.45)) {
      const made = addGearOnShaft(machine, g.shaftId, teeth);
      const gear = made?.machine.gears.find((o) => o.id === made.id);
      if (gear)
        offer(
          { on: 'shaft', shaftId: g.shaftId, x: s.x, y: s.y, layer: gear.layer, module: gear.module },
          away * 0.3,
        );
    }
    const gap = Math.abs(away - distance);
    // Held over a gear, it rolls out to the edge. Held outside, it is pulled in from close by.
    if (gap < reach || (away < distance && away > pitch * 0.45)) {
      const a = Math.atan2(p.y - s.y, p.x - s.x);
      offer(
        {
          on: 'mesh',
          gearId: g.id,
          x: s.x + distance * Math.cos(a),
          y: s.y + distance * Math.sin(a),
          layer: g.layer,
          module: g.module,
        },
        5 + gap,
      );
    }
  }
  const found = best as { spot: Spot; score: number } | null;
  if (found) return found.spot;
  const sample = machine.gears.find((g) => !g.motion);
  return { on: 'bench', ...at(0), layer: 0, module: sample?.module ?? 1.5 };
}

export function addGearAt(machine: Machine, teeth: number, spot: Spot): { machine: Machine; id: string } {
  if (spot.on === 'shaft') {
    const made = addGearOnShaft(machine, spot.shaftId, teeth);
    if (made) return { ...made, machine: refit(made.machine) };
  }
  const mate = spot.on === 'mesh' ? machine.gears.find((g) => g.id === spot.gearId) : machine.gears[0];
  const shaftId = nextId(machine, 's');
  const id = nextId(machine, 'g');
  const gear: GearSpec = {
    id,
    label: nextLabel(machine),
    shaftId,
    layer: spot.layer,
    teeth,
    module: spot.module,
    pressureAngle: mate?.pressureAngle ?? STANDARD_PRESSURE_ANGLE,
    width: mate?.width ?? 16,
    finish: teeth <= 25 ? 'steel' : 'bronze',
  };
  const { x, y } = spot;
  const added: Machine = {
    ...machine,
    shafts: [...machine.shafts, { id: shaftId, x, y }],
    gears: [...machine.gears, gear],
  };
  // Whatever hangs on the end of the train moves on to the new last gear.
  const follows = spot.on === 'mesh' && mate?.shaftId === machine.brake.shaftId;
  return { machine: refit(follows ? attachBrake(added, shaftId) : added), id };
}

/** Whether a gear at a spot would hit something. */
export function blocked(machine: Machine, teeth: number, spot: Spot): boolean {
  if (spot.on === 'shaft') return false;
  const radius = tipRadius({ teeth, module: spot.module, pressureAngle: STANDARD_PRESSURE_ANGLE });
  const own = new Set<string>([ESCAPE, BRAKE]);
  return discsOf(machine).some(
    (d) =>
      d.layer === spot.layer &&
      !own.has(d.partId) &&
      !(spot.on === 'mesh' && d.partId === spot.gearId) &&
      Math.hypot(d.x - spot.x, d.y - spot.y) < d.radius + radius,
  );
}

const oneGear = (teeth: number, module: number): Machine => ({
  name: 'My gearbox',
  shafts: [{ id: 's1', x: 0, y: 0 }],
  gears: [
    {
      id: 'g1',
      label: 'Gear 1',
      shaftId: 's1',
      layer: 0,
      teeth,
      module,
      pressureAngle: STANDARD_PRESSURE_ANGLE,
      width: 16,
      finish: teeth <= 25 ? 'steel' : 'bronze',
    },
  ],
  planetaries: [],
  motor: { shaftId: 's1', stallTorque: 1.2, noLoadRpm: 6000, rotorInertia: 4e-5, side: 'back' },
  brake: { shaftId: 's1', inertia: 0.01, side: 'back' },
});

/** The least that can be built on: one driven gear, or a spring that already ticks. */
export function blank(kind: 'gearbox' | 'watch' | 'clock'): Machine {
  if (kind === 'gearbox') return oneGear(20, 3);
  const barrel = oneGear(kind === 'watch' ? 80 : 96, kind === 'watch' ? 1.7 : 1);
  const { machine } = addMeshingGear(barrel, 'g1', kind === 'watch' ? 10 : 8);
  const named = { ...machine, name: kind === 'watch' ? 'My watch' : 'My clock' };
  return setPower(named, kind === 'watch' ? 'spring' : 'weight');
}

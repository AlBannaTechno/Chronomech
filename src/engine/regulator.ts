import type { Design, EscapementPart, HandPart, SpringPart, WeightPart } from './design';
import type { Flow } from './dynamics';
import { beatAngle, type EscapementSpec, palletDistance, wheelAdvance, wheelAngle } from './escapement';
import type { Train } from './train';

const DAY = 86400;
const DEG = Math.PI / 180;
export const GRAVITY = 9.81;
/** The swing has to carry this much past the lift to unlock the next tooth. */
const MARGIN = 1.04;
/**
 * How each kind of escapement behaves: the angle in which it pushes, the share of the wheel's energy that
 * reaches the swing, how freely the swing runs, and how far it can go.
 */
const ACTION = {
  lever: { lift: 50 * DEG, gain: 0.33, quality: 170, limit: 330 * DEG, pallets: 10 * DEG },
  deadbeat: { lift: 3 * DEG, gain: 0.5, quality: 900, limit: 8 * DEG, pallets: 3 * DEG },
};
const BRASS = 8400;
export const ACTION_LIFT = { lever: ACTION.lever.lift, deadbeat: ACTION.deadbeat.lift };

export const HAND_PERIOD = { hour: 43200, minute: 3600, second: 60, day: 86400 } as const;

export function escapementSpec(e: EscapementPart): EscapementSpec {
  return {
    type: e.type,
    teeth: e.teeth,
    radius: e.radius,
    // A sixth of the teeth for a lever, a quarter for an anchor, and always a half more.
    span: Math.max(1, Math.round(e.teeth / (e.type === 'lever' ? 6 : 4) - 0.5)) + 0.5,
    axis: e.direction * DEG,
    palletSwing: ACTION[e.type].pallets,
  };
}

/** Pivots of the lever and the balance, counted from the escape wheel. */
export function escapementPoints(e: EscapementPart) {
  const spec = escapementSpec(e);
  const d = palletDistance(spec);
  const lever = { x: d * Math.cos(spec.axis), y: d * Math.sin(spec.axis) };
  if (e.type === 'deadbeat') return { lever, balance: lever };
  const reach = e.radius * 1.8;
  const b = e.balanceDirection * DEG;
  return { lever, balance: { x: lever.x + reach * Math.cos(b), y: lever.y + reach * Math.sin(b) } };
}

/** Turns of the escape wheel for one of its arbor. More than one when it rolls around in a cage. */
export const rolling = (e: EscapementPart) => (e.fixedTeeth ? e.fixedTeeth / (e.rollTeeth ?? 8) : 1);
/** Share of the torque that gets through where the pinion rolls on the fixed wheel. */
const ROLLS = 0.95;

/** Sizes of the cage of a tourbillon, mm. Heights are those of the design. */
export function cageOf(e: EscapementPart) {
  if (!e.fixedTeeth) return null;
  const { lever, balance } = escapementPoints(e);
  const from = Math.hypot(balance.x, balance.y);
  const roll = e.rollTeeth ?? 8;
  const u = e.width;
  const rim = balanceRim(e.balanceRadius).height / 2;
  const high = e.balanceAt + rim + 3.2 * u;
  return {
    /** From the middle to the escape wheel and the lever, which stand still in the cage. */
    ...{ wheel: { x: -balance.x, y: -balance.y }, lever: { x: lever.x - balance.x, y: lever.y - balance.y } },
    ...{ module: (2 * from) / (e.fixedTeeth + roll), roll },
    radius: Math.max(from + e.radius, e.balanceRadius * 1.04) + 1.6 * u,
    /** Middle of the fixed wheel, the floor of the cage, and the whole of it. */
    ...{ fixed: e.at - 3.2 * u, low: e.at - 3.8 * u, floor: e.at - 1.2 * u, high, under: 3.8 * u },
  };
}

/** Rim of the balance, from its radius: width and height, mm. */
export const balanceRim = (radius: number) => ({ width: 0.12 * radius, height: 0.16 * radius });

/** Energy of a swing of one radian, J. */
function stiffness(e: EscapementPart): number {
  if (e.type === 'deadbeat') {
    const mass = Math.PI * (e.bob / 1000) ** 2 * (0.55 * e.bob * 1e-3) * BRASS;
    return 0.5 * mass * GRAVITY * (e.pendulum / 1000);
  }
  const { width, height } = balanceRim(e.balanceRadius);
  const middle = (e.balanceRadius - width / 2) / 1000;
  const inertia = 2 * Math.PI * middle * width * height * 1e-6 * BRASS * middle ** 2;
  return 0.5 * inertia * (2 * Math.PI * e.hz) ** 2;
}

/** Swings there and back each second. A pendulum's come from its length, and a wide swing takes longer. */
export function rateOf(e: EscapementPart, swing = 0): number {
  if (e.type === 'lever') return e.hz;
  return 1 / (2 * Math.PI * Math.sqrt(e.pendulum / 1000 / GRAVITY) * (1 + swing ** 2 / 16));
}

export type Store = SpringPart | WeightPart;
export const storeTurns = (s: Store) => (s.kind === 'spring' ? s.turns : s.drop / (2 * Math.PI * s.drum));
/** Torque, N·m, with a share of the wind left. A weight pulls the same to the end. */
export const storeTorque = (s: Store, left: number) =>
  s.kind === 'spring' ? s.torque * (s.fade + (1 - s.fade) * left) : (s.mass * GRAVITY * s.drum) / 1000;

/** What the source gives and the escapement makes of it. */
export function swingFor(e: EscapementPart, torqueAtWheel: number): number {
  const { gain, quality, limit } = ACTION[e.type];
  const perBeat = Math.max(0, torqueAtWheel) * beatAngle(escapementSpec(e)) * gain;
  return Math.min(limit, Math.sqrt((perBeat * quality) / Math.PI / stiffness(e)));
}

/** Past this swing the balance comes round far enough to hit the lever from behind. */
export const tooFar = (e: EscapementPart, swing: number) => swing >= ACTION[e.type].limit * 0.999;
export const canRun = (e: EscapementPart, swing: number) => swing * 2 > ACTION[e.type].lift * MARGIN;

export interface ClockReading {
  /** Swing to each side of the middle, degrees. */
  amplitude: number;
  /** Share of the wind that is left, and the time until it stops, seconds. */
  reserve: number;
  remaining: number;
  beatsPerHour: number;
  torque: number;
  running: boolean;
}

/** Torque a barrel gives now. */
const pull = ({ store, wound }: { store: Store; wound: number }) =>
  wound <= 0 ? 0 : storeTorque(store, wound / storeTurns(store));

/** The springs and weights that drive an arbor. */
export const storesOf = (train: Train, arborId: string): Store[] =>
  (train.mechanism(arborId)?.sources ?? []).filter(
    (p): p is Store => p.kind === 'spring' || p.kind === 'weight',
  );

/** The escapement that decides the speed of an arbor. */
export const escapementFor = (design: Design, train: Train, arborId: string) =>
  design.parts.find(
    (p): p is EscapementPart =>
      p.kind === 'escapement' &&
      train.ratio(p.arborId) !== 0 &&
      train.mechanism(p.arborId) === train.mechanism(arborId),
  );

/**
 * Lets a spring or weight down one beat at a time. The balance or pendulum swings freely and releases one
 * tooth with each pass, and each push gives back what the swing has lost.
 */
export class Regulator {
  /** Passes through the middle, with the fraction on the way to the next. Starts at a turning point. */
  private swings = 0.5;
  /** Swings that let no tooth go. Even, because each pallet waits for its own side. */
  private missed = 0;
  private swing: number;
  private alive = true;
  private readonly spec: EscapementSpec;
  /** Each with the turns it has left, its turns for each of the driving arbor, and its share at the wheel. */
  private readonly barrels: { store: Store; wound: number; turns: number; gain: number }[];
  /** What goes through the train for 1 N·m at the escape wheel. */
  private readonly flow: Flow | null;
  private readonly ratio: number;

  constructor(
    private readonly train: Train,
    private readonly escapement: EscapementPart,
    /** All springs and weights that drive it. */
    stores: readonly Store[],
  ) {
    const { arborId } = escapement;
    this.spec = escapementSpec(escapement);
    this.ratio = train.ratio(arborId);
    this.barrels = stores.map((store) => ({
      ...{ store, wound: storeTurns(store), turns: Math.abs(train.ratio(store.arborId)) },
      gain: throughCage(escapement) / train.perTorque(arborId, store.arborId),
    }));
    this.flow = train.carry([{ arborId, torque: 1 }], train.mechanism(arborId)?.root.id);
    this.swing = this.steady();
  }

  get turning(): 1 | -1 {
    return this.train.way(this.escapement.arborId);
  }

  /** Angle of the balance or pendulum, radians. */
  get oscillator(): number {
    const angle = this.swing * Math.sin(Math.PI * this.swings);
    return this.spec.type === 'deadbeat' ? -angle : angle;
  }

  get released(): number {
    return Math.round(this.swings) - 1 + (this.alive ? wheelAdvance(this.beatProgress) : 0) - this.missed;
  }

  private get beatProgress(): number {
    const forward = Math.round(this.swings) % 2 === 0 ? 1 : -1;
    const angle = this.swing * Math.sin(Math.PI * this.swings);
    const { lift } = ACTION[this.spec.type];
    return Math.min(1, Math.max(0, (angle * forward + lift / 2) / lift));
  }

  /** Angle of the lever, or of the anchor that swings with the pendulum. */
  get pallets(): number {
    if (this.spec.type === 'deadbeat') return this.oscillator;
    const side = (Math.round(this.swings) - this.missed) % 2 === 0 ? 1 : -1;
    return (side * this.spec.palletSwing * (1 - 2 * (this.alive ? this.beatProgress : 0))) / 2;
  }

  get escapeWheel(): number {
    return wheelAngle(this.spec, this.released, this.turning);
  }

  /** Torque that reaches the escape wheel. */
  private get torque() {
    return this.barrels.reduce((sum, b) => sum + pull(b) * b.gain, 0);
  }

  private steady(): number {
    return this.ratio === 0 ? 0 : swingFor(this.escapement, this.torque);
  }

  /** Turns that a spring or weight has left. */
  woundOf(id: string): number | undefined {
    return this.barrels.find((b) => b.store.id === id)?.wound;
  }

  /** Turns of the escape wheel for one of the driving arbor. */
  private get perTurn() {
    return Math.abs(this.ratio) * rolling(this.escapement) || 1;
  }

  /** Winds one of them by some turns, as far as it goes. Returns the turns that it took. */
  windBy(id: string, turns: number): number {
    const b = this.barrels.find((x) => x.store.id === id);
    if (!b) return 0;
    const taken = Math.min(turns, storeTurns(b.store) - b.wound);
    b.wound += taken;
    if (!this.alive && taken > 0) this.swing = Math.max(this.swing, ACTION[this.spec.type].lift * 0.75);
    return taken;
  }

  /** Goes on with what was left of each spring and weight. */
  adopt(woundOf: (id: string) => number | undefined) {
    for (const b of this.barrels) b.wound = Math.min(b.wound, woundOf(b.store.id) ?? b.wound);
  }

  wind() {
    for (const b of this.barrels) b.wound = storeTurns(b.store);
    // Winding always jolts the movement a little, enough to set it going again.
    if (!this.alive) this.swing = Math.max(this.swing, ACTION[this.spec.type].lift * 0.75);
  }

  /** Returns how far the driving arbor turned, radians, always positive. */
  step(dt: number): number {
    const hz = rateOf(this.escapement, this.swing);
    const target = this.alive ? this.steady() : 0;
    const settle = ACTION[this.spec.type].quality / (Math.PI * hz);
    this.swing = target + (this.swing - target) * Math.exp(-dt / settle);

    const before = this.released;
    const from = Math.round(this.swings);
    this.swings += 2 * hz * dt;
    const passed = Math.round(this.swings) - from;
    const able = canRun(this.escapement, this.swing) && this.ratio !== 0;
    if (this.alive && !able) {
      this.alive = false;
      // Finish the beat in progress, then stand still.
      this.missed = Math.round(this.swings) - 1 - Math.round(before);
    } else if (!this.alive) {
      this.missed += passed;
      if (able && this.torque > 0 && this.missed % 2 === 0 && this.beatProgress === 0) this.alive = true;
    }
    const advanced = Math.max(0, this.released - before);
    const turned = (advanced * beatAngle(this.spec)) / this.perTurn;
    for (const b of this.barrels) b.wound = Math.max(0, b.wound - (turned * b.turns) / (2 * Math.PI));
    return turned;
  }

  read(): ClockReading {
    const beatsPerHour = rateOf(this.escapement, this.swing) * 7200;
    const turnsLeft = Math.max(0, ...this.barrels.map((b) => b.wound / (b.turns || 1)));
    const beats = turnsLeft * 2 * this.spec.teeth * Math.abs(this.ratio) * rolling(this.escapement);
    const speed = ((beatsPerHour / 3600) * beatAngle(this.spec)) / this.perTurn;
    const home = this.train.mechanism(this.escapement.arborId);
    if (home && this.flow) {
      const pulled = this.torque / throughCage(this.escapement);
      this.train.note(home, this.flow, this.alive ? speed * home.lead : 0, pulled);
    }
    const [first] = this.barrels;
    return {
      amplitude: (this.swing * 180) / Math.PI,
      reserve: Math.max(0, ...this.barrels.map((b) => b.wound / storeTurns(b.store))),
      remaining: (beats / beatsPerHour) * 3600,
      beatsPerHour,
      torque: first ? pull(first) : 0,
      running: this.alive,
    };
  }
}

/** Torque at the escape wheel for 1 N·m at its arbor. */
const throughCage = (e: EscapementPart) => (e.fixedTeeth ? ROLLS / rolling(e) : 1);

/** Torque at the escape wheel on a full wind, or at its arbor, which differs in a tourbillon. */
export function fullPull(train: Train, e: EscapementPart, arbor = false): number {
  if (train.ratio(e.arborId) === 0) return 0;
  const atArbor = storesOf(train, e.arborId).reduce(
    (sum, s) => sum + storeTorque(s, 1) / (train.perTorque(e.arborId, s.arborId) || 1 / 0),
    0,
  );
  return arbor ? atArbor : atArbor * throughCage(e);
}

/** Swing on a full wind. */
export const usualSwing = (train: Train, e: EscapementPart) => swingFor(e, fullPull(train, e));

/** Seconds one turn of an arbor takes in a clock, by its escapement. Null when it is not connected. */
export function periodOf(design: Design, train: Train, arborId: string): number | null {
  const e = escapementFor(design, train, arborId);
  if (!e) return null;
  const [own, wheel] = [train.ratio(arborId), train.ratio(e.arborId)];
  if (own === 0 || wheel === 0) return null;
  return ((e.teeth * rolling(e)) / rateOf(e, usualSwing(train, e))) * Math.abs(wheel / own);
}

/** Seconds a day that a hand gains. */
export function gainOf(design: Design, train: Train, hand: HandPart): number | null {
  const period = periodOf(design, train, hand.arborId);
  return period === null ? null : (HAND_PERIOD[hand.shows] / period - 1) * DAY;
}

/**
 * The way the first source has to turn so that the hands go clockwise. A barrel can be wound either way, so
 * the hands decide. `at` is any body of the train that is meant.
 */
export function senseOf(design: Design, train: Train, at = train.root?.id ?? ''): 1 | -1 {
  const home = train.mechanism(at);
  const hands = design.parts.filter(
    (p): p is HandPart => p.kind === 'hand' && home !== undefined && train.mechanism(p.arborId) === home,
  );
  const lead = hands.find((h) => h.shows === 'minute') ?? hands[0];
  if (!lead) return 1;
  const clockwise = lead.faces === 'up' ? -1 : 1;
  return train.ratio(lead.arborId) * clockwise < 0 ? -1 : 1;
}

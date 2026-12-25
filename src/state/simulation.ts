import { type Design, find, type HandPart, type Part, type RotorPart } from '../engine/design';
import { specOf } from '../engine/parts';
import { ROTOR_RATIO } from '../engine/parts/rotor';
import { AT_START, type Now, SET_AT } from '../engine/parts/types';
import { escapementFor, HAND_PERIOD, Regulator, storesOf, storeTurns } from '../engine/regulator';
import { type Mechanism, Train } from '../engine/train';
import { strikeNote, tick } from '../scene/sound';
import { Acts } from './acts';
import { analyse } from './analysis';
import { useStore } from './store';

const TAU = Math.PI * 2;
const STEP = 1 / 240;
/** Without a source, the train is turned by hand: one turn in this many seconds. */
const BY_HAND = 12;

/** A mechanism that an escapement lets down. */
interface Clock {
  id: string;
  mechanism: Mechanism;
  regulator: Regulator;
  deadbeat: boolean;
  beat: number;
}

/** Runs a design. The drawings and the 3D view only ask it for angles. */
export class Simulation {
  private design: Design | null = null;
  private train: Train | null = null;
  private clocks: Clock[] = [];
  private debt = 0;
  /** Where the hands stood at the start, seconds after twelve. */
  private sinceReading = 0;
  private last = 0;
  private readonly watchers = new Set<() => void>();
  private windRequest = false;
  /** Turns that are still to be wound into a mainspring, and how far its ratchet has come, by its id. */
  private readonly winding = new Map<string, { due: number; done: number; nudge: number }>();
  /** Time that the watch has been moved about on the wrist, seconds. */
  private worn = 0;
  /** How much faster than usual a train without a source is turned. */
  private byHand = 1;
  /** Stopwatches, alarms and striking works, with what they remember. */
  private readonly acts = new Acts((note) => {
    if (this === simulation && useStore.getState().sound) strikeNote(note, this.design?.kind === 'watch');
  });

  /** Calls back after every step, while anything moves. */
  watch(callback: () => void): () => void {
    this.watchers.add(callback);
    callback();
    return () => this.watchers.delete(callback);
  }

  wind() {
    this.windRequest = true;
  }

  private ratchet(spring: string) {
    const r = this.winding.get(spring) ?? { due: 0, done: 0, nudge: 0 };
    this.winding.set(spring, r);
    return r;
  }

  /** Winds a mainspring by one turn, as the crown does. */
  windUp(arborId: string) {
    const spring = this.design?.parts.find((p) => p.kind === 'spring' && p.arborId === arborId);
    if (spring) this.ratchet(spring.id).due += 1;
  }

  private keepWound(dt: number, pace: number) {
    const { design } = this;
    if (!design) return;
    const give = (id: string, turns: number) =>
      this.clocks.reduce((sum, c) => sum + c.regulator.windBy(id, turns), 0);
    for (const [id, r] of this.winding) {
      r.nudge = Math.max(0, r.nudge - dt * 3);
      if (r.due <= 0) continue;
      const turns = Math.min(r.due, dt * 0.9);
      const taken = give(id, turns);
      r.done += taken;
      r.due -= turns;
      // Fully wound, the crown only gives a little and springs back.
      if (taken < turns * 0.5) Object.assign(r, { due: 0, nudge: 1 });
    }
    const rotor = design.parts.find((p): p is RotorPart => p.kind === 'rotor' && p.worn);
    const spring = find(design, 'spring');
    if (!rotor || !spring) return;
    this.worn += dt * Math.min(1, pace);
    this.ratchet(spring.id).done += give(spring.id, (rotor.perDay / ROTOR_RATIO) * ((dt * pace) / 86400));
  }

  private now(part: Part): Now {
    const { design } = this;
    if (!design) return AT_START;
    const memory = this.acts.memoryOf(part.id);
    const own = design.parts.find((p) => p.kind === 'spring' && p.arborId === part.arborId);
    const store = own ?? find(design, 'spring') ?? find(design, 'weight');
    const winding = store && this.winding.get(store.id);
    const turns = store && this.woundOf(store.id);
    const t = this.worn;
    const clockwise = 'faces' in part ? this.turned(part.arborId) * (part.faces === 'up' ? -1 : 1) : 0;
    return {
      days: SET_AT / 86400 + ('per' in part ? clockwise / (TAU * part.per) : 0),
      left: store && turns !== undefined && 'arborId' in store ? turns / storeTurns(store as never) : 1,
      wound: winding ? TAU * (winding.done + 0.02 * Math.sin(Math.PI * winding.nudge)) : 0,
      // As an arm moves: slow turns with quick ones on top, never twice the same.
      swing: AT_START.swing + 1.7 * Math.sin(0.83 * t) + 1.1 * Math.sin(1.71 * t) + 2.2 * Math.sin(0.29 * t),
      ...{ memory, turned: clockwise, design },
    };
  }

  /** Angles of what moves inside a part, by name. */
  motion(part: Part): Record<string, number> {
    return specOf(part).motions?.(part, this.now(part)) ?? {};
  }
  motionOf(id: string): Record<string, number> {
    const part = this.design?.parts.find((p) => p.id === id);
    return part ? this.motion(part) : {};
  }

  /** Presses a button of a part, such as the one that starts a stopwatch. */
  push(id: string, key: string) {
    const part = this.design?.parts.find((p) => p.id === id);
    if (!part || !this.design) return;
    this.acts.push(this.design, part, (p) => this.now(p), key);
    for (const w of this.watchers) w();
    if (this === simulation) this.publish();
  }
  memoryOf(id: string) {
    return this.acts.memoryOf(id) ?? {};
  }
  /** Buttons of a part and what it shows, as things are right now. */
  actsOf(id: string) {
    const part = this.design?.parts.find((p) => p.id === id);
    const act = part && specOf(part).act;
    if (!part || !act) return { buttons: [], reads: [] };
    const now = this.now(part);
    return { buttons: act.buttons?.(part, now.memory ?? {}) ?? [], reads: act.reads?.(part, now) ?? [] };
  }

  private load(design: Design, fresh: boolean) {
    if (fresh) {
      this.acts.clear();
      this.winding.clear();
      this.worn = 0;
    }
    const before = this.train;
    const left = (id: string) => (fresh ? undefined : this.woundOf(id));
    this.design = design;
    // A train of its own, because running it writes to it.
    const train = new Train(design);
    this.train = train;
    if (before && !fresh) train.adopt(before);
    const clocks = train.mechanisms.flatMap((mechanism): Clock[] => {
      const e = escapementFor(design, train, mechanism.root.id);
      const stores = storesOf(train, mechanism.root.id);
      const { sources, locked } = mechanism;
      if (!e || locked || stores.length === 0 || stores.length < sources.length) return [];
      const regulator = new Regulator(train, e, stores);
      regulator.adopt(left);
      return [{ id: e.id, mechanism, regulator, deadbeat: e.type === 'deadbeat', beat: 0 }];
    });
    this.clocks = clocks;
  }

  start(): () => void {
    let frame = requestAnimationFrame(function loop(this: void, now: number) {
      simulation.frame(now / 1000);
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }

  /** Runs a small design of its own for a moment, for a picture that moves. */
  play(design: Design, dt: number, pace: number) {
    if (design !== this.design) this.load(design, true);
    this.byHand = pace;
    this.advance(dt, pace);
  }

  private frame(now: number) {
    const dt = Math.min(0.05, Math.max(0, now - this.last));
    this.last = now;
    const s = useStore.getState();
    const changed = s.design !== this.design;
    // A design that was just opened starts from the beginning.
    if (changed) this.load(s.design, s.past.length === 0 && s.future.length === 0);
    if (this.windRequest) {
      this.windRequest = false;
      for (const c of this.clocks) c.regulator.wind();
      this.sinceReading = 1;
    }
    const moving = s.running && !s.start && s.draft === null;
    if (moving) this.advance(dt, s.pace);
    if (moving || changed) for (const w of this.watchers) w();
    this.sinceReading += dt;
    if ((moving || changed || this.sinceReading > 1) && (this.sinceReading > 0.12 || changed)) {
      if (moving || changed) this.publish();
      this.sinceReading = 0;
    }
  }

  private advance(dt: number, pace: number) {
    const { train, clocks } = this;
    if (!train) return;
    this.keepWound(dt, pace);
    this.drive(train, clocks, dt, pace);
    // A train that is turned by hand has no speed that it should have.
    const free = train.mechanisms.every((m) => m.sources.length === 0);
    if (this.design) this.acts.step(this.design, (p) => this.now(p), dt, free ? 1 : pace);
  }

  /** Turns all trains. */
  private drive(train: Train, clocks: Clock[], dt: number, pace: number) {
    for (const c of clocks) {
      train.turn(c.mechanism, c.regulator.step(dt * pace) * c.mechanism.lead);
      const beat = Math.floor(c.regulator.released + 0.5);
      if (beat !== c.beat && this === simulation && useStore.getState().sound && pace <= 1)
        tick(c.deadbeat, beat % 2 === 0);
      c.beat = beat;
    }
    const others = train.mechanisms.filter((m) => !m.locked && !clocks.some((c) => c.mechanism === m));
    if (train.mechanisms.every((m) => m.sources.length === 0)) {
      for (const m of others) train.turn(m, (this.byHand * dt * TAU * m.lead) / BY_HAND);
      return;
    }
    this.debt += dt;
    for (; this.debt >= STEP; this.debt -= STEP)
      for (const m of others) {
        // A spring without an escapement runs down as fast as friction lets it.
        const [first] = m.sources;
        const seen = first?.kind === 'spring' || first?.kind === 'weight' ? 1 : pace;
        train.step(m, STEP, seen);
      }
  }

  private publish() {
    const { train } = this;
    if (!train) return;
    const clocks = Object.fromEntries(this.clocks.map((c) => [c.id, c.regulator.read()]));
    const arbors = Object.fromEntries([...train.readings].map(([id, r]) => [id, { ...r }]));
    const clock = Object.values(clocks)[0] ?? null;
    const stalled = !clock && !train.mechanisms.some((m) => m.sources.length > 0 && this.turns(m));
    useStore.getState().set({ readings: { arbors, clock, clocks, stalled } });
  }

  private turns(m: Mechanism) {
    return Math.abs(this.train?.speedOf(m.root.id) ?? 0) > 1e-3;
  }

  /** Angle of an arbor or a loose gear, radians, about its own direction. */
  angle(body: string): number {
    return (this.train?.angleOf(body) ?? 0) % TAU;
  }

  /** The same with all full turns, for something that does not go around as often. */
  position(body: string): number {
    return this.train?.angleOf(body) ?? 0;
  }

  /** How far an arbor or a loose gear has come since the start, radians. */
  turned(body: string): number {
    return this.train?.turned(body) ?? 0;
  }

  /** Angle of a hand from twelve, clockwise as it is read, radians. */
  hand(shows: HandPart['shows'], arborId: string, faces: 'up' | 'down'): number {
    const clockwise = this.turned(arborId) * (faces === 'up' ? -1 : 1);
    return (((SET_AT % HAND_PERIOD[shows]) / HAND_PERIOD[shows]) * TAU + clockwise) % TAU;
  }

  /** Turns that a spring or weight has left. Nothing is known while no escapement lets it down. */
  woundOf(store: string): number | undefined {
    return this.clocks.map((c) => c.regulator.woundOf(store)).find((w) => w !== undefined);
  }

  /** Looks at a part of the design that runs, with what its arbors do. */
  place<T>(id: string, look: (part: Part, design: Design) => T): T | undefined {
    const part = this.design?.parts.find((p) => p.id === id);
    return part && this.design ? look(part, this.design) : undefined;
  }

  /** The balance, the lever and the escape wheel. At rest they stand in the middle. */
  action(escapement: { id: string; arborId: string }) {
    const r = this.clocks.find((c) => c.id === escapement.id)?.regulator;
    return r
      ? { balance: r.oscillator, lever: r.pallets, wheel: r.escapeWheel, turning: r.turning }
      : { balance: 0, lever: 0, wheel: this.angle(escapement.arborId), turning: 1 as const };
  }
}

/** The one that runs the design that is open. */
export const simulation = new Simulation();
if (import.meta.env?.DEV) Object.assign(globalThis, { simulation, analyse, store: useStore });

import { type Design, find, type HandPart, type Part, type RotorPart } from '../engine/design';
import { innerOf } from '../engine/inner';
import { specOf } from '../engine/parts';
import { crownRatio } from '../engine/parts/crown';
import { anglesOf } from '../engine/parts/inner';
import { minutesPerTurn } from '../engine/parts/keyless';
import { AT_START, type Now, SET_AT } from '../engine/parts/types';
import { rotorRatio } from '../engine/parts/winder';
import { escapementFor, HAND_PERIOD, Regulator, storesOf, storeTurns } from '../engine/regulator';
import { goneBy, motionWork, settingRates } from '../engine/setting';
import { supportOf } from '../engine/support';
import { type Mechanism, Train } from '../engine/train';
import { AS_DRAWN, type Trial, tried } from '../engine/trial';
import { awake } from '../scene/awake';
import { strikeNote, tick } from '../scene/sound';
import { Acts } from './acts';
import { analyse } from './analysis';
import { useReadings } from './readings';
import { useStore } from './store';

const TAU = Math.PI * 2;
export const STEP = 1 / 240;
/** Without a source, the first train is turned by hand: one turn in this many seconds. */
const BY_HAND = 12;
/** Turns that fingers give a crown in a second. */
const FINGERS = 4;
const DAY = 86400;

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
  /** Seconds that the hands have been set ahead since the start, and those still to come. */
  private setBy = 0;
  private setDue = 0;
  /** The same for the seconds hand, which is pressed onto its arbor and pushed around there. */
  private pushedBy = 0;
  private pushDue = 0;
  /** The crown: how far it has been turned and how far it still has to, in turns, and how far out it is. */
  private stem = 0;
  private stemDue = 0;
  private out = 0;
  /** How each body follows the hands when they are set, rad for each second. */
  private rates = new Map<string, number>();
  /** How much faster than usual a train without a source is turned. */
  private byHand = 1;
  /** A small mechanism that only shows what a tool is for. It needs no frame, and all of it is turned. */
  private shows = false;
  /** Stopwatches, alarms and striking works, with what they remember. */
  private readonly acts = new Acts((note) => {
    if (this === simulation && !this.held && useStore.getState().sound)
      strikeNote(note, this.design?.kind === 'watch');
  });
  /** What is tried out while the design is on show: less power, another load, a faster beat. */
  trial: Trial = AS_DRAWN;
  /** Set while it is moved on by `forward`, and not by the time that passes. */
  held = false;
  /** Whether the drawings have not seen yet where it was moved to. */
  private unseen = false;
  /** Which design was opened last, as the store counts them. */
  private opening = -1;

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

  /** Turns the crown by some turns, ahead or back. Pushed in, it winds one way and slips the other way. */
  turnCrown(turns: number) {
    this.stemDue += turns;
  }

  /** Which way the angle of the stem grows when the crown is turned ahead. */
  crownWay(): 1 | -1 {
    const crown = this.design && find(this.design, 'crown');
    return crown && this.train?.way(crown.arborId) === -1 ? 1 : -1;
  }

  /** The time that the hands show, in seconds after the midnight before the start. */
  time(): number | null {
    const lead = this.design && motionWork(this.design)?.lead;
    return lead ? SET_AT + goneBy(lead, this.train?.turned(lead.arborId) ?? 0) + this.setBy : null;
  }

  /**
   * Moves the hands to a time of the day, given in seconds, without changing the day. The seconds hand goes on
   * as it was, unless the time is meant to the second.
   */
  setTime(seconds: number, toTheSecond = false) {
    const now = this.time();
    if (now === null) return;
    this.setDue = Math.floor(now / DAY) * DAY + seconds - now;
    const own = this.design?.parts.find((p) => p.kind === 'hand' && p.shows === 'second');
    if (!toTheSecond || own?.kind !== 'hand') return;
    const { second } = HAND_PERIOD;
    const off = seconds - (this.hand('second', own.arborId, own.faces) / TAU) * second;
    // The shorter way around.
    this.pushDue = off - Math.round(off / second) * second;
  }

  private give(id: string, turns: number) {
    return this.clocks.reduce((sum, c) => sum + c.regulator.windBy(id, turns), 0);
  }

  /** What fingers do to the watch, also while it stands still. True while something moves by them. */
  private operate(dt: number): boolean {
    const { design } = this;
    if (!design) return false;
    const crown = find(design, 'crown');
    const to = crown?.pulled ? 1 : 0;
    let busy = this.stemDue !== 0 || this.setDue !== 0 || this.pushDue !== 0 || this.out !== to;
    this.out = Math.abs(to - this.out) < 0.01 ? to : this.out + (to - this.out) * (1 - Math.exp(-dt * 14));

    const limit = FINGERS * dt;
    const turned = Math.min(limit, Math.max(-limit, this.stemDue));
    this.stemDue = Math.abs(this.stemDue - turned) < 1e-9 ? 0 : this.stemDue - turned;
    if (turned !== 0 && crown?.pulled) {
      this.stem += turned;
      this.setBy += turned * minutesPerTurn(design, crown.id) * 60;
    } else if (turned < 0) {
      // The face teeth of the two pinions slip over each other.
      this.stem += turned;
    } else if (turned > 0 && crown) {
      const spring = design.parts.find((p) => p.kind === 'spring' && p.arborId === crown.arborId);
      if (spring) this.ratchet(spring.id).due += turned / crownRatio(crown);
      else this.stem += turned;
    }

    if (this.setDue !== 0) {
      const step = Math.abs(this.setDue) < 1 ? this.setDue : this.setDue * (1 - Math.exp(-dt * 7));
      this.setDue = Math.abs(this.setDue) < 1 ? 0 : this.setDue - step;
      this.setBy += step;
      if (crown?.pulled) this.stem += step / 60 / minutesPerTurn(design, crown.id);
    }

    if (this.pushDue !== 0) {
      const step = Math.abs(this.pushDue) < 0.01 ? this.pushDue : this.pushDue * (1 - Math.exp(-dt * 7));
      this.pushDue = Math.abs(this.pushDue) < 0.01 ? 0 : this.pushDue - step;
      this.pushedBy += step;
    }

    for (const [id, r] of this.winding) {
      if (r.nudge > 0 || r.due > 0) busy = true;
      r.nudge = Math.max(0, r.nudge - dt * 3);
      if (r.due <= 0) continue;
      const turns = Math.min(r.due, dt * 0.9);
      const taken = this.give(id, turns);
      r.done += taken;
      r.due -= turns;
      if (crown) this.stem += taken * crownRatio(crown);
      // Fully wound, the crown only gives a little and springs back.
      if (taken < turns * 0.5) Object.assign(r, { due: 0, nudge: 1 });
    }
    return busy;
  }

  private keepWound(dt: number, pace: number) {
    const { design } = this;
    if (!design) return;
    const rotor = design.parts.find((p): p is RotorPart => p.kind === 'rotor' && p.worn);
    const spring = find(design, 'spring');
    if (!rotor || !spring) return;
    this.worn += dt * Math.min(1, pace);
    const turns = (rotor.perDay / rotorRatio(design)) * ((dt * pace) / DAY);
    this.ratchet(spring.id).done += this.give(spring.id, turns);
  }

  private now(part: Part): Now {
    const { design } = this;
    // A part of another design stands still.
    if (!design?.parts.some((p) => p.id === part.id && p.kind === part.kind)) return AT_START;
    const memory = this.acts.memoryOf(part.id);
    const own = design.parts.find((p) => p.kind === 'spring' && p.arborId === part.arborId);
    const store = own ?? find(design, 'spring') ?? find(design, 'weight');
    const winding = store && this.winding.get(store.id);
    const turns = store && this.woundOf(store.id);
    const t = this.worn;
    const turned = this.train?.turned(part.arborId) ?? 0;
    const clockwise = 'faces' in part ? turned * (part.faces === 'up' ? -1 : 1) : 0;
    const nudge = winding ? 0.02 * Math.sin(Math.PI * winding.nudge) : 0;
    const crown = find(design, 'crown');
    const way = store ? (this.train?.way(store.arborId) ?? 1) : 1;
    return {
      days: (SET_AT + this.setBy) / DAY + ('per' in part ? clockwise / (TAU * part.per) : 0),
      left: store && turns !== undefined && 'arborId' in store ? turns / storeTurns(store as never) : 1,
      wound: winding ? way * TAU * (winding.done + nudge) : 0,
      stem: -way * TAU * (this.stem + (crown ? nudge * crownRatio(crown) : 0)),
      out: this.out,
      // As an arm moves: slow turns with quick ones on top, never twice the same.
      swing: AT_START.swing + 1.7 * Math.sin(0.83 * t) + 1.1 * Math.sin(1.71 * t) + 2.2 * Math.sin(0.29 * t),
      ...{ memory, turned: clockwise, design },
    };
  }

  /** Angles of what moves inside a part, by name. */
  motion(part: Part): Record<string, number> {
    const now = this.now(part);
    const own = specOf(part).motions?.(part, now) ?? {};
    const inner = this.design && innerOf(this.design, part.id);
    return inner ? { ...own, ...anglesOf(inner, now, (body) => this.position(body)) } : own;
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
      Object.assign(this, { worn: 0, setBy: 0, setDue: 0, pushedBy: 0, pushDue: 0, stem: 0, stemDue: 0 });
      this.out = find(design, 'crown')?.pulled ? 1 : 0;
    }
    const before = this.train;
    const left = (id: string) => (fresh ? undefined : this.woundOf(id));
    this.design = design;
    // A train of its own, because running it writes to it.
    const train = new Train(design, this.shows ? undefined : supportOf(design).arbors);
    this.train = train;
    for (const m of train.mechanisms) m.efforts = m.efforts.map((e) => tried(e, () => this.trial));
    if (before && !fresh) train.adopt(before);
    this.rates = settingRates(design, train);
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
    this.shows = true;
    if (design !== this.design) this.load(design, true);
    this.byHand = pace;
    this.advance(dt, pace);
    this.operate(dt);
  }

  /** Moves a design on by a number of small equal steps, so that it comes out the same on every computer. */
  forward(design: Design, steps: number, pace: number) {
    if (design !== this.design) this.load(design, true);
    this.debt = 0;
    this.unseen = true;
    for (let i = 0; i < steps; i++) this.advance(STEP, pace);
  }

  /**
   * Takes over the design that is open. Whoever shows a new design asks for this first, because it may be faster
   * than the next picture, and the parts of one design cannot be moved by what another one does.
   */
  catchUp() {
    const { design, past, future, opening } = useStore.getState();
    if (design === this.design && opening === this.opening) return;
    // A design that was just opened starts from the beginning.
    this.load(design, opening !== this.opening || past.length + future.length === 0);
    this.opening = opening;
    this.unseen = true;
  }

  protected frame(now: number) {
    const dt = Math.min(0.05, Math.max(0, now - this.last));
    this.last = now;
    const s = useStore.getState();
    const before = this.design;
    this.catchUp();
    const changed = this.design !== before || (this.unseen && !this.held);
    if (!this.held) this.unseen = false;
    if (this.windRequest) {
      this.windRequest = false;
      for (const c of this.clocks) c.regulator.wind();
      this.sinceReading = 1;
    }
    const moving = s.running && !s.start && s.draft === null && !this.held;
    if (moving) this.advance(dt, s.pace);
    const handled = !s.start && s.draft === null && !this.held && this.operate(dt);
    if (handled) awake();
    if (moving || changed || handled) for (const w of this.watchers) w();
    this.sinceReading += dt;
    if ((moving || changed || handled || this.sinceReading > 1) && (this.sinceReading > 0.12 || changed)) {
      if (moving || changed || handled) this.publish();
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
      train.turn(c.mechanism, c.regulator.step(dt * pace * (1 + this.trial.trim / DAY)) * c.mechanism.lead);
      const beat = Math.floor(c.regulator.released + 0.5);
      if (beat !== c.beat && this === simulation && !this.held && useStore.getState().sound && pace <= 1)
        tick(c.deadbeat, beat % 2 === 0);
      c.beat = beat;
    }
    const others = train.mechanisms.filter(
      (m) => !m.locked && !m.adrift && !clocks.some((c) => c.mechanism === m),
    );
    if (train.mechanisms.every((m) => m.sources.length === 0)) {
      // A hand turns one gear, and nothing that is not joined to it.
      for (const m of others.filter((o) => this.shows || o.root === train.root))
        train.turn(m, (this.byHand * dt * TAU * m.lead) / BY_HAND);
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
    useReadings.setState({ arbors, clock, clocks, stalled });
  }

  private turns(m: Mechanism) {
    return Math.abs(this.train?.speedOf(m.root.id) ?? 0) > 1e-3;
  }

  /**
   * Angle of an arbor or a loose gear, radians, about its own direction. A wheel that only friction holds on
   * its arbor can be asked for as well.
   */
  angle(body: string): number {
    return this.position(body) % TAU;
  }

  /** The same with all full turns, for something that does not go around as often. */
  position(body: string): number {
    return (this.train?.angleOf(this.carrier(body)) ?? 0) + this.ahead(body);
  }

  /** How far an arbor or a loose gear has come since the start, radians. */
  turned(body: string): number {
    return (this.train?.turned(this.carrier(body)) ?? 0) + this.ahead(body);
  }

  /** What setting the hands has added to the angle of a body. */
  private ahead(body: string): number {
    return this.setBy * (this.rates.get(body) ?? this.rates.get(this.carrier(body)) ?? 0);
  }

  /** The arbor of a wheel that slips on it when the hands are set. Everything else turns by itself. */
  private carrier(body: string): string {
    if (this.train?.nodes.has(body)) return body;
    return this.design?.parts.find((p) => p.id === body)?.arborId ?? body;
  }

  /** What swings inside a part, such as the balls of a governor. */
  inside<T extends object>(id: string): T | undefined {
    return this.train?.insideOf(id) as T | undefined;
  }

  /** Angle of a hand from twelve, clockwise as it is read, radians. */
  hand(shows: HandPart['shows'], arborId: string, faces: 'up' | 'down'): number {
    const turned = this.train?.turned(arborId) ?? 0;
    // The seconds hand sits on the train itself, so the crown leaves it alone.
    const set = ((shows === 'second' ? this.pushedBy : this.setBy) / HAND_PERIOD[shows]) * TAU;
    const clockwise = turned * (faces === 'up' ? -1 : 1) + set;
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

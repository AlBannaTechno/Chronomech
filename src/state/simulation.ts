import type { Design, Part } from '../engine/design';
import { escapementFor, HAND_PERIOD, Regulator, storesOf } from '../engine/regulator';
import { type Mechanism, Train } from '../engine/train';
import { tick } from '../scene/sound';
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

/** Runs the design that is open. The drawings and the 3D view only ask it for angles. */
class Simulation {
  private design: Design | null = null;
  private train: Train | null = null;
  private clocks: Clock[] = [];
  private debt = 0;
  /** Where the hands stood at the start, seconds after twelve. */
  private setAt = 36540;
  private sinceReading = 0;
  private last = 0;
  private readonly watchers = new Set<() => void>();
  private windRequest = false;

  /** Calls back after every step, while anything moves. */
  watch(callback: () => void): () => void {
    this.watchers.add(callback);
    callback();
    return () => this.watchers.delete(callback);
  }

  wind() {
    this.windRequest = true;
  }

  private load(design: Design, fresh: boolean) {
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
    for (const c of clocks) {
      train.turn(c.mechanism, c.regulator.step(dt * pace) * c.mechanism.lead);
      const beat = Math.floor(c.regulator.released + 0.5);
      if (beat !== c.beat && useStore.getState().sound && pace <= 1) tick(c.deadbeat, beat % 2 === 0);
      c.beat = beat;
    }
    const others = train.mechanisms.filter((m) => !m.locked && !clocks.some((c) => c.mechanism === m));
    if (train.mechanisms.every((m) => m.sources.length === 0)) {
      for (const m of others) train.turn(m, (dt * TAU * m.lead) / BY_HAND);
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
  hand(shows: 'hour' | 'minute' | 'second', arborId: string, faces: 'up' | 'down'): number {
    const clockwise = this.turned(arborId) * (faces === 'up' ? -1 : 1);
    return (((this.setAt % HAND_PERIOD[shows]) / HAND_PERIOD[shows]) * TAU + clockwise) % TAU;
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

export const simulation = new Simulation();
if (import.meta.env?.DEV) Object.assign(globalThis, { simulation, analyse, store: useStore });

import type { Design, EscapementPart } from '../engine/design';
import { find, sourceOf } from '../engine/design';
import { HAND_PERIOD, Regulator, senseOf, storeTorque } from '../engine/regulator';
import { Train } from '../engine/train';
import { tick } from '../scene/sound';
import { analyse } from './analysis';
import { useStore } from './store';

const TAU = Math.PI * 2;
const STEP = 1 / 240;
/** Without a source, the train is turned by hand: one turn in this many seconds. */
const BY_HAND = 12;

/** Runs the design that is open. The drawings and the 3D view only ask it for angles. */
class Simulation {
  private design: Design | null = null;
  private train: Train | null = null;
  regulator: Regulator | null = null;
  private escapement: EscapementPart | undefined;
  /** How far the driving arbor has turned, radians, always positive. */
  turned = 0;
  private sense: 1 | -1 = 1;
  private debt = 0;
  private beat = 0;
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

  private load(design: Design) {
    const before = this.regulator;
    this.design = design;
    // A train of its own, because stepping it writes to it.
    this.train = new Train(design);
    this.sense = senseOf(design, this.train);
    this.escapement = find(design, 'escapement');
    const source = sourceOf(design);
    const { conflicts } = this.train;
    this.regulator = null;
    if (this.escapement && source && source.kind !== 'motor' && conflicts.length === 0) {
      if (this.train.ratio(this.escapement.arborId) !== 0) {
        this.regulator = new Regulator(this.train, this.escapement, source, this.sense);
        if (before) this.regulator.adopt(before);
      }
    }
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
    if (changed) this.load(s.design);
    if (this.windRequest) {
      this.windRequest = false;
      this.regulator?.wind();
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
    const { train, design, regulator } = this;
    if (!train || !design || train.conflicts.length > 0) return;
    if (regulator) {
      this.turned += regulator.step(dt * pace);
      const beat = Math.floor(regulator.released + 0.5);
      if (beat !== this.beat && useStore.getState().sound && pace <= 1)
        tick(this.escapement?.type === 'deadbeat', beat % 2 === 0);
      this.beat = beat;
      return;
    }
    const source = sourceOf(design);
    if (!source) {
      this.turned += (dt * TAU) / BY_HAND;
      return;
    }
    // A spring without an escapement runs down as fast as friction lets it.
    const motor =
      source.kind === 'motor' ? source : { torque: Math.max(1e-6, storeTorque(source, 1)), rpm: 60 };
    this.debt += dt;
    while (this.debt >= STEP) {
      this.turned += train.drive(STEP, motor, 1) * (source.kind === 'motor' ? pace : 1);
      this.debt -= STEP;
    }
  }

  private publish() {
    const { train, regulator } = this;
    if (!train) return;
    const clock = regulator?.read() ?? null;
    const arbors = Object.fromEntries([...train.readings].map(([id, r]) => [id, { ...r }]));
    useStore.getState().set({ readings: { arbors, clock, stalled: !clock && train.speed === 0 } });
  }

  /** Angle of an arbor, radians, about its own direction. */
  angle(arborId: string): number {
    const node = this.train?.nodes.get(arborId);
    if (!node) return 0;
    return (node.phase + ((this.turned * this.sense * node.ratio) % TAU)) % TAU;
  }

  /** Turn of the driving arbor, with its sign. */
  get drive(): number {
    return this.turned * this.sense;
  }

  /** Angle of a hand from twelve, clockwise as it is read, radians. */
  hand(shows: 'hour' | 'minute' | 'second', arborId: string, faces: 'up' | 'down'): number {
    const ratio = this.train?.ratio(arborId) ?? 0;
    const clockwise = this.drive * ratio * (faces === 'up' ? -1 : 1);
    return (((this.setAt % HAND_PERIOD[shows]) / HAND_PERIOD[shows]) * TAU + clockwise) % TAU;
  }

  /** The balance, the lever and the escape wheel. At rest they stand in the middle. */
  get action() {
    const r = this.regulator;
    return r
      ? { balance: r.oscillator, lever: r.pallets, wheel: r.escapeWheel, turning: r.turning }
      : { balance: 0, lever: 0, wheel: this.angle(this.escapement?.arborId ?? ''), turning: 1 as const };
  }
}

export const simulation = new Simulation();
if (import.meta.env?.DEV) Object.assign(globalThis, { simulation, analyse, store: useStore });

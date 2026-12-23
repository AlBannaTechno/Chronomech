import type { Drivetrain, ShaftNode } from './drivetrain';
import { beatAngle, type EscapementSpec, wheelAdvance, wheelAngle } from './escapement';
import type { ClockSpec } from './machine';

const DAY = 86400;
export const EARTH_GRAVITY = 9.81;
/** The swing has to carry this much past the lift to unlock the next tooth. */
const MARGIN = 1.04;

export interface ClockControls {
  /** Setting of the regulator, seconds a day faster or slower. */
  trim: number;
  /** m/s². Only a pendulum or a weight feels it. */
  gravity: number;
}

export interface ClockReading {
  /** Torque at the barrel or drum, N·m. */
  torque: number;
  /** Swing to each side of the middle, degrees. */
  amplitude: number;
  /** Share of the wind that is left, 0 to 1. */
  reserve: number;
  /** Time until it stops, seconds. */
  remaining: number;
  /** How much the hands gain in a day, seconds. */
  gain: number;
  beatsPerHour: number;
  running: boolean;
  /** Time on the dial, seconds after twelve. */
  shown: number;
}

/**
 * Runs a clock: the balance or pendulum swings freely and lets the wheels move on one step per beat,
 * and each step gives back the energy the swing has lost. The swing is solved exactly, not stepped,
 * so the clock can be watched in slow motion or run through a day in seconds.
 */
export class Clockwork {
  /** Passes through the middle so far, with the fraction on the way to the next. Starts at a turning point. */
  private swings = 0.5;
  /** Swings that passed without letting a tooth go. Even, because each pallet waits for its own side. */
  private missed = 0;
  /** Swing to each side, radians. */
  private swing: number;
  private alive = true;
  /** Turns of the barrel or drum still wound up. */
  private wound: number;
  private readonly escape: ShaftNode;
  private readonly minute: ShaftNode;
  private readonly start: number;
  private setAt = 0;
  /** Torque the barrel needs for each N·m at the escape wheel. */
  private readonly perTorque: number;
  private readonly spec: ClockSpec;
  private controls: ClockControls = { trim: 0, gravity: EARTH_GRAVITY };

  constructor(readonly train: Drivetrain) {
    const { clock, brake } = train.machine;
    if (!clock) throw new Error('This machine is not a clock');
    this.spec = clock;
    this.escape = train.shaft(brake.shaftId);
    this.minute = train.shaft(clock.hands.minute);
    this.perTorque = train.reflectedLoad(1);
    this.wound = clock.source.turns * 0.9;
    this.swing = this.steadySwing();
    this.start = this.released;
  }

  get turning(): 1 | -1 {
    return this.escape.ratio < 0 ? -1 : 1;
  }

  private get escapement(): EscapementSpec {
    return this.spec.escapement;
  }

  /** Swing of the oscillator within which the pallets move, radians. */
  private get lift() {
    return this.spec.oscillator.lift;
  }

  /** Angle of the balance or pendulum, radians. */
  get oscillator(): number {
    return this.swing * Math.sin(Math.PI * this.swings);
  }

  /** Angle of a pendulum, which carries its pallets with it instead of pushing them the other way. */
  get pendulum(): number {
    return -this.oscillator;
  }

  /** Beats the escape wheel has moved on, with the fraction of the one in progress. */
  get released(): number {
    const nearest = Math.round(this.swings);
    return nearest - 1 + (this.alive ? wheelAdvance(this.beatProgress) : 0) - this.missed;
  }

  /** How far the oscillator is through the lift around the nearest middle, 0 to 1. */
  private get beatProgress(): number {
    const nearest = Math.round(this.swings);
    const forward = nearest % 2 === 0 ? 1 : -1;
    return Math.min(1, Math.max(0, (this.oscillator * forward + this.lift / 2) / this.lift));
  }

  /** Angle of the pallets, radians, following the pin on the balance or the crutch of the pendulum. */
  get pallets(): number {
    const { palletSwing, type } = this.escapement;
    // The anchor of a clock is fixed to the pendulum and swings with it all the way.
    if (type === 'deadbeat') return this.pendulum;
    const nearest = Math.round(this.swings) - this.missed;
    const side = nearest % 2 === 0 ? 1 : -1;
    const s = this.alive ? this.beatProgress : 0;
    return (side * palletSwing * (1 - 2 * s)) / 2;
  }

  get escapeWheel(): number {
    return wheelAngle(this.escapement, this.released, this.turning);
  }

  /** How far the barrel has turned since the start, radians. Every other wheel follows from it. */
  get turned(): number {
    const beats = this.released - this.start;
    return this.escape.ratio === 0 ? 0 : (beats * beatAngle(this.escapement)) / Math.abs(this.escape.ratio);
  }

  /** Torque at the barrel or drum, N·m. */
  get torque(): number {
    const { source } = this.spec;
    if (this.wound <= 0) return 0;
    if (source.type === 'weight') return (source.torque * this.controls.gravity) / EARTH_GRAVITY;
    return source.torque * (source.fade + (1 - source.fade) * (this.wound / source.turns));
  }

  /** Swing at which the push of each beat just makes up for the losses. */
  private steadySwing(): number {
    const { oscillator, driveTorque } = this.spec;
    const atEscape = this.escape.ratio === 0 ? 0 : this.torque / this.perTorque;
    return Math.min(oscillator.limit, oscillator.swing * Math.sqrt(atEscape / driveTorque));
  }

  private get hz(): number {
    const { oscillator } = this.spec;
    const trim = 1 + this.controls.trim / DAY;
    if (oscillator.type === 'balance') return oscillator.hz * trim;
    // A wider swing takes a little longer, the circular error every pendulum clock has.
    const period =
      2 *
      Math.PI *
      Math.sqrt(oscillator.length / 1000 / this.controls.gravity) *
      (1 + this.swing * this.swing * (1 / 16));
    return trim / period;
  }

  /** Beats the wheels need for one turn of the minute hand. Without a drive it never comes round. */
  private get beatsPerTurn() {
    if (this.minute.ratio === 0 || this.escape.ratio === 0) return Number.POSITIVE_INFINITY;
    return 2 * this.escapement.teeth * Math.abs(this.escape.ratio / this.minute.ratio);
  }

  /** Carries on from another clock, after an edit has replaced it. */
  adopt(before: Clockwork) {
    this.wound = Math.min(this.spec.source.turns, before.wound);
    this.setTime(before.shown);
  }

  wind(turns: number) {
    this.wound = Math.min(this.spec.source.turns, this.wound + turns);
    // Winding always jolts the movement a little, enough to set it going again.
    if (!this.alive) this.swing = Math.max(this.swing, this.lift * 0.75);
  }

  /** Puts the hands at a time, in seconds after twelve. */
  setTime(seconds: number) {
    this.setAt = seconds - (this.turned * Math.abs(this.minute.ratio) * 3600) / (2 * Math.PI);
  }

  /** Time the hands show, in seconds after twelve. */
  get shown(): number {
    const seconds = this.setAt + (this.turned * Math.abs(this.minute.ratio) * 3600) / (2 * Math.PI);
    return ((seconds % 43200) + 43200) % 43200;
  }

  /** Rotation of a hand from twelve, radians. Clockwise is negative, seen from the front. */
  hand(which: 'hour' | 'minute' | 'second'): number {
    const id = this.spec.hands[which];
    if (!id) return 0;
    const period = { hour: 43200, minute: 3600, second: 60 }[which];
    return -((this.setAt % period) / period) * 2 * Math.PI + this.turned * this.train.shaft(id).ratio;
  }

  step(dt: number, controls: ClockControls) {
    this.controls = controls;
    const { oscillator, source } = this.spec;
    const { hz } = this;
    const target = this.alive ? this.steadySwing() : 0;
    const settle = oscillator.quality / (Math.PI * hz);
    this.swing = target + (this.swing - target) * Math.exp(-dt / settle);

    const before = this.released;
    const from = Math.round(this.swings);
    this.swings += 2 * hz * dt;
    const passed = Math.round(this.swings) - from;
    const able = this.swing * 2 > this.lift * MARGIN && this.escape.ratio !== 0;
    if (this.alive && !able) {
      this.alive = false;
      // Finish the beat in progress, then stand still.
      this.missed = Math.round(this.swings) - 1 - Math.round(before);
    } else if (!this.alive) {
      this.missed += passed;
      if (able && this.torque > 0 && this.missed % 2 === 0 && this.beatProgress === 0) this.alive = true;
    }
    const advanced = Math.max(0, this.released - before);
    const turns =
      (advanced * beatAngle(this.escapement)) / (Math.abs(this.escape.ratio) || 1) / (2 * Math.PI);
    this.wound = Math.min(source.turns, Math.max(0, this.wound - turns));
  }

  read(): ClockReading {
    const beatsPerHour = this.hz * 7200;
    const beatsPerBarrelTurn = 2 * this.escapement.teeth * Math.abs(this.escape.ratio);
    return {
      amplitude: (this.swing * 180) / Math.PI,
      reserve: this.wound / this.spec.source.turns,
      remaining: ((this.wound * beatsPerBarrelTurn) / beatsPerHour) * 3600,
      gain: (beatsPerHour / this.beatsPerTurn - 1) * DAY,
      beatsPerHour,
      torque: this.torque,
      running: this.alive,
      shown: this.shown,
    };
  }
}

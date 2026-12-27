import { duration, fixed, ratio } from '../../ui/format';
import type { Drivetrain } from '../engine/drivetrain';
import { BRAKE, type ClockSpec, ESCAPE, HANDS, MOTOR, PALLETS, ringTeeth } from '../engine/machine';
import type { CameraPreset, Look } from '../store';

/** One stop of the guided tour: what it says, and what the scene shows meanwhile. */
export interface Step {
  title: string;
  text: string;
  part: string | null;
  explode?: number;
  look?: Look;
  view?: CameraPreset;
  /** Seconds a clock runs for each second that passes. */
  pace?: number;
  /** How much slower than real time gears turn. */
  slowdown?: number;
}

/** Seconds a shaft of a clock takes for one turn when the clock keeps good time. */
export function turnTime(train: Drivetrain, clock: ClockSpec, shaftId: string): number {
  const minute = train.shaft(clock.hands.minute).ratio;
  const own = train.shaft(shaftId).ratio;
  return own === 0 ? Number.POSITIVE_INFINITY : Math.abs(minute / own) * 3600;
}

/** Ticks each second. */
export function beats(clock: ClockSpec): number {
  const o = clock.oscillator;
  return o.type === 'balance' ? o.hz * 2 : Math.sqrt(9.81 / (o.length / 1000)) / Math.PI;
}

export const runTime = (train: Drivetrain, clock: ClockSpec) =>
  clock.source.turns * turnTime(train, clock, train.machine.motor.shaftId);

/** What a part does, in a sentence or two. */
export function describe(train: Drivetrain, id: string): string {
  const { machine } = train;
  const { clock } = machine;
  if (clock) {
    const lever = clock.escapement.type === 'lever';
    if (id === MOTOR)
      return clock.source.type === 'spring'
        ? 'A long steel strip coiled in a drum. Winding tightens it, and as it opens again it drives every wheel.'
        : 'The whole clock runs on its slow fall. Winding lifts it back to the top.';
    if (id === ESCAPE)
      return 'The last wheel of the train. It is stopped and let go again at every tick, one tooth for two ticks.';
    if (id === PALLETS)
      return lever
        ? 'Rocks between the escape wheel and the balance. Its two ruby stones catch the teeth in turn.'
        : 'Swings with the pendulum. Its two arms catch the teeth of the escape wheel in turn.';
    if (id === BRAKE)
      return clock.oscillator.type === 'balance'
        ? 'Swings to and fro on its hairspring in an even rhythm. This is what keeps the time.'
        : 'Every swing takes the same time, set by its length and by gravity. This is what keeps the time.';
    if (id === HANDS)
      return 'The minute hand sits on the centre wheel. Small wheels under the dial slow it twelve times for the hour hand.';
  }
  if (id === MOTOR)
    return 'Pushes hardest when it is held still, and turns fastest when nothing holds it back.';
  if (id === BRAKE)
    return 'Stands in for the work the machine has to do. Raise the load until the motor stalls.';
  const stage = machine.planetaries.find((p) => p.id === id);
  if (stage)
    return `The sun drives ${stage.planets} planets around a fixed ring. The carrier that holds them turns ${ratio(
      1 + ringTeeth(stage) / stage.sunTeeth,
    ).replace(':1', '')} times slower and stronger.`;

  const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
  const driver = train.meshes.find((m) => m.driven.id === id)?.driver;
  const driven = train.meshes.filter((m) => m.driver.id === id).map((m) => lower(m.driven.label));
  const gear = machine.gears.find((g) => g.id === id);
  if (!gear) return '';
  const shares = machine.gears.filter((g) => g.shaftId === gear.shaftId && g.id !== id);
  const says: string[] = [];
  if (driver) says.push(`Turned by the ${lower(driver.label)}.`);
  if (driven.length > 0) says.push(`Turns the ${driven.join(' and the ')}.`);
  if (shares.length > 0)
    says.push(`Shares its shaft with the ${shares.map((g) => lower(g.label)).join(' and the ')}.`);
  return says.join(' ') || 'Does not touch any other gear yet.';
}

export function tourOf(train: Drivetrain): Step[] {
  const { machine } = train;
  return machine.clock ? clockTour(train, machine.clock) : gearTour(train);
}

function clockTour(train: Drivetrain, clock: ClockSpec): Step[] {
  const { machine } = train;
  const spring = clock.source.type === 'spring';
  const lever = clock.escapement.type === 'lever';
  const first = turnTime(train, clock, machine.motor.shaftId);
  const last = turnTime(train, clock, machine.brake.shaftId);
  const steps: Step[] = [
    {
      title: spring ? 'A spring holds the energy' : 'A weight holds the energy',
      text: spring
        ? `Winding coils a long steel strip tight. As it opens again it turns the drum around it, very slowly and with force. Fully wound it lasts ${duration(runTime(train, clock))}.`
        : `Winding lifts the weight. As it sinks, its cord turns the drum with the same force from first to last. One winding lasts ${duration(runTime(train, clock))}.`,
      part: MOTOR,
      pace: 60,
    },
  ];
  if (clock.rotor)
    steps.push({
      title: 'Your arm winds it',
      text: 'This heavy half disc turns freely behind the movement. Every move of your wrist swings it round, and each swing tightens the spring a little.',
      part: null,
      view: 'back',
      pace: 1,
    });
  steps.push({
    title: 'Wheels turn strength into speed',
    text: `The first wheel takes ${duration(first)} for a turn, the last only ${duration(last)}. Each wheel is faster and weaker than the one before. The dots show it: red is strong, blue-green is fast.`,
    part: null,
    explode: 0.7,
    view: 'overview',
    pace: 20,
  });
  steps.push({
    title: 'The last wheel wants to run away',
    text: `On its own the ${spring ? 'spring' : 'weight'} would spin this wheel until nothing was left. Something has to hold it back and let it go in even steps.`,
    part: ESCAPE,
    pace: 0.1,
  });
  steps.push({
    title: lever ? 'The lever makes the tick' : 'The anchor makes the tick',
    text: `Two ${lever ? 'ruby stones' : 'arms'} catch the wheel in turn. As a tooth slips free it slides along the slope and gives a small push. Then the other side catches the next one. That is the tick you hear.`,
    part: PALLETS,
    pace: 0.05,
  });
  steps.push(
    clock.oscillator.type === 'balance'
      ? {
          title: 'The balance keeps the time',
          text: `It swings on a spring as fine as a hair. Wide or narrow, each swing takes the same time, here ${fixed(beats(clock), 0)} ticks a second. The small pushes only keep it going.`,
          part: BRAKE,
          pace: 0.1,
        }
      : {
          title: 'The pendulum keeps the time',
          text: `Only its length and gravity decide how long a swing takes. This one is ${fixed(clock.oscillator.length / 10, 0)} cm long and ticks ${fixed(beats(clock), 0)} times a second. Later, try it on the Moon.`,
          part: BRAKE,
          pace: 0.5,
        },
  );
  steps.push({
    title: 'The hands count the turns',
    text: 'One wheel in the middle turns once an hour and carries the minute hand. Four small wheels under the dial slow that down twelve times for the hour hand.',
    part: HANDS,
    pace: 720,
  });
  return steps;
}

function gearTour(train: Drivetrain): Step[] {
  const { machine, reduction } = train;
  const steps: Step[] = [
    {
      title: 'The motor is fast but weak',
      text: `It spins at up to ${fixed(machine.motor.noLoadRpm, 0)} turns a minute, but you could almost stop it with two fingers. Gears change that.`,
      part: MOTOR,
      slowdown: 600,
    },
  ];
  const mesh = train.meshes.find((m) => m.driver.teeth < m.driven.teeth);
  if (mesh) {
    const times = Number((mesh.driven.teeth / mesh.driver.teeth).toFixed(2));
    steps.push({
      title: 'A small gear turns a large one',
      text: `${mesh.driver.teeth} teeth drive ${mesh.driven.teeth}. The large gear turns ${times} times slower, and pushes ${times} times harder.`,
      part: mesh.driven.id,
      slowdown: 600,
    });
  }
  const stage = machine.planetaries[0];
  if (stage)
    steps.push({
      title: 'Planets share the load',
      text: describe(train, stage.id),
      part: stage.id,
      slowdown: 600,
    });
  if (reduction !== null && train.path.length > 2)
    steps.push({
      title: 'Every step multiplies the last',
      text: `Together the stages reach ${ratio(reduction)}. The dots show the trade: blue-green is fast and light, red is slow and strong.`,
      part: null,
      explode: 0.6,
      view: 'overview',
      slowdown: 120,
    });
  steps.push({
    title: 'The output does the work',
    text: 'The brake here stands in for a load. Raise it below and watch how much the motor has to give, until it stalls.',
    part: BRAKE,
    slowdown: 10,
  });
  return steps;
}

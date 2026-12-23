import { addStage, keepTime, timing } from '../engine/build';
import type { Issue } from '../engine/checks';
import type { Drivetrain } from '../engine/drivetrain';
import { hasBrake, type Machine } from '../engine/machine';

export interface NextStep {
  title: string;
  text: string;
  /** Whether it already works, so that running it is the next step. */
  ready: boolean;
  /** Something the app can do for the person. Without `apply` it mends the faults. */
  action?: { label: string; apply: ((machine: Machine) => Machine | null) | null; otherwise: string };
}

const times = (n: number) => `${Number(n.toPrecision(3))} times`;
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five'];

/** What to do next with a machine that is being built. One thing at a time. */
export function nextStep(train: Drivetrain, issues: Issue[]): NextStep {
  const { machine, reduction } = train;
  const errors = issues.filter((i) => i.level === 'error');
  if (errors.length > 0) {
    return {
      title: errors.length === 1 ? 'One thing to fix' : `${errors.length} things to fix`,
      text: '',
      ready: false,
      action: {
        label: 'Fix it for me',
        apply: null,
        otherwise: 'This needs your hand. Try moving, resizing or removing one of the parts in red.',
      },
    };
  }

  const addPair = {
    label: 'Add a gear pair',
    apply: (m: Machine) => addStage(m).machine,
    otherwise: 'There is no room for another pair of gears.',
  };
  const rate = timing(train);
  if (rate && !rate.between && Math.abs(rate.off) > 60) {
    return {
      title: 'Move the hands',
      text: 'Drag the hands from the left onto a gear between the power and the escape wheel.',
      ready: false,
    };
  }
  if (rate && rate.missing > 0) {
    const pairs = `${COUNT[rate.missing] ?? rate.missing} more ${rate.missing === 1 ? 'pair' : 'pairs'} of gears`;
    return {
      title: `Add ${pairs}`,
      text: 'The hands still run far too fast. Each pair slows them down.',
      ready: false,
      action: addPair,
    };
  }
  if (rate && Math.abs(rate.off) > 60) {
    const speed = 1 + rate.off / 86400;
    return {
      title: 'Make it keep time',
      text: `The hands run too ${speed > 1 ? 'fast' : 'slowly'}. The right tooth counts put that right.`,
      ready: false,
      action: {
        label: 'Find the right teeth',
        apply: keepTime,
        otherwise: 'No tooth counts fit this layout. Try adding or removing a pair of gears.',
      },
    };
  }
  if (rate) return { title: 'It keeps time', text: 'Run it, or keep building.', ready: true };

  if (machine.gears.length + machine.planetaries.length < 2 && machine.planetaries.length === 0) {
    return {
      title: machine.gears.length === 0 ? 'Add a gear' : 'Add a second gear',
      text:
        machine.gears.length === 0
          ? 'Drag one from the left onto the bench.'
          : 'Drag one from the left against the edge of your gear. It snaps into mesh.',
      ready: false,
    };
  }
  if (!hasBrake(machine)) {
    return {
      title: 'Connect your gears',
      text: 'Drag one gear against another until it snaps into mesh.',
      ready: false,
    };
  }
  const by = Math.abs(reduction ?? 1);
  return {
    title: 'It works',
    text:
      Math.abs(by - 1) < 0.005
        ? 'The output turns as fast as the motor. Run it, or keep building.'
        : `The output turns ${times(by > 1 ? by : 1 / by)} ${by > 1 ? 'slower and stronger' : 'faster'}. Run it, or keep building.`,
    ready: true,
  };
}

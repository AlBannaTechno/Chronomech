import { useMemo } from 'react';
import { checkMachine } from '../engine/checks';
import { Drivetrain } from '../engine/drivetrain';
import type { Machine } from '../engine/machine';
import { useStore } from './store';

let latest: { machine: Machine; train: Drivetrain; issues: ReturnType<typeof checkMachine> } | null = null;

/** Ratios and faults of a machine, worked out once however many panels ask. */
export function analyse(machine: Machine) {
  if (latest?.machine !== machine) {
    const train = new Drivetrain(machine);
    latest = { machine, train, issues: checkMachine(train) };
  }
  return latest;
}

export function useAnalysis() {
  const machine = useStore((s) => s.machine);
  return useMemo(() => analyse(machine), [machine]);
}

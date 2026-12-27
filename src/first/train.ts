import { useMemo } from 'react';
import { Drivetrain } from './engine/drivetrain';
import { useStore } from './store';

/** The ratios of the machine on show. */
export function useTrain() {
  const machine = useStore((s) => s.machine);
  return useMemo(() => new Drivetrain(machine), [machine]);
}

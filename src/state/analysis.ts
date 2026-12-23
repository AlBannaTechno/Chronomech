import { type Design, find } from '../engine/design';
import { type Staff, staffsOf } from '../engine/frame';
import { fullTorques, type Issue, reviewOf } from '../engine/review';
import { Train } from '../engine/train';

export interface Analysis {
  train: Train;
  issues: Issue[];
  staffs: Staff[];
  /** Torque in every arbor when the source pulls as hard as it can, N·m. */
  torques: Map<string, number>;
  /** Speed of the driving arbor under load, rpm. Zero without a motor. */
  speed: number;
  /** Parts to mark in red. */
  faults: Set<string>;
}

const known = new WeakMap<Design, Analysis>();

/** Everything that follows from a design, worked out once for each version of it. */
export function analyse(design: Design): Analysis {
  const found = known.get(design);
  if (found) return found;
  const train = new Train(design);
  const issues = reviewOf(design, train);
  const motor = find(design, 'motor');
  const made: Analysis = {
    ...{ train, issues, staffs: staffsOf(design), torques: fullTorques(design, train) },
    speed: motor ? train.steady(motor) : 0,
    faults: new Set(issues.filter((i) => i.level === 'error').flatMap((i) => i.parts)),
  };
  known.set(design, made);
  return made;
}

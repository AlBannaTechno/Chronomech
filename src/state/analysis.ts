import { type Design, isEngine } from '../engine/design';
import { blocksOf, type Staff, staffsOf } from '../engine/frame';
import { type Advice, adviceFor } from '../engine/join';
import { fullTorques, type Issue, reviewOf } from '../engine/review';
import { type Strength, strengthOf } from '../engine/strength';
import { Train } from '../engine/train';

export interface Analysis {
  train: Train;
  issues: Issue[];
  staffs: Staff[];
  /** Torque in every arbor when the source pulls as hard as it can, N·m. */
  torques: Map<string, number>;
  /** Speed of the driving arbor under load, rpm. Zero without a motor or crank. */
  speed: number;
  /** Speed of an arbor or loose gear once sources and loads balance, rpm. */
  speedOf: (body: string) => number;
  /** Stresses, forces and losses, worked out when somebody asks. */
  strength: () => Strength;
  /** What keeps it from turning, or the next step towards that. */
  advice: () => Advice | null;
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
  const motor = design.parts.find(isEngine);
  const staffs = staffsOf(design);
  let strength: Strength | null = null;
  let advice: Advice | null | undefined;
  const made: Analysis = {
    ...{ train, issues, staffs, torques: fullTorques(design, train) },
    speed: motor ? train.steady(motor) : 0,
    speedOf: (body) => train.steadyOf(body),
    strength: () => {
      strength ??= strengthOf(design, train, (id) => {
        const lying = design.arbors.find((a) => a.id === id && a.lying);
        if (lying) return blocksOf(design, lying).map((at, i) => ({ at, name: `block ${i + 1}` }));
        const bearings = staffs.find((s) => s.id === id)?.bearings ?? [];
        return bearings.map((p) => ({ at: p.z + p.thickness / 2, name: p.name }));
      });
      return strength;
    },
    advice: () => {
      if (advice === undefined) advice = adviceFor(design, train);
      return advice;
    },
    faults: new Set(issues.filter((i) => i.level === 'error').flatMap((i) => i.parts)),
  };
  known.set(design, made);
  return made;
}

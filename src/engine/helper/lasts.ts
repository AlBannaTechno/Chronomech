import type { Design, MaterialId } from '../design';
import { STANDARD_PRESSURE_ANGLE } from '../gear';
import { adviceFor } from '../join';
import { type Issue, reviewOf } from '../review';
import { DAYS, hoursPerDay, strengthFor, WANTED_YEARS } from '../strength';
import { remediesFor } from '../strong/improve';
import { happens, type Weak } from '../strong/life';
import { type MeshLoad, perHour, rateMesh, type Toothed } from '../strong/teeth';
import { rateWorm, type WormSet } from '../strong/worm';
import { Train } from '../train';

export const issuesOf = (design: Design): Issue[] => reviewOf(design, new Train(design));

/** Hours that a machine turns in the years that it should last, at eight hours a day. */
const WANTED = WANTED_YEARS * DAYS * 8;
/** A motor pushes unevenly, ISO 6336-6. */
const SHOCKS = 1.25;
/** How many times the load a tooth takes, since the shafts between the gears are not known yet. */
const SPARE = 1.2;
const RPM = Math.PI / 30;

/** One gear of a pair, with what it has to carry in N·m and rpm. */
export interface Loaded {
  teeth: number;
  torque: number;
  rpm: number;
  material: MaterialId;
  helix?: number;
  /** Gears that it carries the load with at the same time, as a sun with three planets does. */
  shared?: number;
}

/** Whether a pair carries its load for as long as it should. The gears are `wide` modules wide. */
export function carries(pair: readonly [Loaded, Loaded], module: number, wide: number): boolean {
  const gears = pair.map(
    (g): Toothed => ({
      ...{ teeth: g.teeth, module, width: wide * module, material: g.material, helix: g.helix ?? 0 },
      pressureAngle: STANDARD_PRESSURE_ANGLE,
    }),
  ) as [Toothed, Toothed];
  const forceOf = (g: Loaded) => (2000 * Math.abs(g.torque)) / (g.teeth * module) / (g.shared ?? 1);
  const load: MeshLoad = {
    force: Math.max(...pair.map(forceOf)),
    speed: (pair[0].teeth * module * pair[0].rpm * RPM) / 2000,
    ...{ shocks: SHOCKS, dry: false },
  };
  const duty = pair.map((g) => ({ each: perHour(g.rpm * RPM, g.shared), both: false }));
  return rateMesh(gears, load, duty as [(typeof duty)[0], (typeof duty)[0]], WANTED).every(({ spare }) =>
    Object.values(spare).every((s) => s >= SPARE),
  );
}

/** Whether a worm and its wheel last, and stay cool enough. `rpm` is the speed of the wheel. */
export function wormCarries(set: WormSet, { torque, rpm }: { torque: number; rpm: number }): boolean {
  const turns = ((rpm * set.teeth) / set.starts) * RPM;
  const lost = torque * rpm * RPM * 0.45;
  const { hours, warm } = rateWorm(set, { torque: torque * SHOCKS, turns, lost });
  return Math.min(hours.contact, hours.wear) > WANTED * SPARE && warm < 90;
}

const firstOf = (design: Design): Weak | undefined => strengthFor(design, new Train(design)).weak[0];
const yearsOf = (design: Design, weak: Weak) => weak.hours / DAYS / hoursPerDay(design);

/** Changes to try before a design has to do as it is. */
const TRIES = 10;

/** Improves what gives way first until all of it lasts, with the changes that a person is offered as buttons. */
export function durable(design: Design): Design {
  let now = design;
  for (let i = 0; i < TRIES; i++) {
    const train = new Train(now);
    const [weak] = strengthFor(now, train).weak;
    if (!weak || yearsOf(now, weak) >= WANTED_YEARS) break;
    const faults = issuesOf(now).length;
    const helps = remediesFor(now, train, weak).filter(
      (r) => issuesOf(r.design).length <= faults && !adviceFor(r.design, new Train(r.design)),
    );
    const enough = helps.find((r) => r.hours / DAYS / hoursPerDay(now) >= WANTED_YEARS);
    const next = enough ?? helps.sort((a, b) => b.hours - a.hours)[0];
    if (!next) break;
    now = next.design;
  }
  return now;
}

/** How long it lasts, in one sentence, and whether that is long enough. */
export function lifeOf(design: Design): { fact?: string; miss?: string } {
  const weak = firstOf(design);
  if (!weak) return {};
  const perDay = hoursPerDay(design);
  const use = perDay === 24 ? 'Running day and night' : `Running ${perDay} hours a day`;
  if (yearsOf(design, weak) > 100) return { fact: `${use}, all of it lasts more than 100 years.` };
  const say = `${use}, what gives way first is this: ${weak.name}, ${happens(weak, perDay)}.`;
  return yearsOf(design, weak) >= WANTED_YEARS ? { fact: say } : { miss: say };
}

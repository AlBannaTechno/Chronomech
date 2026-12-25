import { type Design, isLoose } from '../engine/design';
import { beltWrap, stepOf } from '../engine/parts/belt';
import type { Swing } from '../engine/parts/governor';
import { MOON_TURNS } from '../engine/parts/planet';
import { slideAt } from '../engine/parts/rack';
import { Simulation, STEP } from './simulation';

const TAU = Math.PI * 2;
/** Long enough for a motor to come up to speed, seconds. */
export const RUN_UP = 3;
/** Nobody sees a wheel jump by this much, rad. */
const CLOSE = 0.006;
const offBy = (a: number, b: number) => Math.abs((((a - b) % TAU) + TAU + Math.PI) % TAU) - Math.PI;

/** Where everything is: angles that repeat, and places that do not. */
function pose(sim: Simulation, design: Design) {
  const bodies = [...design.arbors.map((a) => a.id), ...design.parts.filter(isLoose).map((p) => p.id)];
  const angles = bodies.map((id) => sim.position(id));
  const places: number[] = [];
  for (const p of design.parts) {
    angles.push(...Object.values(sim.motion(p)));
    if (p.kind === 'escapement') {
      const { balance, lever, wheel } = sim.action(p);
      angles.push(balance, lever, wheel);
    }
    // What moves along something, or is wound up, is not back where it was after a whole turn.
    const turned = sim.turned(p.arborId);
    if (p.kind === 'rack') places.push((slideAt(p, turned) * TAU) / p.travel);
    if (p.kind === 'spring' || p.kind === 'weight' || (p.kind === 'brake' && p.type === 'hoist'))
      places.push(turned);
    // Things with a gear of their own, and the arms that lift with the balls.
    if (p.kind === 'governor') {
      angles.push(turned * p.gear);
      places.push(sim.inside<Swing>(p.id)?.angle ?? 0);
    }
    if (p.kind === 'planet' && p.moon) angles.push(turned * MOON_TURNS);
    // A belt has three seams.
    const wrap = p.kind === 'belt' && beltWrap(p, design);
    if (wrap) angles.push((turned * stepOf(p, p.step ?? 0)[0] * 3 * TAU) / wrap.length);
  }
  return { angles, places };
}

/**
 * How long it takes until everything is back where it was, in seconds of the video. Null when that takes too
 * long, or when nothing turns.
 */
export function loopOf(design: Design, pace: number, longest: number): number | null {
  const sim = new Simulation();
  sim.forward(design, RUN_UP / STEP, pace);
  const first = pose(sim, design);
  let before = first;
  sim.forward(design, 1, pace);
  let now = pose(sim, design);
  // The one that turns fastest says between which two steps it is.
  const speeds = now.angles.map((a, i) => Math.abs(a - (before.angles[i] as number)));
  const lead = speeds.indexOf(Math.max(...speeds));
  // Standing still, or too fast to be seen turning.
  if (lead < 0 || (speeds[lead] as number) < 1e-6 || (speeds[lead] as number) > 1) return null;
  const turned = (a: typeof now) => ((a.angles[lead] as number) - (first.angles[lead] as number)) / TAU;
  for (let step = 1; step * STEP < longest; step++) {
    const [from, to] = [turned(before), turned(now)];
    if (step > 1 && Math.floor(from) !== Math.floor(to) && Math.abs(to) > 0.5) {
      const whole = Math.round((from + to) / 2);
      const share = (whole - from) / (to - from);
      const at = (list: 'angles' | 'places', i: number) => {
        const [a, b] = [before[list][i] as number, now[list][i] as number];
        // Something that has just passed twelve did not go all the way back.
        return Math.abs(b - a) > Math.PI ? b : a + (b - a) * share;
      };
      const back =
        first.angles.every((a, i) => Math.abs(offBy(at('angles', i), a)) < CLOSE) &&
        first.places.every((a, i) => Math.abs(at('places', i) - a) < CLOSE);
      if (back) return (step - 1 + share) * STEP;
    }
    before = now;
    sim.forward(design, 1, pace);
    now = pose(sim, design);
  }
  return null;
}

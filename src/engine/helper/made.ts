import type { Design } from '../design';
import { durable, issuesOf } from './lasts';

/** A design that was made for a wish, with what to say about it. */
export interface Made {
  design: Design;
  /** How it performs, in plain sentences. */
  facts: string[];
  /** Where it falls short of the wish, and why. */
  misses: string[];
}

/** The best way that was found, and how much is left to correct in it. */
export interface Best<P> {
  design: Design;
  plan: P;
  faults: number;
}

/** How many ways to build something are tried before the best one so far has to do. */
const TRIES = 24;

const weigh = (design: Design) =>
  issuesOf(design).reduce((sum, i) => sum + (i.level === 'error' ? 100 : 1), 0);

/**
 * Builds one plan after the other until nothing is left to correct. When there is always something, the one
 * with the least of it wins, but a design with an error is never handed out.
 */
export function best<P>(plans: Iterable<P>, build: (plan: P) => Design | null): Best<P> | null {
  let found: Best<P> | null = null;
  let least = 100;
  let tries = 0;
  for (const plan of plans) {
    if (tries++ === TRIES) break;
    let design = build(plan);
    if (!design) continue;
    let faults = weigh(design);
    if (faults > 0) {
      const better = durable(design);
      if (better !== design) [design, faults] = [better, weigh(better)];
    }
    if (faults >= least) continue;
    [found, least] = [{ design, plan, faults }, faults];
    if (faults === 0) break;
  }
  return found;
}

export const round = (v: number, digits = 2) => Number(v.toFixed(digits));
/** Thousands with a comma, and no more digits than are worth reading. */
export const many = (v: number) =>
  (Math.abs(v) >= 100 ? Math.round(v) : Number(v.toPrecision(3))).toLocaleString('en');

/** Two days and more read better in days. */
export function plainTime(hours: number): string {
  const days = hours / 24;
  if (days >= 3) return `${Number(days.toFixed(days >= 10 || days % 1 < 0.05 ? 0 : 1))} days`;
  const h = Number(hours.toFixed(hours < 10 ? 1 : 0));
  return `${h} ${h === 1 ? 'hour' : 'hours'}`;
}

import type { Vec2 } from '../gear';

/** A loop around two wheels, as a belt or a chain runs. It starts where it meets the first wheel. */
export interface Wrap {
  length: number;
  /** Angles that the loop lies around each wheel, radians. */
  arcs: [number, number];
  /** Where the loop meets each wheel, as an angle around it. */
  from: [number, number];
  /** Length of a free run. */
  run: number;
  /** A place along the loop, and the direction in which it runs there. */
  at: (s: number) => { x: number; y: number; angle: number };
}

/**
 * The loop runs the way it does when the first wheel turns anticlockwise. The second wheel stands at `to`.
 * A crossed one turns that wheel the other way.
 */
export function wrapOf(ra: number, rb: number, to: { x: number; y: number }, crossed = false): Wrap {
  const distance = Math.hypot(to.x, to.y) || 1;
  const way = Math.atan2(to.y, to.x);
  const lean = Math.acos(Math.max(-1, Math.min(1, (crossed ? ra + rb : ra - rb) / distance)));
  const run = distance * Math.sin(lean);
  const first = 2 * Math.PI - 2 * lean;
  const second = crossed ? first : 2 * lean;
  const from: [number, number] = [way + lean, crossed ? way - lean + Math.PI : way - lean];
  const [a, b] = [ra * first, rb * second];
  const length = a + b + 2 * run;
  const spin = crossed ? -1 : 1;
  const onFirst = (t: number) => {
    const angle = from[0] + t / ra;
    return { x: ra * Math.cos(angle), y: ra * Math.sin(angle), angle: angle + Math.PI / 2 };
  };
  const onSecond = (t: number) => {
    const angle = from[1] + (spin * t) / rb;
    return {
      ...{ x: to.x + rb * Math.cos(angle), y: to.y + rb * Math.sin(angle) },
      angle: angle + (spin * Math.PI) / 2,
    };
  };
  const straight = (start: { x: number; y: number; angle: number }, t: number) => ({
    ...{ x: start.x + t * Math.cos(start.angle), y: start.y + t * Math.sin(start.angle) },
    angle: start.angle,
  });
  return {
    ...{ length, run, from, arcs: [first, second] },
    at: (place) => {
      const s = ((place % length) + length) % length;
      if (s < a) return onFirst(s);
      if (s < a + run) return straight(onFirst(a), s - a);
      if (s < a + run + b) return onSecond(s - a - run);
      return straight(onSecond(b), s - a - run - b);
    },
  };
}

/** The two edges of a band of some thickness that runs along a loop. */
export function bandOf(wrap: Wrap, thickness: number, count = 160): [Vec2[], Vec2[]] {
  const edge = (side: number) =>
    Array.from({ length: count }, (_, i): Vec2 => {
      const { x, y, angle } = wrap.at((i / count) * wrap.length);
      return [x + side * Math.sin(angle), y - side * Math.cos(angle)];
    });
  return [edge(thickness / 2), edge(-thickness / 2)];
}

/** Places along both free runs, for finding what is in their way. */
export function runPoints(wrap: Wrap, step: number): { x: number; y: number }[] {
  const count = Math.max(2, Math.min(24, Math.ceil(wrap.run / step)));
  const { x, y } = wrap.at(0);
  const around = Math.hypot(x, y) * wrap.arcs[0];
  return [around, wrap.length - wrap.run].flatMap((start) =>
    Array.from({ length: count }, (_, i) => wrap.at(start + ((i + 0.5) / count) * wrap.run)),
  );
}

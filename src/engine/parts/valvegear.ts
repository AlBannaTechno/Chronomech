import type { Point } from '../design';

/**
 * The small rods that move the valve of a locomotive, after Egide Walschaerts, 1844. Everything is counted from the
 * axle: x towards the cylinder, and y towards the valve above it. The angle of the crank runs the same way.
 */
export interface ValveGear {
  /** Height of the valve. */
  high: number;
  /** The lever hangs on the valve: how far its upper end is above that, and its lower end below the piston rod. */
  lap: number;
  low: number;
  /** From the crosshead to the lower end of the lever. */
  union: number;
  /** Where the valve rod ends in the middle of its way. */
  spindle: number;
  /** The link that swings: its pivot, how far down its foot is, and where the radius rod takes hold of it. */
  pivot: Point;
  foot: number;
  drop: number;
  /** The small crank on the pin of the wheel, how far it is from the large one, and its rod. */
  small: number;
  quarter: number;
  eccentric: number;
  /** Length of the lever, and of the rod from the link to it. */
  lever: number;
  radius: number;
}

/** For an engine with a bore, a crank and a rod, whose crank turns `way` round. */
export function valveGear(bore: number, crank: number, rod: number, way: 1 | -1): ValveGear {
  const [high, lap, low] = [bore * 0.95, bore * 0.13, bore * 0.5];
  const union = crank * 0.85;
  const spindle = rod + union;
  const [drop, foot] = [crank * 0.36, crank * 0.95];
  const pivot = { x: spindle - Math.max(crank * 2.5, bore * 1.8), y: high + lap + drop };
  return {
    ...{ high, lap, low, union, spindle, pivot, foot, drop },
    ...{ small: crank * 0.36, quarter: (-way * Math.PI) / 2 },
    eccentric: Math.hypot(pivot.x, pivot.y - foot),
    ...{ lever: high + lap + low, radius: spindle - pivot.x },
  };
}

/** Where the joints are when the crank stands at an angle and the crosshead at a place. */
export function valvePose(g: ValveGear, angle: number, cross: number) {
  const tip = { x: g.small * Math.cos(angle + g.quarter), y: g.small * Math.sin(angle + g.quarter) };
  // The foot of the link is where its rod can reach it.
  const [dx, dy] = [tip.x - g.pivot.x, tip.y - g.pivot.y];
  const d = Math.hypot(dx, dy);
  const bend = Math.acos(
    Math.max(-1, Math.min(1, (g.foot ** 2 + d ** 2 - g.eccentric ** 2) / (2 * g.foot * d))),
  );
  /** Way from the pivot to the foot. */
  const down = Math.atan2(dy, dx) + bend;
  const on = (far: number) => ({
    x: g.pivot.x + far * Math.cos(down),
    y: g.pivot.y + far * Math.sin(down),
  });
  const block = on(g.drop);
  const hook = { x: cross, y: -g.low };
  // The lever adds a little of the way of the piston to that of the link. How it leans depends on the two rods that
  // hold it, and they on how it leans, so a few rounds find where all three meet.
  const reach = (length: number, rise: number) => Math.sqrt(Math.max(0, length ** 2 - rise ** 2));
  const top = { x: block.x + g.radius, y: g.high + g.lap };
  let lean = 0;
  for (let i = 0; i < 6; i++) {
    const under = hook.x + reach(g.union, top.y - g.lever * Math.cos(lean) - hook.y);
    lean = Math.asin(Math.max(-0.9, Math.min(0.9, (under - top.x) / g.lever)));
    top.y = g.high + g.lap * Math.cos(lean);
    top.x = block.x + reach(g.radius, top.y - block.y);
  }
  return {
    ...{ tip, down, block, top, foot: on(g.foot) },
    valve: top.x + g.lap * Math.sin(lean),
    under: { x: top.x + g.lever * Math.sin(lean), y: top.y - g.lever * Math.cos(lean) },
    hook,
  };
}

/** The two joints of each of its rods. */
export const rodsAt = (
  pose: ReturnType<typeof valvePose>,
): Record<'eccentric' | 'radius' | 'union' | 'lever', [Point, Point]> => ({
  eccentric: [pose.tip, pose.foot],
  radius: [pose.block, pose.top],
  union: [pose.hook, pose.under],
  lever: [pose.top, pose.under],
});

import { addOutside, linkedTo } from '../compose';
import { type Arbor, arborOf, type Design, type Part } from '../design';
import type { Disc } from '../frame';
import type { Advice } from '../join';
import type { Effort } from '../joint';
import { circle } from '../outline';
import { GRAVITY } from '../regulator';
import type { Solid } from '../solids';
import { add, along, axisOf, cross } from '../space';
import { Train } from '../train';
import { box, placed } from './bodies';
import { upIn } from './lever';
import { fine, plain, sizeOf, tidy } from './size';
import type { SteamPart } from './steam';
import { type Body, type Field, MACHINES, type OnArbor, type SpecOf } from './types';

/**
 * A governor with two balls. They swing out as it turns faster and lift a sleeve, and a link from the sleeve
 * closes the valve of the engine. Below hangs a second pair of arms of the same length.
 */
export interface GovernorPart extends OnArbor {
  kind: 'governor';
  /** kg of one ball. */
  ball: number;
  /** Length of each of the four arms, mm. */
  arm: number;
  /** Speed of its arbor that it holds, rpm. The weight on the sleeve follows from it. */
  rpm: number;
  /** Turns of the balls for one of the arbor, through the small gears at the foot. */
  gear: number;
  /** Share by which the speed falls from a shut valve to an open one. */
  band: number;
  /** What the oil in a small pot does against the sleeve, N for each m/s. */
  damping: number;
}

const RAD = Math.PI / 30;
const DEG = Math.PI / 180;
/** How far the arms stand out at the speed it holds, how far when at rest, and what is left above, rad. */
const HELD = 37 * DEG;
const REST = 14 * DEG;
const SPARE = 7 * DEG;
/** The longest step in which the balls are followed, seconds. */
const STEP = 5e-4;
const LEAD = 11340;
const IRON = 7200;

/** Engines that have a valve, a sluice or a switch that a rod can close. */
const VALVED = new Set<Part['kind']>(['steam', 'motor', 'waterwheel']);

/** Angles of the arms with the valve open and shut. The band says how far they are apart. */
export function swingOf(p: Pick<GovernorPart, 'band'>) {
  const ratio = (1 + p.band) ** 2;
  const half = Math.min(18 * DEG, Math.atan((ratio - 1) / ((ratio + 1) * Math.tan(HELD))));
  return { open: HELD - half, shut: HELD + half, rest: REST, most: HELD + half + SPARE };
}
/** Speed of the balls when it holds its speed, rad/s. */
export const spinOf = (p: Pick<GovernorPart, 'rpm' | 'gear'>) => p.rpm * RAD * p.gear;
/** kg that have to press on the sleeve, so that the balls stand at their place at the speed it holds. */
export const sleeveMass = (p: GovernorPart) =>
  p.ball * ((spinOf(p) ** 2 * p.arm * Math.cos(HELD)) / 1000 / GRAVITY - 1);
/** Speed of the arbor at which the balls stand still at some angle, rad/s. */
export function speedAt(p: GovernorPart, angle: number): number {
  const load = Math.max(0, sleeveMass(p));
  return Math.sqrt(((p.ball + load) * GRAVITY) / (p.ball * (p.arm / 1000) * Math.cos(angle))) / p.gear;
}
/** The slowest speed of the arbor at which its bare balls would stand out far enough, rpm. */
const slowest = (p: GovernorPart) => Math.sqrt(GRAVITY / ((p.arm / 1000) * Math.cos(HELD))) / p.gear / RAD;

/** Share of the valve that is open at an angle of the arms. */
export function opening(p: GovernorPart, angle: number): number {
  const { open, shut } = swingOf(p);
  return Math.min(1, Math.max(0, (shut - angle) / (shut - open)));
}
/** The same at a steady speed of the arbor, and how it changes. */
export function steadyOpening(p: GovernorPart, speed: number): [number, number] {
  const v = Math.abs(speed);
  if (v < 1e-9) return [1, 0];
  const at0 = speedAt(p, 0);
  const cos = (at0 / v) ** 2;
  if (cos >= 1) return [1, 0];
  const angle = Math.acos(cos);
  const share = opening(p, angle);
  if (share <= 0 || share >= 1) return [share, 0];
  const { open, shut } = swingOf(p);
  // How fast the arms rise with the speed.
  const rise = (2 * cos) / (v * Math.sin(angle));
  return [share, -rise / (shut - open)];
}

/** Where the arms stand, and how fast they rise, rad and rad/s. */
export interface Swing {
  angle: number;
  speed: number;
}
export const atRest = (): Swing => ({ angle: REST, speed: 0 });

/** Mass that has to move for the arms to swing, kg·m², at an angle. The balls go out, and the sleeve goes up. */
const swinging = (p: GovernorPart, angle: number) => {
  const l = p.arm / 1000;
  const load = Math.max(0, sleeveMass(p));
  return 2 * p.ball * l * l + 4 * load * l * l * Math.sin(angle) ** 2;
};
/** What pushes the arms out, N·m, at a speed of the balls. */
function pushOut(p: GovernorPart, { angle, speed }: Swing, spin: number): number {
  const l = p.arm / 1000;
  const load = Math.max(0, sleeveMass(p));
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  return (
    2 * p.ball * l * l * spin * spin * s * c -
    2 * (p.ball + load) * GRAVITY * l * s -
    4 * load * l * l * s * c * speed * speed -
    4 * p.damping * l * l * s * s * speed
  );
}

/** Moves the balls on for `dt` seconds by their equation of motion, with the arbor at some speed, rad/s. */
export function swingOn(p: GovernorPart, now: Swing, arbor: number, dt: number) {
  const { rest, most } = swingOf(p);
  const spin = Math.abs(arbor) * p.gear;
  const steps = Math.max(1, Math.ceil(dt / STEP));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    now.speed += (pushOut(p, now, spin) / swinging(p, now.angle)) * h;
    now.angle += now.speed * h;
    if (now.angle <= rest) Object.assign(now, { angle: rest, speed: Math.max(0, now.speed) });
    if (now.angle >= most) Object.assign(now, { angle: most, speed: Math.min(0, now.speed) });
  }
}

/** The speed of its arbor with the valve half open, rad/s. */
export const heldBy = (p: GovernorPart) => (sleeveMass(p) < 0 ? 0 : speedAt(p, HELD));

/** Share of its greatest push that an engine loses in its own bearings. */
const IDLE = 0.01;

/** What the governor of a mechanism does to its engines: it holds back their push, never what brakes them. */
export function throttled(
  efforts: Effort[],
  p: GovernorPart,
  now: Swing,
  way: (body: string) => 1 | -1,
  ratio: (body: string) => number,
): Effort[] {
  return efforts.map((e) => {
    const [term] = e.terms;
    if (!e.part || !term || !VALVED.has(e.part.kind) || e.terms.length !== 1) return e;
    const turns = way(term.body);
    const pace = Math.abs(ratio(p.arborId) / (ratio(term.body) || 1));
    return {
      ...e,
      at: (speed, angle) => {
        const [torque, slope] = e.at(speed, angle);
        if (torque * turns < 0) return [torque, slope];
        // While it runs the balls say how far the valve is open. For what comes out in the end, their speed does.
        if (angle !== null) {
          const share = opening(p, now.angle);
          // An engine that gets nothing still has to turn itself, so that it slows down in the end.
          const drag = Math.abs(e.at(0, null)[0]) * IDLE * (1 - share) * (speed * turns > 0 ? turns : 0);
          return [torque * share - drag, slope * share];
        }
        const [share, change] = steadyOpening(p, speed * pace);
        if (share <= 0) {
          // Nothing pushes any more. The slope is that of the valve on its way shut, which leads the search back.
          const least = Math.abs(e.at(0, null)[0]) * 1e-6;
          const { open, shut } = swingOf(p);
          const band = Math.abs((speedAt(p, shut) - speedAt(p, open)) / pace);
          return [-turns * least, -Math.abs(torque) / band];
        }
        return [torque * share, slope * share + Math.abs(torque) * change * pace];
      },
    };
  });
}

/** The governor that hangs in the same train as an arbor, if there is one. */
export const governorOf = (design: Design, arborId: string): GovernorPart | undefined => {
  if (!design.parts.some((p) => p.kind === 'governor')) return undefined;
  const near = linkedTo(design, arborId);
  return design.parts.find((p): p is GovernorPart => p.kind === 'governor' && near.has(p.arborId));
};

/**
 * Whether it settles, by the rule that Vyshnegradsky found in 1876. Below one, the balls answer too late and
 * the engine hunts: it runs faster and slower without an end.
 */
export function calm(design: Design, train: Train, p: GovernorPart): number | null {
  const home = train.mechanism(p.arborId);
  const pace = train.ratio(p.arborId);
  if (!home || home.locked || pace === 0) return null;
  const engines = home.efforts.flatMap(({ part }) =>
    part && VALVED.has(part.kind) && train.ratio(part.arborId) !== 0 ? [part] : [],
  );
  if (engines.length === 0) return null;
  const per = (id: string) => Math.abs(train.ratio(id) / pace) / p.gear;
  // All that turns, and all that pushes, as the balls feel it.
  const inertia = home.nodes.reduce((sum, n) => sum + n.inertia * per(n.id) ** 2, 0);
  const push = home.efforts.reduce((sum, e) => {
    if (!e.part || !engines.includes(e.part)) return sum;
    const speed = speedAt(p, HELD) * Math.abs(train.ratio(e.part.arborId) / pace);
    const raw = PUSH(e.part, design, speed);
    return sum + raw * per(e.part.arborId);
  }, 0);
  const { open, shut } = swingOf(p);
  const l = p.arm / 1000;
  const [s, c, spin] = [Math.sin(HELD), Math.cos(HELD), spinOf(p)];
  const brakes = 4 * p.damping * l * l * s * s;
  const stiff = 2 * p.ball * l * l * spin * spin * s * s;
  const pushes = 4 * p.ball * l * l * spin * s * c;
  const falls = push / (shut - open) / inertia;
  return (brakes * stiff) / (swinging(p, HELD) * pushes * falls);
}
/** Torque of an engine with its valve open, at a speed, N·m. */
const PUSH = (part: Part, design: Design, speed: number): number => {
  const alone = new Train({ ...design, parts: [{ ...part, reverse: false } as Part] });
  const [effort] = alone.mechanisms.flatMap((m) => m.efforts);
  const way = alone.way(part.arborId);
  return Math.abs(effort?.at(speed * way, null)[0] ?? 0);
};

/** Damping that keeps it calm with room to spare. */
const enough = (p: GovernorPart, now: number) => Number(((p.damping * 4) / now).toPrecision(2));
/** What suits the balls by themselves: they come to rest without swinging past. */
const suits = (p: Omit<GovernorPart, 'id' | 'name' | 'arborId' | 'damping' | 'at'>) => {
  const own = p as GovernorPart;
  const l = p.arm / 1000;
  const s = Math.sin(HELD);
  const stiff = 2 * p.ball * l * l * spinOf(p) ** 2 * s * s;
  return Number(((1.4 * Math.sqrt(stiff * swinging(own, HELD))) / (4 * l * l * s * s)).toPrecision(2));
};

/** Whether its spindle stands across the arbor, driven by bevel gears at its foot. */
export const isAcross = (design: Pick<Design, 'pose'>, arbor: Arbor) => upIn(design, arbor) !== null;

/** Sizes along the spindle, from the arbor, or from the lower end of the part, mm. */
export function governorSizes(p: GovernorPart) {
  const { rest, most } = swingOf(p);
  const l = p.arm;
  const ball = Math.min(l * 0.42, ((3 * p.ball) / (4 * Math.PI * IRON)) ** (1 / 3) * 1000);
  const load = Math.max(0, sleeveMass(p));
  const [foot, rod] = [l * 0.3, l * 0.05];
  // The weight hangs under the sleeve as a drum of lead, clear of the arms.
  const wide = Math.max(rod * 3, l * 0.26);
  const high = Math.min(l * 0.5, Math.max(l * 0.08, (load / (LEAD * Math.PI * (wide / 1000) ** 2)) * 1000));
  const low = foot * 1.55;
  const top = low + high + 2 * l * Math.cos(rest) + l * 0.14;
  return {
    ...{ ball, foot, rod, wide, high, top, low },
    /** Half the way between the two arms where they are hung. */
    ear: rod * 1.4,
    out: l * Math.sin(most) + ball + rod * 1.4,
    whole: top + l * 0.12,
  };
}
/** Height of the balls and of the sleeve above the arbor. */
export function heightsAt(p: GovernorPart, angle: number) {
  const { top } = governorSizes(p);
  const drop = p.arm * Math.cos(angle);
  return { ball: top - drop, sleeve: top - 2 * drop, out: p.arm * Math.sin(angle) };
}

/** The steam engines whose valve it closes with a rod. */
export const enginesOf = (design: Design, p: GovernorPart): SteamPart[] => {
  const near = linkedTo(design, p.arborId);
  const steam = design.parts.filter((q): q is SteamPart => q.kind === 'steam' && near.has(q.arborId));
  return governorOf(design, p.arborId)?.id === p.id ? steam : [];
};

/** The room in which the balls turn, when their spindle stands across the arbor. */
function room(p: GovernorPart, arbor: Arbor, up: number): Solid {
  const home = axisOf(arbor);
  const d = add(add([0, 0, 0], home.u, Math.cos(up)), home.v, Math.sin(up));
  const s = governorSizes(p);
  return {
    ...{ id: p.id, arborId: `${p.id}/spindle`, shaft: false, lying: arbor.lying === undefined },
    ...{ low: s.low, high: s.whole, wide: [s.out, s.out] as [number, number] },
    axis: { o: along(home, p.at), u: home.d, v: cross(d, home.d), d },
  };
}

const known = new WeakMap<Design, Train>();
const trainOf = (design: Design) => {
  const train = known.get(design) ?? new Train(design);
  known.set(design, train);
  return train;
};

const share = (v: number) => `${Number(v.toPrecision(3))} rpm`;

export const governor: SpecOf<'governor'> = {
  label: 'Governor',
  tool: {
    label: 'Governor',
    shelf: 'Power',
    kinds: MACHINES,
    text: 'Two balls that swing out as it runs faster, and close the valve of the engine that drives it',
    words:
      'centrifugal flyball watt regulator speed control throttle steam engine balls sleeve hunting droop',
  },
  add: (design, arborId) => {
    const train = trainOf(design);
    const arm = tidy(design.kind === 'large' ? 240 : 60 * sizeOf(design));
    const runs = Math.abs(train.steadyOf(arborId)) || Math.abs(100 * (train.ratio(arborId) || 1));
    const rpm = Number((runs * 0.9).toPrecision(2));
    // Turning so fast that the sleeve needs three times the weight of a ball.
    const spin = Math.sqrt((4 * GRAVITY) / ((arm / 1000) * Math.cos(HELD))) / RAD;
    const gear = Math.max(0.01, Number((spin / rpm).toPrecision(2)));
    const ball = Number((0.6 * (arm / 100) ** 3).toPrecision(2));
    const shape = { kind: 'governor' as const, ball, arm, rpm, gear, band: 0.08 };
    const made = addOutside(design, 'Governor', arborId, { ...shape, at: 0, damping: suits(shape) }, 1);
    const own = { ...(made.design.parts.find((p) => p.id === made.id) as GovernorPart) };
    const now = calm(made.design, new Train(made.design), own);
    if (now !== null && now < 2) own.damping = enough(own, now);
    const parts = made.design.parts.map((p) => (p.id === own.id ? own : p));
    return { ...made, design: { ...made.design, parts } };
  },
  numbers: {
    ...{ ball: [1e-6, 1e6], arm: [1e-2, 1e5], rpm: [1e-3, 1e7], gear: [1e-4, 1e4] },
    ...{ band: [1e-3, 1], damping: [0, 1e9] },
  },
  size: (p) => `Balls ${plain(p.ball)} kg, arms ${plain(p.arm)}`,
  outside: true,
  // Only the foot is around the arbor. The balls need their room along it, and turn in a body of their own.
  halfHeight: (p) => governorSizes(p).out,
  reach: (p) => governorSizes(p).foot,
  span: (p) => ({ low: p.at - governorSizes(p).foot, high: p.at + governorSizes(p).foot }),
  discs: (p, at, design): Disc[] => {
    const s = governorSizes(p);
    const base = { partId: p.id, staffId: p.arborId, gear: false, x: at.x, y: at.y };
    if (isAcross(design, arborOf(design, p.arborId)))
      return [{ ...base, radius: s.foot, low: p.at - s.foot, high: p.at + s.foot }];
    return [{ ...base, radius: s.out, low: p.at - s.foot, high: p.at + s.whole }];
  },
  // An arbor that points up carries the spindle straight on, and its discs already say so.
  still: (p, arbor, design) => {
    const up = upIn(design, arbor);
    return up === null ? [] : [room(p, arbor, up)];
  },
  inertia: (p) => 2 * p.ball * ((p.arm * Math.sin(HELD)) / 1000) ** 2 * p.gear ** 2,
  efforts: (p, { own }) => {
    const now = own(p.id, atRest);
    return [
      {
        ...{ terms: [{ body: p.arborId, k: 1 }], part: p },
        at: () => [0, 0],
        after: (dt, speed) => swingOn(p, now, speed, dt),
      },
    ];
  },
  bodies: (p, design) => {
    const s = governorSizes(p);
    const across = isAcross(design, arborOf(design, p.arborId));
    const { ball, sleeve, out } = heightsAt(p, HELD);
    const bore = arborOf(design, p.arborId).diameter / 2;
    if (across) {
      // Seen across its spindle, as it stands beside the arbor.
      const flat = (outline: Body['outline'], half: number): Body => ({
        outline: outline.map(([x, y]) => [-y, x]),
        ...{ holes: [], low: p.at - half, high: p.at + half },
      });
      const arm = (y: number, to: number, side: number): Body['outline'] => {
        const length = Math.hypot(to - y, out);
        return placed(box(0, length, s.rod * 0.45), y, side * 0, Math.atan2(side * out, to - y));
      };
      return [
        {
          outline: circle(s.foot, 64),
          holes: [circle(Math.min(bore, s.foot * 0.8), 48)],
          low: p.at - s.foot,
          high: p.at + s.foot,
        },
        flat(box(s.foot * 0.9, s.whole, s.rod), s.rod),
        ...[-1, 1].flatMap((side) => [
          flat(arm(s.top, ball, side), s.rod * 0.4),
          flat(arm(sleeve, ball, side), s.rod * 0.4),
          flat(placed(circle(s.ball, 64), ball, side * out), s.ball),
        ]),
        flat(box(sleeve - s.high, sleeve, s.wide), s.wide),
      ];
    }
    const round = (r: number, low: number, high: number, x = 0): Body => ({
      ...{ outline: placed(circle(r, 64), x, 0), holes: [], low: p.at + low, high: p.at + high },
    });
    return [
      round(s.foot, -s.foot, s.foot),
      round(s.rod, s.foot, s.whole),
      round(s.wide, sleeve - s.high, sleeve),
      ...[-1, 1].map((side) => round(s.ball, ball - s.ball, ball + s.ball, side * out)),
    ];
  },
  review: (p, { design, train, say }) => {
    const [first] = design.parts.filter(
      (q) => q.kind === 'governor' && train.couldReach(q.arborId, p.arborId),
    );
    if (first && first.id !== p.id) {
      say('warning', `${first.name} holds the speed already. ${p.name} does nothing.`, p.id);
      return;
    }
    const mass = sleeveMass(p);
    if (mass < 0) {
      say(
        'error',
        `${p.name} turns too slowly for its balls to rise at ${plain(p.rpm)} rpm. It takes ${Math.ceil(slowest(p))} rpm, longer arms, or more turns of the balls for one of its arbor.`,
        p.id,
      );
      return;
    }
    const { diameter, name } = arborOf(design, p.arborId);
    if (diameter / 2 > governorSizes(p).foot * 0.9)
      say(
        'error',
        `${name} is too thick for the foot of ${p.name}. Give it longer arms, or a thinner arbor.`,
        p.id,
      );
    const home = train.mechanism(p.arborId);
    if (!home || home.sources.length === 0) return;
    if (!home.sources.some((s) => VALVED.has(s.kind))) {
      say(
        'warning',
        `${p.name} has no valve to close. It works with a steam engine, a motor or a water wheel.`,
        p.id,
      );
      return;
    }
    const free = train.steadyOf(p.arborId);
    if (free > 0 && free < speedAt(p, swingOf(p).open) / RAD)
      say(
        'warning',
        `${p.name} holds nothing back yet: its arbor only comes to ${share(free)}, below the ${share(p.rpm)} it holds.`,
        p.id,
      );
    const now = calm(design, train, p);
    if (now !== null && now < 1)
      say(
        'warning',
        `${p.name} hunts: the engine will run faster and slower without coming to rest. Give it lighter balls, more damping or a heavier flywheel.`,
        p.id,
      );
  },
  advice: (p, design, train): Advice | null => {
    if (sleeveMass(p) < 0) return null;
    const now = calm(design, train, p);
    if (now === null || now >= 1 || p.damping <= 0) return null;
    const damping = enough(p, now);
    return {
      ...{ stuck: false, title: `${p.name} answers too late, so the speed goes up and down` },
      text: 'More oil in the pot under the sleeve slows the balls down, and the engine comes to rest at one speed.',
      parts: [p.id],
      fix: {
        label: 'Give it enough damping',
        make: () => ({
          design: { ...design, parts: design.parts.map((q) => (q.id === p.id ? { ...p, damping } : q)) },
          id: p.id,
        }),
      },
    };
  },
  fields: (p, design): Field<GovernorPart>[] => {
    const mass = sleeveMass(p);
    const { open, shut } = swingOf(p);
    const now = calm(design, trainOf(design), p);
    return [
      {
        type: 'number',
        ...{ label: 'Speed it holds', value: p.rpm, unit: 'rpm', min: 0.1, step: 5 },
        to: (rpm) => ({ rpm }),
      },
      {
        type: 'number',
        ...{ label: 'Mass of a ball', value: p.ball, unit: 'kg', min: 0.001, step: 0.5 },
        to: (ball) => ({ ball }),
      },
      { type: 'number', ...fine(design), label: 'Length of an arm', value: p.arm, to: (arm) => ({ arm }) },
      {
        type: 'fact',
        ...{
          label: 'Weight on the sleeve',
          text: mass < 0 ? 'Turns too slowly' : `${plain(Number(mass.toPrecision(3)))} kg`,
        },
        bad: mass < 0,
      },
      {
        type: 'fact',
        label: 'Between full and no load',
        text: `${Number((speedAt(p, open) / RAD).toPrecision(3))} to ${share(speedAt(p, shut) / RAD)}`,
      },
      ...(now === null
        ? []
        : [
            {
              type: 'fact' as const,
              label: 'Hunting',
              text: now < 1 ? 'Swings up and down' : now < 2 ? 'Comes to rest slowly' : 'Comes to rest',
              bad: now < 1,
            },
          ]),
      {
        type: 'number',
        ...{ label: 'Speed gives way by', value: tidy(p.band * 100), unit: '%', min: 1, max: 60, step: 1 },
        ...{ deep: true, to: (v: number) => ({ band: v / 100 }) },
      },
      {
        type: 'number',
        ...{ label: 'Damping by the oil pot', value: p.damping, unit: 'N·s/m', min: 0, step: 10, deep: true },
        to: (damping) => ({ damping }),
      },
      {
        type: 'number',
        ...{ label: 'Turns of the balls for one of the arbor', value: p.gear, min: 0.01, step: 0.05 },
        ...{ deep: true, to: (gear: number) => ({ gear }) },
      },
    ];
  },
};

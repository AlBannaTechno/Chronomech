import { arborOf, coneAngle, type Design, type GearPart, isGear, leadAngle, wormRadius } from './design';
import { pitchRadius } from './gear';
import { type Axis, add, along, angleIn, axisOf, closest, cross, dot, length, sub, unit } from './space';

/** Two gears whose teeth meet, or nearly do. */
export interface Contact {
  id: string;
  a: GearPart;
  b: GearPart;
  /** Distance between the axes, and the one at which the teeth run properly, mm. */
  distance: number;
  needed: number;
  /** Why they do not run together, or null when they do. */
  fault: null | { kind: 'far' | 'close' | 'unlike' | 'height'; text: string };
  /** Turns of b for each turn of a, with its sign. */
  ratio: number;
  /** Share of the power that gets through when a drives, and when b does. Zero when it locks. */
  forward: number;
  backward: number;
  /** Direction from each axis to the point where the teeth meet, in the plane of that gear. */
  alpha: number;
  beta: number;
  /** Worms: where along the thread the gear touches, mm from its middle, and which way the thread runs there. */
  thread?: { offset: number; side: number };
}

/** Sliding friction of oiled steel on bronze. Decides what a worm can do. */
const WORM_FRICTION = 0.06;
const mm = (v: number) => `${Number(Math.abs(v).toFixed(Math.abs(v) < 1 ? 3 : 2))} mm`;

/** How far, in mm, axes may be from the ideal distance. */
export const tolerance = (module: number) => Math.max(0.06 * module, 0.006);

const PAIRS = [
  ...['spur+spur', 'helical+helical', 'internal+spur', 'helical+internal', 'bevel+bevel'],
  ...['helical+worm', 'spur+worm'],
];

/** Whether these kinds of gears can run together, once their teeth are cut alike. */
export const canPair = (a: GearPart, b: GearPart) => PAIRS.includes([a.type, b.type].sort().join('+'));

/** Slant of the teeth that follow a worm's thread, degrees. */
export const threadSlant = (worm: GearPart) =>
  ((Math.sign(worm.helix ?? 1) || 1) * leadAngle(worm) * 180) / Math.PI;

/** Whether two gears can run together at all, wherever they are. A sentence when they cannot. */
export function unlike(a: GearPart, b: GearPart): string | null {
  if (Math.abs(a.module - b.module) > 1e-6) return `their teeth differ in size (${a.module} and ${b.module})`;
  const types = [a.type, b.type].sort().join('+');
  if (!PAIRS.includes(types)) return `a ${name(a)} and a ${name(b)} do not run together`;
  const [slantA, slantB] = [a.helix ?? 0, b.helix ?? 0];
  if (types === 'helical+worm') {
    const [worm, wheel] = a.type === 'worm' ? [a, b] : [b, a];
    const need = threadSlant(worm);
    return Math.abs((wheel.helix ?? 0) - need) > 3
      ? `the teeth of ${wheel.name} must slant like the thread, ${need.toFixed(1)}°`
      : null;
  }
  if (types === 'spur+worm') return null;
  if ((a.profile ?? 'involute') !== (b.profile ?? 'involute')) return 'their teeth have different shapes';
  if (a.pressureAngle !== b.pressureAngle) return 'their teeth have different pressure angles';
  if (types === 'helical+helical' && Math.abs(slantA + slantB) > 0.01)
    return 'their teeth must slant the same amount, one to the left and one to the right';
  if (types.includes('internal') && Math.abs(slantA - slantB) > 0.01)
    return 'the teeth of a ring and of the gear inside it must slant the same way';
  if (types === 'bevel+bevel' && Math.abs(coneAngle(a) + coneAngle(b) - Math.PI / 2) > 1e-4)
    return 'their cones do not add up to a right angle. Set the teeth each one runs with';
  return null;
}
const name = (g: GearPart) =>
  ({ spur: 'spur gear', helical: 'helical gear', internal: 'ring gear', bevel: 'bevel gear', worm: 'worm' })[
    g.type
  ];

/** Distance between the axes at which two gears run together. */
export function centreDistance(a: GearPart, b: GearPart): number {
  if (a.type === 'bevel' || b.type === 'bevel') return 0;
  const radius = (g: GearPart) => (g.type === 'worm' ? wormRadius(g) : pitchRadius(g));
  if (a.type === 'internal') return radius(a) - radius(b);
  if (b.type === 'internal') return radius(b) - radius(a);
  return radius(a) + radius(b);
}

/** Turns of b for each turn of a, when the teeth meet at the given point. */
function ratioAt(a: GearPart, ax: Axis, b: GearPart, bx: Axis, meet: [number, number, number]) {
  const ub = cross(bx.d, sub(meet, bx.o));
  const size = a.teeth / b.teeth;
  if (a.type === 'worm') {
    // The thread moves along the axis, one start for each tooth.
    const hand = Math.sign(a.helix ?? 1) || 1;
    return -Math.sign(hand * dot(ax.d, ub)) * size;
  }
  if (b.type === 'worm') {
    const hand = Math.sign(b.helix ?? 1) || 1;
    const ua = cross(ax.d, sub(meet, ax.o));
    return -Math.sign(hand * dot(bx.d, ua)) * size;
  }
  const ua = cross(ax.d, sub(meet, ax.o));
  return Math.sign(dot(ua, ub)) * size;
}

function contactOf(design: Design, first: GearPart, second: GearPart): Contact | null {
  // The worm comes first, and so does the smaller gear of a ring, which keeps the cases below few.
  const [a, b] = second.type === 'worm' || first.type === 'internal' ? [second, first] : [first, second];
  const ax = axisOf(arborOf(design, a.arborId));
  const bx = axisOf(arborOf(design, b.arborId));
  const m = Math.min(a.module, b.module);
  const pa = along(ax, a.at);
  const pb = along(bx, b.at);
  const near = closest(ax, bx);
  const parallel = near === null;
  const needed = centreDistance(a, b);
  const make = (distance: number, fault: Contact['fault'], meet: [number, number, number], eff = 0.98) => {
    const contact: Contact = {
      id: [a.id, b.id].sort().join('+'),
      a,
      b,
      distance,
      needed,
      fault,
      ratio: ratioAt(a, ax, b, bx, meet),
      forward: eff,
      backward: eff,
      alpha: angleIn(ax, sub(meet, ax.o)),
      beta: angleIn(bx, sub(meet, bx.o)),
    };
    if (a.type === 'worm') {
      const lead = leadAngle(a);
      const slip = Math.atan(WORM_FRICTION);
      contact.forward = Math.tan(lead) / Math.tan(lead + slip);
      contact.backward = Math.max(0, Math.tan(lead - slip) / Math.tan(lead));
      const offset = dot(sub(meet, pa), ax.d);
      contact.thread = { offset, side: dot(ax.d, unit(cross(bx.d, sub(meet, bx.o)))) };
    }
    return contact;
  };
  const wrong = unlike(a, b);

  if (parallel) {
    if (a.type === 'worm' || a.type === 'bevel' || b.type === 'bevel') return null;
    const shift = sub(pb, pa);
    const lift = dot(shift, ax.d);
    const across = add(shift, ax.d, -lift);
    const distance = length(across);
    const inside = b.type === 'internal';
    const gap = inside ? needed - distance : distance - needed;
    // Teeth reach a little past the pitch circles. Beyond that the two have nothing to do with each other.
    if (distance < 1e-6 || Math.abs(gap) > 1.6 * m) return null;
    if (inside && b.teeth - a.teeth < 1) return null;
    const overlap = (a.width + b.width) / 2 - Math.abs(lift);
    const toward = unit(across);
    // A ring touches the gear inside it on the side away from its own middle.
    const meet = add(pa, toward, (inside ? -1 : 1) * pitchRadius(a));
    if (overlap <= 1e-6) {
      if (overlap < -Math.max(a.width, b.width) || Math.abs(gap) > tolerance(m) || wrong) return null;
      return make(distance, { kind: 'height', text: `pass each other by ${mm(overlap)} in height` }, meet);
    }
    if (wrong)
      return make(distance, { kind: 'unlike', text: `touch, but cannot run together: ${wrong}` }, meet);
    if (gap > tolerance(m))
      return make(distance, { kind: 'far', text: `are ${mm(gap)} too far apart to mesh well` }, meet);
    if (gap < -tolerance(m))
      return make(distance, { kind: 'close', text: `are ${mm(gap)} too close, so their teeth jam` }, meet);
    return make(distance, null, meet, inside ? 0.99 : 0.98);
  }

  if (Math.abs(dot(ax.d, bx.d)) > 1e-3) return null;
  if (a.type === 'worm') {
    const gap = near.distance - needed;
    if (Math.abs(gap) > 1.6 * m || Math.abs(near.onA - a.at) > a.width / 2) return null;
    const toward = unit(sub(along(bx, near.onB), along(ax, near.onA)));
    const meet = add(along(ax, near.onA), toward, wormRadius(a));
    if (Math.abs(near.onB - b.at) > b.width / 2) return null;
    if (wrong)
      return make(near.distance, { kind: 'unlike', text: `touch, but cannot run together: ${wrong}` }, meet);
    if (Math.abs(gap) > tolerance(m)) {
      const [kind, word] = gap > 0 ? (['far', 'far apart'] as const) : (['close', 'close'] as const);
      return make(near.distance, { kind, text: `are ${mm(gap)} too ${word}` }, meet);
    }
    return make(near.distance, null, meet);
  }
  if (a.type !== 'bevel' || b.type !== 'bevel') return null;
  // Both pitch cones have their tip where the axes cross.
  const [tipA, tipB] = [a.at + (a.facing ?? 1) * pitchRadius(b), b.at + (b.facing ?? 1) * pitchRadius(a)];
  const off = Math.max(near.distance, Math.abs(tipA - near.onA), Math.abs(tipB - near.onB));
  if (off > 2.5 * m) return null;
  const meet = add(pa, bx.d, -(b.facing ?? 1) * pitchRadius(a));
  if (wrong)
    return make(near.distance, { kind: 'unlike', text: `touch, but cannot run together: ${wrong}` }, meet);
  if (off > tolerance(m) * 2)
    return make(
      near.distance,
      { kind: 'far', text: `are ${mm(off)} away from where their cones meet` },
      meet,
    );
  return make(near.distance, null, meet, 0.97);
}

/** Every pair of gears that meets, or should. */
export function contactsOf(design: Design): Contact[] {
  const gears = design.parts.filter(isGear);
  const found: Contact[] = [];
  gears.forEach((a, i) => {
    for (const b of gears.slice(i + 1)) {
      if (a.arborId === b.arborId) continue;
      const contact = contactOf(design, a, b);
      if (contact) found.push(contact);
    }
  });
  // Gears that run already only pass each other by chance, however well they would fit.
  const run = new Set(found.flatMap((c) => (c.fault ? [] : [c.a.id, c.b.id])));
  return found.filter((c) => c.fault?.kind !== 'height' || !run.has(c.a.id) || !run.has(c.b.id));
}

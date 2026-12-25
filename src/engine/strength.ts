import type { Contact } from './contact';
import {
  bodyOf,
  type Design,
  type GearPart,
  isGear,
  isSource,
  leadAngle,
  MATERIALS,
  type MaterialId,
  wormRadius,
} from './design';
import type { Flow } from './dynamics';
import { pitchRadius } from './gear';
import { escapementFor, fullPull } from './regulator';
import { formFactor, type Mechanism, type Train } from './train';

const DEG = Math.PI / 180;
const POISSON = 0.3;
const STEEL = 206_000;
/** Stiffness of what gears are made of, MPa. */
const YOUNG: Record<MaterialId, number> = {
  ...{ brass: 100_000, bronze: 110_000, nickel: 125_000 },
  ...{ steel: STEEL, titanium: 114_000, polymer: 2_900, iron: 100_000, oak: 11_000 },
};
const radiusOf = (g: GearPart) => (g.type === 'worm' ? wormRadius(g) : pitchRadius(g));

/** What goes through a mechanism when it pulls as hard as it can. */
export interface Work {
  mechanism: Mechanism;
  flow: Flow;
  /** Speeds in the flow count this many times, torques that many. */
  faster: number;
  stronger: number;
}

/** Every mechanism that is driven, with its loads at full strength. */
export function workOf(design: Design, train: Train): Work[] {
  const settled = train.settle();
  return train.mechanisms.flatMap((mechanism): Work[] => {
    const { sources, root, locked } = mechanism;
    if (sources.length === 0 || locked) return [];
    const flow = settled.get(mechanism);
    if (sources.some((s) => s.kind === 'motor' || s.kind === 'crank'))
      return flow ? [{ mechanism, flow, faster: 1, stronger: 1 }] : [];
    const e = escapementFor(design, train, root.id);
    if (!e) return [];
    const one = train.carry([{ arborId: e.arborId, torque: 1 }], root.id);
    return one ? [{ mechanism, flow: one, faster: 0, stronger: fullPull(train, e) }] : [];
  });
}

/** Largest torque that one mesh puts on a gear, N·m. */
export const torqueOn = (g: GearPart, train: Train, works: Work[]) =>
  Math.max(
    0,
    ...train.contacts.map((c) => {
      const at = c.a.id === g.id ? 0 : c.b.id === g.id ? 1 : -1;
      const all = at < 0 ? [] : works.map((w) => (w.flow.joints.get(c.id)?.[at] ?? 0) * w.stronger);
      return Math.max(0, ...all.map(Math.abs));
    }),
  );

/** How hard one gear works in the mesh that loads it most. */
export interface GearStrain {
  /** N·m on the gear. */
  torque: number;
  /** Forces on the teeth, N: along the line of travel, apart, and along the arbor. */
  forces: { along: number; apart: number; axial: number };
  /** Bending at the foot of the tooth, MPa, by Lewis with a factor for speed. */
  bending: number;
  /** Allowed bending over actual. */
  safety: number;
  /** Pressure where the teeth touch, MPa, by Hertz. */
  contact: number;
  /** Speed at the pitch circle, m/s. */
  speed: number;
}

export interface ArborStrain {
  /** Load on each bearing, N, lowest first, by the name of what holds it. */
  bearings: { name: string; force: number }[];
  /** Bending and twisting together, MPa. */
  stress: number;
  /** Most that it bends sideways, mm. */
  bend: number;
}

export interface Strength {
  gears: Map<string, GearStrain>;
  arbors: Map<string, ArborStrain>;
  /** Share of the power that comes out, by the first body of each mechanism. Null where nothing takes it. */
  efficiency: Map<string, number | null>;
  /** Power that each mesh or part turns into heat, W, by the id of its joint. */
  losses: Map<string, number>;
}

/** Forces on gear `g` of a mesh when it takes a torque, N. */
function forcesOn(c: Contact, g: GearPart, torque: number) {
  const along = (Math.abs(torque) * 1000) / radiusOf(g);
  const alpha = g.pressureAngle;
  if (c.a.type === 'worm') {
    // The thread pushes its gear along the worm. Both forces change places between the two.
    const slope = Math.tan(leadAngle(c.a));
    const push = g === c.a ? along / slope : along;
    return { along, axial: g === c.a ? push : along * slope, apart: push * Math.tan(alpha) };
  }
  if (g.type === 'bevel') {
    const cone = Math.atan(g.teeth / (g.mateTeeth ?? g.teeth));
    const wedge = along * Math.tan(alpha);
    return { along, apart: wedge * Math.cos(cone), axial: wedge * Math.sin(cone) };
  }
  const slant = Math.abs(g.helix ?? 0) * DEG;
  return { along, apart: (along * Math.tan(alpha)) / Math.cos(slant), axial: along * Math.tan(slant) };
}

/** Pressure between two teeth at the pitch point, MPa. */
function hertz(c: Contact, along: number): number {
  const { a, b } = c;
  const alpha = a.pressureAngle;
  const [ra, rb] = [pitchRadius(a), pitchRadius(b)].map((r) => r * Math.sin(alpha)) as [number, number];
  const hollow = b.type === 'internal' ? -1 : a.type === 'internal' ? -1 : 1;
  const curve = c.a.type === 'worm' ? 1 / rb : Math.abs(1 / ra + hollow / rb);
  const width = Math.min(a.width, b.width);
  const give = (1 - POISSON ** 2) * (1 / YOUNG[a.material] + 1 / YOUNG[b.material]);
  return Math.sqrt(((along / Math.cos(alpha) / width) * curve) / (Math.PI * give));
}

/** Everything in numbers, for those who ask. Worked out from the design at full strength. */
export function strengthOf(design: Design, train: Train, held: Bearings): Strength {
  const found: Strength = {
    ...{ gears: new Map(), arbors: new Map() },
    ...{ efficiency: new Map(), losses: new Map() },
  };
  const pushes = new Map<string, Push[]>();
  for (const { mechanism, flow, faster, stronger } of workOf(design, train)) {
    const omega = (body: string) => (flow.speeds.get(body) ?? 0) * faster;
    for (const joint of mechanism.dynamics.joints) {
      const torques = flow.joints.get(joint.id) ?? [];
      const lost = -joint.terms.reduce((sum, t, i) => sum + (torques[i] ?? 0) * omega(t.body) * stronger, 0);
      found.losses.set(joint.id, Math.max(0, lost));
      const { contact } = joint;
      if (!contact) continue;
      for (const [i, g] of [contact.a, contact.b].entries()) {
        const torque = (torques[i] ?? 0) * stronger;
        const forces = forcesOn(contact, g, torque);
        const speed = (Math.abs(omega(bodyOf(g))) * radiusOf(g)) / 1000;
        // Cut teeth hit each other harder the faster they go, after Barth.
        const shock = (6.1 + speed) / 6.1;
        const bending = (forces.along * shock) / (g.width * g.module * formFactor(g.teeth));
        const known = found.gears.get(g.id);
        // The thread of a worm is stronger than the teeth it moves.
        if (g.type !== 'worm' && (!known || bending > known.bending))
          found.gears.set(g.id, {
            ...{ torque: Math.abs(torque), forces, bending, speed },
            safety: bending > 0 ? MATERIALS[g.material].strength / bending : 1 / 0,
            contact: hertz(contact, forces.along),
          });
        const list = pushes.get(g.arborId) ?? [];
        pushes.set(g.arborId, list);
        const toward = g === contact.a ? contact.alpha : contact.beta;
        const away = g.type === 'internal' ? -forces.apart : forces.apart;
        const side = Math.sign(torque) || 1;
        list.push({
          at: g.at,
          // The teeth push it sideways in the direction it is turned, and away from the point where they meet.
          x: -away * Math.cos(toward) - side * forces.along * Math.sin(toward),
          y: -away * Math.sin(toward) + side * forces.along * Math.cos(toward),
        });
      }
    }
    // Couplings that slip turn power into heat as well.
    mechanism.efforts.forEach((e, i) => {
      if (e.terms.length < 2 || !e.part) return;
      const lost = -e.terms.reduce((sum, t, k) => sum + (flow.efforts[i]?.[k] ?? 0) * omega(t.body), 0);
      found.losses.set(e.part.id, (found.losses.get(e.part.id) ?? 0) + Math.max(0, lost * stronger));
    });
    found.efficiency.set(mechanism.root.id, efficiencyOf(mechanism, flow, train));
  }
  for (const arbor of design.arbors) {
    const twist = design.parts
      .filter((p) => isGear(p) && bodyOf(p) === arbor.id)
      .map((p) => found.gears.get(p.id)?.torque ?? 0);
    const strain = bendingOf(
      pushes.get(arbor.id) ?? [],
      held(arbor.id),
      arbor.diameter,
      Math.max(0, ...twist),
    );
    if (strain) found.arbors.set(arbor.id, strain);
  }
  return found;
}

/** Share of the power of the sources that reaches the loads. */
function efficiencyOf(m: Mechanism, flow: Flow, train: Train): number | null {
  let into = 0;
  let out = 0;
  m.efforts.forEach((e, i) => {
    if (e.terms.length !== 1) return;
    const power = (flow.efforts[i]?.[0] ?? 0) * (flow.speeds.get(e.terms[0]?.body ?? '') ?? 0);
    if (e.part && isSource(e.part)) into += power;
    else out -= power;
  });
  if (m.sources.every((s) => s.kind === 'spring' || s.kind === 'weight')) {
    // A clock hands its power to the escapement, which is no load of its own.
    const e = escapementFor(train.design, train, m.root.id);
    const need = e && flow.through.get(m.root.id);
    return need ? Math.abs(train.ratio(e.arborId)) / need : null;
  }
  return into > 0 && out > 0 ? out / into : null;
}

/** Where an arbor is held, by the places along it and their names. */
type Bearings = (arborId: string) => { at: number; name: string }[];
interface Push {
  at: number;
  x: number;
  y: number;
}

/** A round rod on two bearings, or held at one end, with forces from the side. Lengths in mm. */
function bendingOf(
  pushes: Push[],
  held: { at: number; name: string }[],
  diameter: number,
  torque: number,
): ArborStrain | null {
  const sorted = [...held].sort((a, b) => a.at - b.at);
  const [first, last] = [sorted[0], sorted.at(-1)];
  if (!first || !last || pushes.length === 0) return null;
  const stiff = (STEEL * Math.PI * diameter ** 4) / 64;
  const span = last.at - first.at;
  const inPlane = (axis: 'x' | 'y') => {
    const loads = pushes.map((p) => ({ at: p.at, f: p[axis] }));
    if (span < 1e-6) {
      const moment = Math.max(...loads.map((l) => Math.abs(l.f * (l.at - first.at))));
      return {
        ...{ far: 0, near: -loads.reduce((s, l) => s + l.f, 0), moment: () => moment },
        bend: () => loads.reduce((s, l) => s + (l.f * Math.abs(l.at - first.at) ** 3) / (3 * stiff), 0),
      };
    }
    const far = -loads.reduce((s, l) => s + l.f * (l.at - first.at), 0) / span;
    const near = -loads.reduce((s, l) => s + l.f, 0) - far;
    const forces = [...loads, { at: first.at, f: near }, { at: last.at, f: far }];
    const moment = (z: number) => forces.reduce((s, l) => s + l.f * Math.max(0, z - l.at), 0);
    // Twice the integral of the moment, with no movement in either bearing.
    const raw = (z: number) => forces.reduce((s, l) => s + (l.f * Math.max(0, z - l.at) ** 3) / 6, 0);
    const [r0, r1] = [raw(first.at), raw(last.at)];
    return {
      ...{ far, near, moment },
      bend: (z: number) => (raw(z) - r0 - ((r1 - r0) * (z - first.at)) / span) / stiff,
    };
  };
  const [x, y] = [inPlane('x'), inPlane('y')];
  const ends = [first.at, last.at, ...pushes.map((p) => p.at)];
  const [low, high] = [Math.min(...ends), Math.max(...ends)];
  const places = [...ends, ...Array.from({ length: 21 }, (_, i) => low + ((high - low) * i) / 20)];
  const moment = Math.max(...places.map((z) => Math.hypot(x.moment(z), y.moment(z))));
  const sigma = (32 * moment) / (Math.PI * diameter ** 3);
  const tau = (16 * torque * 1000) / (Math.PI * diameter ** 3);
  return {
    stress: Math.sqrt(sigma ** 2 + 3 * tau ** 2),
    bend: Math.max(...places.map((z) => Math.hypot(x.bend(z), y.bend(z)))),
    bearings:
      span < 1e-6
        ? [{ name: first.name, force: Math.hypot(x.near, y.near) }]
        : [
            { name: first.name, force: Math.hypot(x.near, y.near) },
            { name: last.name, force: Math.hypot(x.far, y.far) },
          ],
  };
}

import type { Contact } from './contact';
import {
  type Arbor,
  arborOf,
  bodyOf,
  type Design,
  type GearPart,
  isEngine,
  isGear,
  isMachine,
  isSource,
  leadAngle,
  type Part,
  partsOn,
  spanOn,
  wormRadius,
} from './design';
import type { Flow } from './dynamics';
import { blocksOf, staffsOf } from './frame';
import { pitchRadius } from './gear';
import type { Joint } from './joint';
import { linksOf } from './parts';
import { beltLevel, pulleysOf } from './parts/belt';
import { atOther, besideOf } from './parts/beside';
import { sprocketRadius } from './parts/chain';
import { escapementFor, fullPull, GRAVITY, periodOf } from './regulator';
import { arborMetal, type Held, rateSeat, type SeatLife, seatIn } from './strong/bearing';
import { type Mode, type Weak, whyOf } from './strong/life';
import { metalsOf, planetaryPairs, toothedOf, wormSetOf } from './strong/sets';
import { bentRod, type Push, rodLife, type Twist } from './strong/shaft';
import { type Duty, type MeshLoad, perHour, rateMesh, type ToothLife } from './strong/teeth';
import { HOTTEST, rateWorm, type WormLife } from './strong/worm';
import type { Mechanism, Train } from './train';

const DEG = Math.PI / 180;
const radiusOf = (g: GearPart) => (g.type === 'worm' ? wormRadius(g) : pitchRadius(g));

/** What goes through a mechanism when it pulls as hard as it can. */
export interface Work {
  mechanism: Mechanism;
  flow: Flow;
  /** Speeds in the flow count this many times, torques that many. */
  faster: number;
  stronger: number;
  /** The same for speeds as they are in use, also behind a spring or weight that is let down slowly. */
  pace: number;
}

/** Every mechanism that is driven, with its loads at full strength. */
export function workOf(design: Design, train: Train): Work[] {
  const settled = train.settle();
  return train.mechanisms.flatMap((mechanism): Work[] => {
    const { sources, root, locked } = mechanism;
    if (sources.length === 0 || locked) return [];
    const flow = settled.get(mechanism);
    if (sources.some(isEngine)) return flow ? [{ mechanism, flow, faster: 1, stronger: 1, pace: 1 }] : [];
    const e = escapementFor(design, train, root.id);
    if (!e) return [];
    const one = train.carry([{ arborId: e.arborId, torque: 1 }], root.id);
    if (!one) return [];
    const turn = (periodOf(design, train, root.id) ?? 0) * Math.abs(one.speeds.get(root.id) ?? 0);
    const pace = turn > 0 ? (2 * Math.PI) / turn : 0;
    return [{ mechanism, flow: one, faster: 0, stronger: fullPull(train, e, true), pace }];
  });
}

/** Years that a design should last. Safety is counted against this. */
export const WANTED_YEARS = 10;
export const DAYS = 365.25;
/** Hours it runs each day, unless the person says so: a watch never rests, and a machine does at night. */
export const hoursPerDay = (design: Design) =>
  design.hoursPerDay ?? (design.kind === 'machine' || design.kind === 'large' ? 8 : 24);

/** Shocks from what drives a train and from what it works on, by ISO 6336-6, annex on the application factor. */
const SHOCKS: Partial<Record<Part['kind'], number>> = {
  ...{ spring: 1, weight: 1, motor: 1.25, waterwheel: 1.25, turbine: 1.25, sails: 1.5 },
  ...{ steam: 1.5, crank: 1.5 },
};
/** Share of the torque that comes and goes with each turn, where a rod pushes a crank. */
const PULSES: Partial<Record<Part['kind'], number>> = { steam: 0.5, crank: 0.5 };

/** How hard one gear works in the mesh that loads it most. */
export interface GearStrain {
  /** N·m on the gear. */
  torque: number;
  /** Forces on the teeth, N: along the line of travel, apart, and along the arbor. */
  forces: { along: number; apart: number; axial: number };
  /** Bending at the foot of the tooth, MPa, with shocks and at the notch. */
  bending: number;
  /** Pressure where the teeth touch, MPa, by Hertz. Null for wood. */
  contact: number | null;
  /** Speed at the pitch circle, m/s. */
  speed: number;
  /** How many times the load it would last the years that are wanted. */
  safety: number;
  /** Hours of running, for each way in which it can give way. */
  hours: ToothLife['hours'];
  worm?: WormLife;
}

export interface ArborStrain {
  /** Load on each bearing, N, lowest first, by the name of what holds it. */
  bearings: { name: string; force: number }[];
  /** Bending and twisting together, MPa. */
  stress: number;
  /** Most that it bends sideways, mm, and that one end turns against the other, degrees. */
  bend: number;
  twist: number;
  /** How many times the load it would bear, and the hours that it turns before it breaks. */
  safety: number;
  hours: number;
  /** One for each bearing. */
  seats: SeatLife[];
}

export interface Strength {
  gears: Map<string, GearStrain>;
  arbors: Map<string, ArborStrain>;
  /** Share of the power that comes out, by the first body of each mechanism. Null where nothing takes it. */
  efficiency: Map<string, number | null>;
  /** Power that each mesh or part turns into heat, W, by the id of its joint. */
  losses: Map<string, number>;
  /** What gives way, the first one first: one entry for each part, arbor and bearing that carries a load. */
  weak: Weak[];
}

/** Forces on gear `g` of a mesh when it takes a torque, N. All of them without a sign. */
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

/** Where an arbor is held, by the places along it and their names. */
type Bearings = (arborId: string) => Held[];

/** The bearings that the plates and blocks of a design give its arbors. */
export function bearingsOf(design: Design): Bearings {
  const staffs = staffsOf(design);
  const seat = seatIn(design.kind);
  return (id) => {
    const arbor = design.arbors.find((a) => a.id === id);
    if (arbor?.lying)
      return blocksOf(design, arbor).map((at, i) => ({
        ...{ at, name: `block ${i + 1}`, deep: arbor.diameter, seat },
      }));
    const staff = staffs.find((s) => s.id === id);
    return (staff?.bearings ?? []).map((p) => ({
      ...{ at: p.z + p.thickness / 2, name: p.name, deep: p.thickness, seat },
    }));
  };
}

const known = new WeakMap<Train, Strength>();
/** The strength of a whole design, worked out once for each version of it. */
export function strengthFor(design: Design, train: Train): Strength {
  const found = known.get(train) ?? strengthOf(design, train);
  known.set(train, found);
  return found;
}

interface MeshOf {
  contact: Contact;
  /** Torque on the gear, N·m, with its sign, and whether the mesh drives it. */
  torque: number;
  driven: boolean;
}
interface Loads {
  pushes: Push[];
  twists: Twist[];
  /** Pushes along the arbor, N. */
  along: number;
  /** rad/s */
  turns: number;
  shocks: number;
  pulses: number;
}

/** Everything in numbers, for those who ask. Worked out from the design at full strength. */
export function strengthOf(design: Design, train: Train, held: Bearings = bearingsOf(design)): Strength {
  const found: Strength = {
    ...{ gears: new Map(), arbors: new Map(), weak: [] },
    ...{ efficiency: new Map(), losses: new Map() },
  };
  const wanted = WANTED_YEARS * DAYS * hoursPerDay(design);
  const loads = new Map<string, Loads>();
  const loadsOf = (id: string) => {
    const own = loads.get(id) ?? { pushes: [], twists: [], along: 0, turns: 0, shocks: 1, pulses: 0 };
    loads.set(id, own);
    return own;
  };
  const weaken = (id: string, name: string, list: [Mode, number, number][], facts: Weak['facts']) => {
    const [first] = list.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
    if (!first) return;
    const [mode, hours] = first;
    const spare = Math.min(...list.map((l) => l[2]));
    found.weak.push({ id, name, mode, hours, spare, facts, why: whyOf(mode, facts) });
  };

  for (const { mechanism, flow, faster, stronger, pace } of workOf(design, train)) {
    const omega = (body: string) => (flow.speeds.get(body) ?? 0) * faster;
    const turning = (body: string) => (flow.speeds.get(body) ?? 0) * pace;
    const shocks = Math.max(1, ...mechanism.sources.map((s) => SHOCKS[s.kind] ?? 1.25));
    const pulses = Math.max(0, ...mechanism.sources.map((s) => PULSES[s.kind] ?? 0));
    const most = Math.max(0, ...[...flow.through.values()].map(Math.abs)) * stronger;
    /** Friction of parts that idle is worked out as nearly nothing, and counts as nothing here. */
    const real = (torque: number) => (Math.abs(torque) > most * 1e-9 ? torque : 0);
    for (const n of mechanism.nodes)
      if (n.id === n.arbor.id) Object.assign(loadsOf(n.id), { turns: turning(n.id), shocks, pulses });

    const meshes = new Map<string, MeshOf[]>();
    /** What the joints do to each arbor. What is left over comes from its motor or goes to its load. */
    const rest = new Map<string, number>();
    const twist = (body: string, at: number, torque: number) => {
      if (torque === 0 || !design.arbors.some((a) => a.id === body)) return;
      loadsOf(body).twists.push({ at, torque });
      rest.set(body, (rest.get(body) ?? 0) + torque);
    };
    for (const joint of mechanism.dynamics.joints) {
      const torques = flow.joints.get(joint.id) ?? [];
      const lost = -joint.terms.reduce((sum, t, i) => sum + (torques[i] ?? 0) * omega(t.body) * stronger, 0);
      found.losses.set(joint.id, Math.max(0, lost));
      const { contact } = joint;
      if (!contact) {
        joint.terms.forEach((t, i) => {
          twist(t.body, placeOf(joint, t.body), real((torques[i] ?? 0) * stronger));
        });
        continue;
      }
      for (const [i, g] of [contact.a, contact.b].entries()) {
        const torque = real((torques[i] ?? 0) * stronger);
        const driven = torque * (flow.speeds.get(bodyOf(g)) ?? 0) > 0;
        meshes.set(g.id, [...(meshes.get(g.id) ?? []), { contact, torque, driven }]);
        twist(bodyOf(g), g.at, torque);
        const forces = forcesOn(contact, g, torque);
        const own = loadsOf(g.arborId);
        own.pushes.push(pushOn(contact, g, torque, forces));
        own.along += forces.axial;
      }
    }
    // Couplings that slip turn power into heat as well.
    mechanism.efforts.forEach((e, i) => {
      if (e.terms.length < 2 || !e.part) return;
      const lost = -e.terms.reduce((sum, t, k) => sum + (flow.efforts[i]?.[k] ?? 0) * omega(t.body), 0);
      found.losses.set(e.part.id, (found.losses.get(e.part.id) ?? 0) + Math.max(0, lost * stronger));
      const { part } = e;
      e.terms.forEach((t, k) => {
        const torque = real((flow.efforts[i]?.[k] ?? 0) * stronger);
        twist(t.body, placeOf({ part }, t.body), torque);
      });
    });
    for (const [body, torque] of rest) {
      const own = design.parts.filter((p) => p.arborId === body && linksOf(p).length === 0 && !isGear(p));
      const end = own.find(isSource) ?? own[0];
      if (end && Math.abs(torque) > most * 1e-9) loadsOf(body).twists.push({ at: end.at, torque: -torque });
    }
    pulls(design, flow, stronger, real, loadsOf);
    found.efficiency.set(mechanism.root.id, efficiencyOf(mechanism, flow, train));

    // The teeth, once it is known how often each of them is loaded, and from which side.
    const dry = !isMachine(design);
    const dutyOf = (g: GearPart, { torque, driven }: MeshOf): Duty => {
      const all = meshes.get(g.id) ?? [];
      const like = all.filter((m) => Math.abs(m.torque) > 0.3 * Math.abs(torque));
      const same = like.filter((m) => m.driven === driven).length;
      return { each: perHour(turning(bodyOf(g)), Math.max(1, same)), both: same < like.length };
    };
    for (const { contact } of mechanism.dynamics.joints) {
      if (!contact) continue;
      const pair = [contact.a, contact.b] as const;
      const own = pair.map((g) => (meshes.get(g.id) ?? []).find((m) => m.contact === contact) as MeshOf);
      const [ta, tb] = own.map((m) => m.torque) as [number, number];
      if (ta === 0 && tb === 0) continue;
      const forces = pair.map((g, i) => forcesOn(contact, g, i === 0 ? ta : tb));
      const speeds = pair.map((g) => (Math.abs(turning(bodyOf(g))) * radiusOf(g)) / 1000);
      const duty = pair.map((g, i) => dutyOf(g, own[i] as MeshOf)) as [Duty, Duty];
      const sets = pair.map(toothedOf);
      const load: MeshLoad = { force: 0, speed: Math.min(...speeds), shocks, dry };
      if (contact.a.type === 'worm') {
        const wheel = sets[1] as (typeof sets)[number];
        const force = (forces[1] as GearStrain['forces']).along;
        // The thread is stronger than the teeth it moves, and harder. Those are what gives way.
        const narrow = { ...wheel.gear, width: Math.min(contact.b.width, 1.4 * wormRadius(contact.a)) };
        const [, teeth] = rateMesh([narrow, narrow], { ...load, force }, duty, wanted);
        const lost = Math.abs(ta * turning(bodyOf(contact.a))) - Math.abs(tb * turning(bodyOf(contact.b)));
        const worm = rateWorm(wormSetOf(contact), {
          ...{ torque: tb * shocks, turns: turning(bodyOf(contact.a)), lost: Math.max(0, lost) },
        });
        const hours = { bending: teeth.hours.bending, ...worm.hours };
        const spare = Math.min(
          teeth.spare.bending,
          (hours.contact / wanted) ** (1 / 3),
          (hours.wear / wanted) ** (1 / 2),
        );
        keep(contact.b, tb, forces[1] as GearStrain['forces'], {
          ...{ bending: teeth.bending, contact: worm.contact, speed: speeds[1] as number },
          ...{ safety: spare, hours, worm },
        });
        const facts = { force, each: duty[1].each, own: contact.b.material, mate: contact.a.name };
        const modes: [Mode, number, number][] = [
          [hours.bending === 0 ? 'snaps' : 'cracks', hours.bending, teeth.spare.bending],
          ['pits', hours.contact, (hours.contact / wanted) ** (1 / 3)],
          ['wears', hours.wear, (hours.wear / wanted) ** (1 / 2)],
        ];
        weaken(contact.b.id, contact.b.name, modes, facts);
        if (worm.warm > HOTTEST)
          weaken(contact.a.id, contact.a.name, [['heats', 0.5, (HOTTEST - 20) / (worm.warm - 20)]], {
            ...{ force, each: 0, own: contact.a.material, lost, warm: worm.warm },
          });
        continue;
      }
      // With friction, one side feels a little more than the other. Both are held to the larger force.
      const force = Math.max(...forces.map((f, i) => f.along * (sets[i] as (typeof sets)[number]).force));
      const lives = rateMesh(
        [(sets[0] as (typeof sets)[number]).gear, (sets[1] as (typeof sets)[number]).gear],
        { ...load, force },
        duty,
        wanted,
      );
      pair.forEach((g, i) => {
        const life = lives[i] as ToothLife;
        const mate = pair[1 - i] as GearPart;
        const before = found.gears.get(g.id);
        const safety = Math.min(life.spare.bending, life.spare.contact, life.spare.wear);
        if (before && before.safety <= safety) return;
        keep(g, i === 0 ? ta : tb, forces[i] as GearStrain['forces'], {
          ...{ bending: life.bending, contact: life.contact, speed: load.speed, safety, hours: life.hours },
        });
        found.weak = found.weak.filter((w) => w.id !== g.id);
        weaken(g.id, g.name, modesOf(life), {
          ...{ force, each: duty[i]?.each ?? 0, both: duty[i]?.both, own: g.material, mate: mate.name },
        });
      });
    }
    for (const p of design.parts) {
      if (p.kind !== 'planetary' || !flow.joints.has(p.id)) continue;
      const lives = new Map<string, { life: ToothLife; force: number; duty: Duty }>();
      const least = ({ hours }: ToothLife) => Math.min(...Object.values(hours));
      for (const { names, gears, load, duty } of planetaryPairs(p, flow, {
        faster: pace,
        stronger,
        shocks,
      })) {
        if (real((load.force * p.module) / 1000) === 0) continue;
        rateMesh(gears, load, duty, wanted).forEach((life, i) => {
          const name = names[i] as string;
          const before = lives.get(name);
          if (before && least(before.life) <= least(life)) return;
          lives.set(name, { life, force: load.force, duty: duty[i] as Duty });
        });
      }
      const [first] = [...lives].sort(([, a], [, b]) => least(a.life) - least(b.life));
      if (!first) continue;
      const [name, { life, force, duty }] = first;
      const metal = metalsOf(p);
      const own = name === 'sun' ? metal.sun : name === 'ring' ? metal.ring : metal.planet;
      const facts = { force, each: duty.each, both: duty.both, own, mate: 'the gears beside them' };
      weaken(p.id, `${p.name}, ${name}`, modesOf(life), facts);
      found.gears.set(p.id, {
        ...{ torque: 0, forces: { along: force, apart: force * Math.tan(20 * DEG), axial: 0 }, speed: 0 },
        ...{ bending: life.bending, contact: life.contact, hours: life.hours },
        safety: Math.min(life.spare.bending, life.spare.contact, life.spare.wear),
      });
    }
  }

  function keep(
    g: GearPart,
    torque: number,
    forces: GearStrain['forces'],
    more: Omit<GearStrain, 'torque' | 'forces'>,
  ) {
    found.gears.set(g.id, { torque: Math.abs(torque), forces, ...more });
  }

  hang(design, loadsOf);
  for (const arbor of design.arbors) {
    const own = loads.get(arbor.id);
    if (!own) continue;
    rateArbor(design, arbor, own, held(arbor.id), wanted, found, weaken);
  }
  // Past a hundred years the order says nothing any more, and what carries closest to its limit goes first.
  const last = (w: Weak) => Math.min(w.hours, 100 * DAYS * hoursPerDay(design));
  found.weak.sort((a, b) => last(a) - last(b) || a.spare - b.spare);
  return found;
}

const modesOf = ({ hours, spare }: ToothLife): [Mode, number, number][] => [
  [hours.bending === 0 ? 'snaps' : 'cracks', hours.bending, spare.bending],
  ['pits', hours.contact, spare.contact],
  ['wears', hours.wear, spare.wear],
];

/** Where along an arbor a part takes hold of it. */
function placeOf({ part }: Pick<Joint, 'part'>, arborId: string): number {
  if (!part) return 0;
  if (part.arborId === arborId || part.id === arborId) return part.at;
  const { low, high } = spanOn(part, arborId);
  return (low + high) / 2;
}

/** What one mesh does to the arbor of a gear: a force from the side, and a couple from the push along it. */
function pushOn(c: Contact, g: GearPart, torque: number, forces: GearStrain['forces']): Push {
  const toward = g === c.a ? c.alpha : c.beta;
  const [cos, sin] = [Math.cos(toward), Math.sin(toward)];
  const away = g.type === 'internal' ? -forces.apart : forces.apart;
  const side = Math.sign(torque) || 1;
  // A right-handed thread that is pushed around is pushed back along its axis. A bevel gear leaves the tip.
  const hand = Math.sign((g === c.a || c.a.type !== 'worm' ? g.helix : c.a.helix) ?? 1) || 1;
  const axial = g.type === 'bevel' ? -(g.facing ?? 1) * forces.axial : -side * hand * forces.axial;
  const couple = axial * radiusOf(g);
  return {
    at: g.at,
    // The teeth push it sideways in the direction it is turned, and away from the point where they meet.
    x: -away * cos - side * forces.along * sin,
    y: -away * sin + side * forces.along * cos,
    ...{ turnX: couple * cos, turnY: couple * sin },
  };
}

/** Pull in both runs of a belt that is just tight enough, as a share of the force it passes on. */
const TIGHT = 2;
/** A chain hangs loose on its way back. Its weight adds a little (Roloff and Matek). */
const SLACK = 1.05;

/** The pull of belts, chains and racks on the arbors they run on. */
function pulls(
  design: Design,
  flow: Flow,
  stronger: number,
  real: (torque: number) => number,
  loadsOf: (id: string) => Loads,
) {
  for (const p of design.parts) {
    if (p.kind !== 'belt' && p.kind !== 'chain') continue;
    const i = flow.joints.get(p.id);
    const torque = Math.abs(real((i?.[0] ?? 0) * stronger));
    const r = p.kind === 'belt' ? pulleysOf(p)[0] : sprocketRadius(p.pitch, p.teeth);
    const set = p.kind === 'belt' ? p.tension : undefined;
    const passes = (torque * 1000) / r;
    const pull = set === undefined ? passes * (p.kind === 'belt' ? TIGHT : SLACK) : Math.max(2 * set, passes);
    if (pull === 0) continue;
    const level = p.kind === 'belt' ? beltLevel(p) : 0;
    for (const [from, to, at] of [
      [p.arborId, p.outId, p.at + level],
      [p.outId, p.arborId, atOther(p) + (p.flip ?? 1) * level],
    ] as const) {
      const way = besideOf(design, from, to);
      if (!way) continue;
      loadsOf(from).pushes.push({ at, x: pull * Math.cos(way.angle), y: pull * Math.sin(way.angle) });
    }
  }
}

/** Weights that hang on a drum, and pipes that ride on another arbor and hand their loads to it. */
function hang(design: Design, loadsOf: (id: string) => Loads) {
  if (design.pose === 'upright')
    for (const p of design.parts)
      if (p.kind === 'weight' && !arborOf(design, p.arborId).lying)
        loadsOf(p.arborId).pushes.push({ at: p.at, x: 0, y: -p.mass * GRAVITY });
  for (const a of design.arbors) {
    const host = a.hold === 'sleeve' && !a.lying ? design.arbors.find((o) => o.id === a.on) : undefined;
    if (host) loadsOf(host.id).pushes.push(...loadsOf(a.id).pushes);
  }
}

/** The rod itself, and each place that holds it. */
function rateArbor(
  design: Design,
  arbor: Arbor,
  { pushes, twists, along, turns, shocks, pulses }: Loads,
  held: Held[],
  wanted: number,
  found: Strength,
  weaken: (id: string, name: string, list: [Mode, number, number][], facts: Weak['facts']) => void,
) {
  const { diameter } = arbor;
  const metal = arborMetal(design.kind, arbor.material);
  const sorted = [...held].sort((a, b) => a.at - b.at);
  // A pipe or a rod without plates still carries its torque.
  const places = sorted.length > 0 ? sorted.map((h) => h.at) : [pushes[0]?.at ?? twists[0]?.at ?? 0];
  const bent = bentRod(sorted.length > 0 ? pushes : [], twists, places, diameter, metal);
  if (!bent || !(bent.stress > 0 || bent.near > 0)) return;
  // A post stands still while its gears go around it, so its bending does not come and go.
  const turning = arbor.hold !== 'post' && turns !== 0;
  // Pipes are weaker than rods by what their hole takes away, which their usual wall keeps small.
  const life = rodLife({ moment: bent.moment * shocks, torque: bent.torque * shocks }, diameter, metal, {
    turning,
    to: pulses,
    ground: !isMachine(design),
  });
  const each = perHour(turns);
  const hours = life.turns === 0 ? 0 : each > 0 && Number.isFinite(life.turns) ? life.turns / each : 1 / 0;
  const safety = Math.min(life.fatigue, life.yielding);
  const [first, last] = [sorted[0], sorted.at(-1)];
  const ends = first && last ? (first === last ? [first] : [first, last]) : [];
  const forces = [bent.near, bent.far ?? 0];
  const seats = ends.map((h, i) =>
    rateSeat(
      h.seat ?? 'balls',
      { force: forces[i] as number, along: i === 0 ? along : 0, turns },
      { diameter, deep: h.deep ?? diameter, wanted },
    ),
  );
  if (sorted.length > 0 || twists.length > 0)
    found.arbors.set(arbor.id, {
      bearings: ends.map((h, i) => ({ name: h.name, force: forces[i] as number })),
      ...{ stress: bent.stress, bend: bent.bend, twist: bent.twist, safety, hours, seats },
    });
  const facts = { force: 0, each, stress: bent.stress, own: arbor.material };
  weaken(arbor.id, arbor.name, [[hours === 0 ? 'gives' : 'tires', hours, safety]], facts);
  if (arbor.hold !== 'post' && partsOn(design, arbor.id).length > 0)
    ends.forEach((h, i) => {
      const s = seats[i] as SeatLife;
      if (!h.seat || !(s.force > 0)) return;
      const mode: Mode = h.seat === 'balls' ? 'rolls' : s.hours === 0 ? 'crushes' : 'slackens';
      weaken(`${arbor.id}@${i}`, `Bearing of ${arbor.name} in ${h.name}`, [[mode, s.hours, s.spare]], {
        ...{ force: s.force, each, seat: h.seat },
      });
    });
}

/** Share of the power of the sources that reaches the loads. */
function efficiencyOf(m: Mechanism, flow: Flow, train: Train): number | null {
  let into = 0;
  let out = 0;
  m.efforts.forEach((e, i) => {
    if (e.terms.length !== 1) return;
    const power = (flow.efforts[i]?.[0] ?? 0) * (flow.speeds.get(e.terms[0]?.body ?? '') ?? 0);
    if (e.part !== undefined && isSource(e.part)) into += power;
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

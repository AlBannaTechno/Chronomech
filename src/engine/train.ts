import { type Contact, contactsOf } from './contact';
import {
  type Arbor,
  arborOf,
  type Design,
  type GearPart,
  isGear,
  MATERIALS,
  type PlanetaryPart,
  type Point,
  ringOfPlanetary,
  sourceOf,
} from './design';
import { pitchRadius } from './gear';

const TAU = Math.PI * 2;
const RAD_PER_RPM = Math.PI / 30;
/** Share of a solid disc left after the spokes are cut out. */
const DISC_FILL = 0.6;
const PLANETARY_EFFICIENCY = 0.97;
const mod = (x: number, n: number) => ((x % n) + n) % n;

/** What makes one arbor turn another. */
export interface Link {
  from: Node;
  /** Turns of this arbor for each turn of the one that drives it. */
  ratio: number;
  efficiency: number;
  via: { contact: Contact; driver: GearPart; driven: GearPart } | { planetary: PlanetaryPart };
}

export interface Node {
  arbor: Arbor;
  /** Turns for each turn of the driving arbor, with sign. Zero when nothing drives it. */
  ratio: number;
  drivenBy: Link | null;
  /** Rotation when the driving arbor is at angle zero, so that every tooth meets a gap. */
  phase: number;
  /** kg·m² */
  inertia: number;
}

export interface Reading {
  rpm: number;
  torque: number;
  power: number;
}

/** What a gear carries, for a given torque on its arbor. */
export interface ToothLoad {
  /** Force along the line of travel, N. */
  force: number;
  /** Bending stress at the foot of the tooth, MPa, by the Lewis formula. */
  stress: number;
  /** Allowed stress over actual stress. */
  safety: number;
}

/** Lewis form factor for 20° full-depth teeth, by tooth count. */
const LEWIS: [number, number][] = [
  [6, 0.16],
  [8, 0.2],
  [10, 0.23],
  [12, 0.245],
  [14, 0.277],
  [17, 0.303],
  [20, 0.322],
  [25, 0.34],
  [30, 0.359],
  [40, 0.389],
  [60, 0.422],
  [100, 0.447],
  [300, 0.472],
];
export function formFactor(teeth: number): number {
  const next = LEWIS.findIndex(([z]) => z >= teeth);
  if (next === -1) return 0.48;
  const [z1, y1] = LEWIS[next] as [number, number];
  const [z0, y0] = LEWIS[Math.max(0, next - 1)] as [number, number];
  return z1 === z0 ? y1 : y0 + ((y1 - y0) * (teeth - z0)) / (z1 - z0);
}

/** Moment of inertia of a wheel, kg·m². Sizes in mm. */
const discInertia = (radius: number, width: number, density: number) => {
  const r = radius / 1000;
  return 0.5 * Math.PI * r * r * (width / 1000) * density * DISC_FILL * r * r;
};

/**
 * Finds out how a design turns. Every arbor that is reached is rigidly linked to the driving one, so the
 * whole train has one degree of freedom.
 */
export class Train {
  readonly contacts: Contact[];
  readonly nodes = new Map<string, Node>();
  /** Links that ask two different speeds of one arbor. Any entry means the train is locked. */
  readonly conflicts: Link[] = [];
  readonly readings = new Map<string, Reading>();
  /** The arbor everything is counted from: that of the power source, or else of the first gear. */
  readonly root: Node | null;
  /** Driven arbors, nearest the source first. */
  readonly order: Node[] = [];
  /** Speed of the driving arbor, rad/s. */
  speed = 0;
  private readonly torque = new Map<Node, number>();
  private readonly loads: { node: Node; torque: number }[] = [];

  constructor(readonly design: Design) {
    this.contacts = contactsOf(design);
    for (const arbor of design.arbors) {
      this.nodes.set(arbor.id, { arbor, ratio: 0, drivenBy: null, phase: 0, inertia: 0 });
      this.readings.set(arbor.id, { rpm: 0, torque: 0, power: 0 });
    }
    for (const part of design.parts) {
      const node = this.node(part.arborId);
      if (part.kind === 'gear')
        node.inertia += discInertia(pitchRadius(part), part.width, MATERIALS[part.material].density);
      else if (part.kind === 'motor') node.inertia += 2.4e-4;
      else if (part.kind === 'brake') {
        node.inertia += 1.2e-3;
        this.loads.push({ node, torque: part.torque });
      }
    }
    const first = sourceOf(design)?.arborId ?? design.parts.find(isGear)?.arborId;
    this.root = first === undefined ? null : this.node(first);
    if (this.root) this.connect(this.root);
  }

  node(id: string): Node {
    const node = this.nodes.get(id);
    if (!node) throw new Error(`Unknown arbor "${id}"`);
    return node;
  }

  ratio(arborId: string): number {
    return this.nodes.get(arborId)?.ratio ?? 0;
  }

  /** Arbors from the source to this one, in order. */
  path(arborId: string): Node[] {
    const path: Node[] = [];
    let node: Node | undefined = this.nodes.get(arborId);
    while (node) {
      path.unshift(node);
      node = node.drivenBy?.from;
    }
    return path;
  }

  /** The arbor and everything it drives, directly or through others. Cut off from the source, all it meshes with. */
  downstream(arborId: string): Set<string> {
    const found = new Set([arborId]);
    if (this.ratio(arborId) === 0) {
      const joints = [
        ...this.contacts.filter((c) => !c.fault).map((c) => [c.a.arborId, c.b.arborId] as const),
        ...this.design.parts.flatMap((p) => (p.kind === 'planetary' ? [[p.arborId, p.outId] as const] : [])),
      ];
      // A set takes in what is added while it is walked through.
      for (const id of found) for (const [a, b] of joints) if (a === id || b === id) found.add(a).add(b);
      return found;
    }
    for (const n of this.order) if (n.drivenBy && found.has(n.drivenBy.from.arbor.id)) found.add(n.arbor.id);
    return found;
  }

  private connect(root: Node) {
    root.ratio = 1;
    const queue = [root];
    const seen = new Set<string>();
    const join = (to: Node, link: Link, phase: () => number) => {
      const ratio = link.from.ratio * link.ratio;
      if (to.ratio === 0) {
        to.ratio = ratio;
        to.drivenBy = link;
        to.phase = mod(phase(), TAU);
        this.order.push(to);
        queue.push(to);
      } else if (Math.abs(to.ratio - ratio) > 1e-9 * Math.max(1, Math.abs(ratio))) this.conflicts.push(link);
    };
    for (let from = queue.shift(); from; from = queue.shift()) {
      const node = from;
      for (const c of this.contacts) {
        if (c.fault || seen.has(c.id)) continue;
        const forward = c.a.arborId === node.arbor.id;
        if (!forward && c.b.arborId !== node.arbor.id) continue;
        seen.add(c.id);
        const [driver, driven] = forward ? [c.a, c.b] : [c.b, c.a];
        const link: Link = {
          from: node,
          ratio: forward ? c.ratio : 1 / c.ratio,
          efficiency: forward ? c.forward : c.backward,
          via: { contact: c, driver, driven },
        };
        // A worm that cannot be driven back holds its gear still.
        if (link.efficiency <= 0) this.conflicts.push(link);
        else
          join(this.node(driven.arborId), link, () =>
            forward ? phaseOfB(c, node.phase) : phaseOfA(c, node.phase),
          );
      }
      for (const p of this.design.parts) {
        if (p.kind !== 'planetary' || seen.has(p.id)) continue;
        const forward = p.arborId === node.arbor.id;
        if (!forward && p.outId !== node.arbor.id) continue;
        seen.add(p.id);
        const step = p.sun / (p.sun + ringOfPlanetary(p));
        const link: Link = {
          from: node,
          ratio: forward ? step : 1 / step,
          efficiency: PLANETARY_EFFICIENCY,
          via: { planetary: p },
        };
        join(this.node(forward ? p.outId : p.arborId), link, () => node.phase * link.ratio);
      }
    }
  }

  /**
   * Torque the driving arbor must supply to hold the given loads and accelerate, losses included. Also
   * records the torque in every arbor along the way.
   */
  demand(loads: { node: Node; torque: number }[], accel: number): number {
    if (!this.root) return 0;
    this.torque.clear();
    for (const n of [this.root, ...this.order]) this.torque.set(n, n.inertia * accel * Math.abs(n.ratio));
    for (const { node, torque } of loads)
      if (node.ratio !== 0) this.torque.set(node, (this.torque.get(node) ?? 0) + torque);
    for (let i = this.order.length - 1; i >= 0; i--) {
      const node = this.order[i] as Node;
      const link = node.drivenBy as Link;
      const carried = this.torque.get(node) as number;
      // Friction always costs power, so its sign follows the way power flows.
      const loss = carried >= 0 ? 1 / link.efficiency : link.efficiency;
      this.torque.set(
        link.from,
        (this.torque.get(link.from) as number) + carried * Math.abs(link.ratio) * loss,
      );
    }
    return this.torque.get(this.root) as number;
  }

  /** Torque at the source needed for each N·m at an arbor. */
  perTorque(arborId: string): number {
    return this.demand([{ node: this.node(arborId), torque: 1 }], 0);
  }

  /** Torque in every arbor when the loads are at rest, as a map from arbor to N·m. */
  torques(loads: { arborId: string; torque: number }[]): Map<string, number> {
    this.demand(
      loads.map((l) => ({ node: this.node(l.arborId), torque: l.torque })),
      0,
    );
    return new Map([...this.torque].map(([n, t]) => [n.arbor.id, t]));
  }

  /** Speed of the driving arbor once a motor and its loads balance, rpm. Zero when it cannot turn them. */
  steady(motor: { torque: number; rpm: number }): number {
    if (this.conflicts.length > 0) return 0;
    return motor.rpm * Math.max(0, 1 - this.demand(this.loads, 0) / motor.torque);
  }

  /** Runs a motor for `dt` seconds. Returns how far the driving arbor turned, in radians. */
  drive(dt: number, motor: { torque: number; rpm: number }, throttle: number, load = 1): number {
    if (!this.root) return 0;
    const loads = this.loads.map((l) => ({ ...l, torque: l.torque * load }));
    const slope = motor.torque / (motor.rpm * RAD_PER_RPM);
    const push = motor.torque * throttle - slope * this.speed;
    const friction = this.demand(loads, 0);
    let accel = 0;
    if (this.conflicts.length > 0 || (this.speed === 0 && push <= friction)) this.speed = 0;
    else {
      // The motor's own damping is taken implicitly, which stays stable for any time step.
      for (let i = 0; i < 4; i++) {
        const base = this.demand(loads, accel);
        const inertia = this.demand(loads, accel + 1) - base;
        accel += (push - slope * accel * dt - base) / (inertia + slope * dt);
      }
      if (this.speed + accel * dt <= 0) accel = -this.speed / dt;
      this.speed = Math.max(0, this.speed + accel * dt);
      this.demand(loads, accel);
    }
    this.record(this.speed);
    return this.speed * dt;
  }

  /** Notes speed and torque of every arbor, at the torques last worked out. */
  record(speed: number) {
    for (const n of this.nodes.values()) {
      const r = this.readings.get(n.arbor.id) as Reading;
      const omega = speed * n.ratio;
      r.rpm = omega / RAD_PER_RPM;
      r.torque = this.torque.get(n) ?? 0;
      r.power = Math.abs(omega) * r.torque;
    }
  }
}

/** Strength of the teeth of a gear that takes a torque, N·m. */
export function toothLoad(gear: GearPart, torque: number): ToothLoad {
  const force = (Math.abs(torque) * 1000) / pitchRadius(gear);
  const stress = force / (gear.width * gear.module * formFactor(gear.teeth));
  return { force, stress, safety: stress > 0 ? MATERIALS[gear.material].strength / stress : 1 / 0 };
}

/** Half a tooth, because a tooth has to meet a gap. The outline of a ring already starts with a gap. */
const half = (c: Contact) => (c.b.type === 'internal' ? 0 : 0.5);

function phaseOfB(c: Contact, phase: number): number {
  const pitch = TAU / c.b.teeth;
  if (c.thread) {
    const [lead, step] = [Math.PI * c.a.module * c.a.teeth, Math.PI * c.a.module];
    const crest = (hand(c.a) * lead * (c.alpha - phase)) / TAU;
    return c.beta + ((crest + step / 2 - c.thread.offset) * c.thread.side) / pitchRadius(c.b);
  }
  const teeth = ((c.alpha - phase) * c.a.teeth) / TAU;
  return c.beta - half(c) * pitch - Math.sign(c.ratio) * teeth * pitch;
}

function phaseOfA(c: Contact, phase: number): number {
  const pitch = TAU / c.b.teeth;
  if (c.thread) {
    const [lead, step] = [Math.PI * c.a.module * c.a.teeth, Math.PI * c.a.module];
    const crest = ((phase - c.beta) * pitchRadius(c.b)) / c.thread.side - step / 2 + c.thread.offset;
    return c.alpha - (crest * TAU) / (hand(c.a) * lead);
  }
  const teeth = Math.sign(c.ratio) * ((c.beta - phase) / pitch - half(c));
  return c.alpha - (teeth * TAU) / c.a.teeth;
}
export const hand = (g: GearPart) => Math.sign(g.helix ?? 1) || 1;

/** Direction from the arbor that drives this one, in degrees. Null when nothing drives it from beside it. */
export function driverOf(design: Design, train: Train, arborId: string) {
  const link = train.nodes.get(arborId)?.drivenBy;
  if (!link || !('contact' in link.via)) return null;
  const from: Point = link.from.arbor;
  const to = arborOf(design, arborId);
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const angle = mod((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI, 360);
  return { arbor: link.from.arbor, distance, angle, ...link.via };
}

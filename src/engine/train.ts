import { type Contact, contactsOf } from './contact';
import {
  type Arbor,
  arborOf,
  bodyOf,
  type Design,
  type GearPart,
  isEngine,
  isGear,
  isSource,
  type Part,
  type Point,
  type SourcePart,
} from './design';
import { Dynamics, type Flow } from './dynamics';
import { pitchRadius } from './gear';
import { type Effort, friction, type Joint, type Via } from './joint';
import { specOf } from './parts';
import { atRest, type GovernorPart, heldBy, throttled } from './parts/governor';
import type { EffortContext } from './parts/types';
import { senseOf } from './regulator';

const TAU = Math.PI * 2;
const RAD_PER_RPM = Math.PI / 30;
/** Long enough for everything to settle, seconds. */
const EVER = 1e9;
/** The most that a crank turns in one step, rad. */
const SMALL_TURN = 0.03;
const STEEL = 7850;
/** How long something heavy runs on once a clutch has let it go, until it has a third of its speed, seconds. */
const RUNS_ON = 3;
const mod = (x: number, n: number) => ((x % n) + n) % n;

/** What makes one body turn another, on the way from the source. */
export interface Link {
  from: Node;
  /** Turns of this body for each turn of the one that drives it. */
  ratio: number;
  efficiency: number;
  via: Via;
}

/** Something that turns: an arbor with all that is fixed to it, or a gear that runs loose. */
export interface Node {
  /** Id of the arbor, or of the loose gear. */
  id: string;
  /** The arbor, or the one a loose gear is on. */
  arbor: Arbor;
  /**
   * Turns for each turn of the driving arbor, with sign. Zero when nothing drives it. Where the loads decide,
   * as behind a differential, it is what comes out when they are equal.
   */
  ratio: number;
  drivenBy: Link | null;
  /** Rotation when everything it is rigidly joined to is at zero, so that every tooth meets a gap. */
  phase: number;
  /** Turns for each turn of its cluster. */
  share: number;
  /** All that is rigidly joined to it, by number. */
  cluster: number;
  /** kg·m² */
  inertia: number;
  /** Way it had come before it was joined to its cluster as it is now, rad. */
  before: number;
}

export interface Reading {
  rpm: number;
  torque: number;
  power: number;
}

/** Bodies that hang together through joints of any kind, and move apart from all others. */
export interface Mechanism {
  /** The body everything is counted from: that of the first source, or else of the first gear. */
  root: Node;
  nodes: Node[];
  /** The parts that drive it, the first one leading. */
  sources: SourcePart[];
  /** Way the first body turns, 1 for anticlockwise. Hands decide it, unless a motor is told to go back. */
  lead: 1 | -1;
  /** Cannot turn, because two ways through it ask for different speeds. */
  locked: boolean;
  /** Hangs in the air, with nothing that holds its arbors. It can neither turn nor be turned. */
  adrift: boolean;
  /** Ways it can move. One for a plain train, two behind an open differential. */
  freedom: number;
  dynamics: Dynamics;
  efforts: Effort[];
  /** How far each cluster has turned since the start, rad, by its number. */
  turned: Map<number, number>;
}

/** Rows of a linear system, kept at right angles to each other. */
class Rows {
  private readonly rows: { v: number[]; b: number }[] = [];

  /** Adds "v·w = b". Says no when it contradicts what is there, and nothing changes when it repeats it. */
  add(v: number[], b: number): 'new' | 'known' | 'contradiction' {
    const size = Math.hypot(...v) || 1;
    let row = v.map((x) => x / size);
    let rest = b / size;
    // Twice, because once leaves rounding errors behind.
    for (let pass = 0; pass < 2; pass++)
      for (const r of this.rows) {
        const k = row.reduce((sum, x, i) => sum + x * (r.v[i] as number), 0);
        row = row.map((x, i) => x - k * (r.v[i] as number));
        rest -= k * r.b;
      }
    const left = Math.hypot(...row);
    if (left < 1e-9) return Math.abs(rest) < 1e-9 ? 'known' : 'contradiction';
    this.rows.push({ v: row.map((x) => x / left), b: rest / left });
    return 'new';
  }

  /** The smallest speeds that obey all rows. */
  solve(n: number): number[] {
    return Array.from({ length: n }, (_, i) =>
      this.rows.reduce((sum, r) => sum + r.b * (r.v[i] as number), 0),
    );
  }

  /** Whether the rows leave a speed open. */
  open(i: number): boolean {
    return this.rows.reduce((sum, r) => sum + (r.v[i] as number) ** 2, 0) < 1 - 1e-9;
  }
}

/** Independent motions that obey some rules, as columns: for each cluster its speed in each motion. */
function freeMotions(rules: number[][], n: number): number[][] {
  const rows = rules.map((r) => [...r]);
  const pivots: number[] = [];
  let at = 0;
  // From the back, so that the first cluster, that of the source, stays free as long as it can.
  for (let c = n - 1; c >= 0 && at < rows.length; c--) {
    let best = at;
    for (let r = at; r < rows.length; r++)
      if (Math.abs((rows[r] as number[])[c] as number) > Math.abs((rows[best] as number[])[c] as number))
        best = r;
    const row = rows[best] as number[];
    const lead = row[c] as number;
    if (Math.abs(lead) < 1e-9) continue;
    rows[best] = rows[at] as number[];
    rows[at] = row.map((v) => v / lead);
    for (let r = 0; r < rows.length; r++) {
      const k = (rows[r] as number[])[c] as number;
      if (r !== at && k !== 0)
        rows[r] = (rows[r] as number[]).map((v, i) => v - k * ((rows[at] as number[])[i] as number));
    }
    pivots.push(c);
    at++;
  }
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !pivots.includes(i));
  return Array.from({ length: n }, (_, c) => {
    const p = pivots.indexOf(c);
    return free.map((f) => (p < 0 ? (f === c ? 1 : 0) : -((rows[p] as number[])[f] as number)));
  });
}

/**
 * Finds out how a design turns. Bodies that are rigidly joined form clusters, each with one speed. Planetary
 * gears without a fixed member, differentials and couplings that slip join clusters to a mechanism, which can
 * have more than one way to move. A design can hold several mechanisms.
 */
export class Train {
  readonly contacts: Contact[];
  /** Arbors and loose gears, by id. */
  readonly nodes = new Map<string, Node>();
  /** Links that ask two different speeds of one body. Any entry means that train is locked. */
  readonly conflicts: Link[] = [];
  readonly readings = new Map<string, Reading>();
  readonly mechanisms: Mechanism[] = [];
  /** The body everything is counted from in the first mechanism that is driven. */
  readonly root: Node | null;
  /** Driven bodies, nearest the source first. */
  readonly order: Node[] = [];
  /** All rules for the speeds, also those that are let go for now. */
  readonly joints: Joint[];
  private readonly free = new Set<string>();
  private readonly home = new Map<string, Mechanism>();
  /** Groups of bodies that would hang together if nothing was let go. */
  private readonly reach = new Map<string, number>();
  private settled: Map<Mechanism, Flow> | null = null;
  /** What moves inside of parts, by their ids. */
  private readonly inside = new Map<string, object>();

  /**
   * `adrift` are arbors that nothing holds. Teeth cannot push against them, and what drives them only turns
   * itself around, so they are left out. Whoever only asks what is joined to what leaves them away.
   */
  constructor(
    readonly design: Design,
    readonly adrift: ReadonlySet<string> = new Set(),
  ) {
    this.contacts = contactsOf(design);
    const loose = design.parts.filter((p) => isGear(p) && bodyOf(p) !== p.arborId);
    for (const { id, arbor } of [
      ...design.arbors.map((arbor) => ({ id: arbor.id, arbor })),
      ...loose.map((p) => ({ id: p.id, arbor: arborOf(design, p.arborId) })),
    ]) {
      // A plain rod five times as long as it is thick, so that nothing is without weight.
      const r = arbor.diameter / 2000;
      const inertia = id === arbor.id ? 0.5 * Math.PI * r ** 4 * (r * 10) * STEEL : 0;
      this.nodes.set(id, {
        id,
        arbor,
        ratio: 0,
        drivenBy: null,
        phase: 0,
        share: 1,
        cluster: -1,
        inertia,
        before: 0,
      });
      this.readings.set(id, { rpm: 0, torque: 0, power: 0 });
    }
    for (const part of design.parts)
      this.node(bodyOf(part)).inertia += specOf(part).inertia?.(part, design) ?? 0;
    this.joints = [
      ...this.contacts.filter((c) => !c.fault).map(meshOf),
      ...design.parts.flatMap((p) => specOf(p).joints?.(p, design) ?? []),
    ].filter((j) => !j.terms.some((t) => this.isAdrift(t.body)));
    this.root = this.connect();
  }

  node(id: string): Node {
    const node = this.nodes.get(id);
    if (!node) throw new Error(`Unknown body "${id}"`);
    return node;
  }

  /** Whether nothing holds the arbor of a body. */
  isAdrift(body: string): boolean {
    return this.adrift.size > 0 && this.adrift.has(this.node(body).arbor.id);
  }

  /** The body that a part turns with. */
  nodeOf(part: Part): Node {
    return this.node(bodyOf(part));
  }

  /** The mechanism a body belongs to, if anything turns it. */
  mechanism(id: string): Mechanism | undefined {
    return this.home.get(id);
  }

  /** Turns for each turn of the source, with sign. Zero when nothing drives it. */
  ratio(id: string): number {
    return this.nodes.get(id)?.ratio ?? 0;
  }

  /** Whether the loads decide how fast it turns, as behind an open differential. */
  dependsOnLoad(id: string): boolean {
    return this.free.has(id);
  }

  /** Whether two bodies are joined, or would be once every clutch and shifter takes hold. */
  couldReach(a: string, b: string): boolean {
    return this.reach.has(a) && this.reach.get(a) === this.reach.get(b);
  }

  /** Way a body turns when the first source of its train turns as it should. */
  way(id: string): 1 | -1 {
    return this.ratio(id) * (this.home.get(id)?.lead ?? 1) < 0 ? -1 : 1;
  }

  /** Bodies from the source to this one, in order. */
  path(id: string): Node[] {
    const path: Node[] = [];
    let node: Node | undefined = this.nodes.get(id);
    while (node) {
      path.unshift(node);
      node = node.drivenBy?.from;
    }
    return path;
  }

  /**
   * The arbor and every arbor it drives, directly or through others. Cut off from the source, all it is
   * joined to.
   */
  downstream(arborId: string): Set<string> {
    const found = new Set([arborId]);
    const own = [...this.nodes.values()].filter((n) => n.arbor.id === arborId);
    if (own.every((n) => n.ratio === 0)) {
      const joints = this.joints.map((j) => j.terms.map((t) => this.node(t.body).arbor.id));
      // A set takes in what is added while it is walked through.
      for (const id of found)
        for (const ids of joints) if (ids.includes(id)) for (const other of ids) found.add(other);
      return found;
    }
    for (const n of this.order) if (n.drivenBy && found.has(n.drivenBy.from.arbor.id)) found.add(n.arbor.id);
    return found;
  }

  private connect(): Node | null {
    const { design } = this;
    const sources = design.parts.filter(isSource).filter((s) => !this.isAdrift(s.arborId));
    const gears = design.parts.filter(isGear);
    // A worm that locks can only be the one that drives.
    const worms = this.joints.filter((j) => j.backward !== undefined && j.backward <= 0);
    const starts = [
      ...sources.map((s) => s.arborId),
      ...worms.map((j) => j.terms[0]?.body as string),
      ...gears.map(bodyOf),
      ...design.parts.filter((p) => specOf(p).joints).map((p) => p.arborId),
    ];
    this.group();

    let root: Node | null = null;
    for (const start of starts) {
      if (this.home.has(start)) continue;
      const made = this.gather(this.node(start), sources);
      if (!made.adrift && (sources.length === 0 || made.sources.length > 0)) root ??= made.root;
    }
    return root;
  }

  /** Notes what could hang together. */
  private group() {
    const parent = new Map([...this.nodes.keys()].map((id) => [id, id]));
    const top = (id: string): string => {
      const up = parent.get(id) as string;
      return up === id ? id : top(up);
    };
    for (const { terms } of this.joints)
      for (const t of terms.slice(1)) parent.set(top(t.body), top((terms[0] as { body: string }).body));
    const numbers = new Map<string, number>();
    for (const id of this.nodes.keys()) {
      const lead = top(id);
      if (!numbers.has(lead)) numbers.set(lead, numbers.size);
      this.reach.set(id, numbers.get(lead) as number);
    }
  }

  /** Builds the mechanism around a body. */
  private gather(root: Node, sources: SourcePart[]): Mechanism {
    const active = this.joints.filter((j) => !j.open);
    const members = new Set([root.id]);
    for (const id of members)
      for (const j of active)
        if (j.terms.some((t) => t.body === id)) for (const t of j.terms) members.add(t.body);
    const joints = active.filter((j) => members.has((j.terms[0] as { body: string }).body));
    const own = sources.filter((s) => members.has(s.arborId));
    const idle = sources.length > 0 && own.length === 0;

    // Two terms and no slip: the speeds have a fixed ratio.
    const pairs = joints.filter((j) => j.terms.length === 2 && !j.slip);
    const clusters: Node[] = [];
    const tied: Joint[] = [];
    const clash: Joint[] = [];
    for (const start of members) {
      const first = this.node(start);
      if (first.cluster >= 0) continue;
      const cluster = clusters.push(first) - 1;
      Object.assign(first, { cluster, share: 1, phase: 0 });
      const queue = [first];
      const seen = new Set<Joint>();
      for (const node of queue)
        for (const j of pairs) {
          if (seen.has(j)) continue;
          const [a, b] = j.terms as [Joint['terms'][0], Joint['terms'][0]];
          if (a.body !== node.id && b.body !== node.id) continue;
          seen.add(j);
          const [from, to] = a.body === node.id ? [a, b] : [b, a];
          const next = this.node(to.body);
          const share = (-node.share * from.k) / to.k;
          if (next.cluster < 0) {
            Object.assign(next, {
              cluster,
              share,
              phase: mod(j.phase?.(next.id, node.phase) ?? node.phase, TAU),
            });
            queue.push(next);
            tied.push(j);
          } else if (Math.abs(next.share - share) > 1e-9 * Math.max(1, Math.abs(share))) clash.push(j);
        }
    }

    // The speeds of the clusters, when the first one makes one turn.
    const shares = (j: Joint) => {
      const row = clusters.map(() => 0);
      for (const t of j.terms) {
        const n = this.node(t.body);
        row[n.cluster] = (row[n.cluster] as number) + t.k * n.share;
      }
      return row;
    };
    const wide = joints.filter((j) => j.terms.length !== 2 && !j.slip);
    const slips = joints.filter((j) => j.slip);
    const known = new Rows();
    known.add(
      clusters.map((_, i) => (i === 0 ? 1 : 0)),
      1,
    );
    for (const j of wide) if (known.add(shares(j), 0) === 'contradiction') clash.push(j);
    // Where a second motor has a member to itself, it decides how fast that one turns.
    const [lead, ...more] = own.filter(isEngine);
    const pace = (s: typeof lead) => (s ? (specOf(s).source?.(s).speed ?? 1) * (s.reverse ? -1 : 1) : 1);
    for (const s of more) {
      const n = this.node(s.arborId);
      const row = clusters.map((_, i) => (i === n.cluster ? n.share : 0));
      known.add(row, pace(s) / pace(lead));
    }
    for (const j of slips) known.add(shares(j), 0);
    const speeds = known.solve(clusters.length);
    const nodes = [...members].map((id) => this.node(id));
    if (!idle)
      for (const n of nodes) {
        const v = (speeds[n.cluster] as number) * n.share;
        n.ratio = Math.abs(v) < 1e-12 ? 0 : v;
        if (known.open(n.cluster)) this.free.add(n.id);
      }
    if (!idle) this.walk(root, joints, clash, own);

    // Rules between clusters that do not repeat each other, and the motions they leave.
    const apart = new Rows();
    const rules = wide.filter((j) => apart.add(shares(j), 0) === 'new');
    const motions = freeMotions(rules.map(shares), clusters.length);
    const basis = nodes.map((n) => (motions[n.cluster] as number[]).map((v) => v * n.share));
    const locked =
      clash.length > 0 ||
      (motions[0]?.length ?? 0) === 0 ||
      this.conflicts.some((c) => members.has(c.from.id));
    const made: Mechanism = {
      ...{
        root,
        nodes,
        sources: own,
        locked,
        adrift: this.isAdrift(root.id),
        lead: 1,
        freedom: motions[0]?.length ?? 0,
        efforts: [],
      },
      turned: new Map(clusters.map((_, i) => [i, 0])),
      dynamics: new Dynamics(
        nodes.map((n) => n.id),
        Float64Array.from(nodes, (n) => n.inertia),
        [...tied, ...rules],
        basis,
      ),
    };
    this.mechanisms.push(made);
    for (const n of nodes) this.home.set(n.id, made);
    this.align(made);
    const [first] = own;
    const back = first !== undefined && 'reverse' in first && first.reverse;
    made.lead = senseOf(this.design, this, root.id) * (back ? -1 : 1) < 0 ? -1 : 1;
    made.efforts = this.design.parts
      .filter((p) => members.has(bodyOf(p)))
      .flatMap((p) => specOf(p).efforts?.(p, this.context()) ?? []);
    const governor = this.governorAt(root.id);
    if (governor)
      made.efforts = throttled(
        made.efforts,
        governor,
        this.own(governor.id, atRest),
        (id) => this.way(id),
        (id) => this.ratio(id),
      );
    // Nothing keeps it going, so its bearings slow it down.
    if (own.length === 0)
      made.efforts.push(
        ...nodes.map(({ id, inertia }): Effort => {
          const slope = -inertia / RUNS_ON;
          return { terms: [{ body: id, k: 1 }], at: (speed) => [slope * speed, slope] };
        }),
      );
    return made;
  }

  /** Follows the power from the source outwards, and marks what cannot be. */
  private walk(root: Node, joints: Joint[], clash: Joint[], sources: SourcePart[]) {
    const seen = new Set<Joint>();
    const met = new Set([root.id]);
    const queue = [root];
    for (const node of queue)
      for (const j of joints) {
        const mine = j.terms.find((t) => t.body === node.id);
        if (!mine || seen.has(j)) continue;
        seen.add(j);
        const others = j.terms.filter((t) => t !== mine).map((t) => this.node(t.body));
        const back = j.terms.length === 2 && mine === j.terms[1] && j.backward !== undefined;
        const efficiency = back ? (j.backward as number) : j.efficiency;
        const link = (to: Node): Link => {
          const { contact } = j;
          const via: Via = !contact
            ? { part: j.part as Part }
            : bodyOf(contact.a) === node.id
              ? { contact, driver: contact.a, driven: contact.b }
              : { contact, driver: contact.b, driven: contact.a };
          return { from: node, ratio: node.ratio === 0 ? 0 : to.ratio / node.ratio, efficiency, via };
        };
        if (clash.includes(j)) this.conflicts.push(link(others[0] ?? node));
        for (const to of others) {
          if (met.has(to.id)) continue;
          // Nothing turns a worm by its gear. It is no fault when another source drives that worm.
          if (efficiency <= 0 && !this.drives(to.id, j, joints, sources)) this.conflicts.push(link(to));
          met.add(to.id);
          to.drivenBy = link(to);
          this.order.push(to);
          queue.push(to);
        }
      }
  }

  /** Whether a source reaches a body without going through a joint. */
  private drives(id: string, without: Joint, joints: Joint[], sources: SourcePart[]): boolean {
    const found = new Set([id]);
    for (const b of found)
      for (const j of joints)
        if (j !== without && j.terms.some((t) => t.body === b)) for (const t of j.terms) found.add(t.body);
    return sources.some((s) => found.has(s.arborId));
  }

  private governorAt(body: string): GovernorPart | undefined {
    const home = this.home.get(body);
    return this.design.parts.find(
      (p): p is GovernorPart => p.kind === 'governor' && this.home.get(bodyOf(p)) === home,
    );
  }

  /** What moves inside a part, made when it is first asked for. */
  own<T extends object>(id: string, make: () => T): T {
    const known = this.inside.get(id) ?? make();
    this.inside.set(id, known);
    return known as T;
  }

  insideOf(id: string): object | undefined {
    return this.inside.get(id);
  }

  private context(): EffortContext {
    const lead = (id: string) => {
      const [first] = this.home.get(id)?.sources ?? [];
      return first ? specOf(first).source?.(first) : undefined;
    };
    return {
      design: this.design,
      nominal: (id) => (lead(id)?.speed ?? 0) * Math.abs(this.ratio(id)) * this.way(id),
      way: (id) => this.way(id),
      strength: (id) => (lead(id)?.torque ?? 1) / (Math.abs(this.ratio(id)) || 1),
      own: (id, make) => this.own(id, make),
      governed: (id) => this.governorAt(id) !== undefined,
    };
  }

  // ---------------------------------------------------------------- at rest and settled

  /**
   * What goes through a train that turns steadily against some loads, whatever its own sources do. The
   * driving arbor gives what is needed.
   */
  carry(loads: { arborId: string; torque: number }[], at?: string): Flow | null {
    const from = at ?? this.home.get(loads[0]?.arborId ?? '')?.root.id ?? this.root?.id;
    const home = from === undefined ? undefined : this.home.get(from);
    if (from === undefined || !home || home.locked || this.ratio(from) === 0) return null;
    const { dynamics } = home;
    const pace = (id: string) => this.ratio(id) / this.ratio(from);
    const own = loads.filter((l) => this.home.get(l.arborId) === home && this.ratio(l.arborId) !== 0);
    const size = own.reduce((sum, l) => sum + Math.abs(l.torque * pace(l.arborId)), 0) || 1;
    const drive: Effort = {
      terms: [{ body: from, k: 1 }],
      at: (speed) => [size * 1e6 * (1 - speed), -size * 1e6],
    };
    const efforts = [
      drive,
      ...own.map(
        (l): Effort => ({
          ...{ terms: [{ body: l.arborId, k: 1 }], knee: 0 },
          at: friction(l.torque, Math.abs(pace(l.arborId)) * 1e-3),
        }),
      ),
      // Couplings hold, whatever they would do in use.
      ...home.efforts.filter((e) => e.terms.length > 1 && e.part?.kind !== 'clutch'),
      ...home.nodes.flatMap((n) => this.grip(n, size)),
    ];
    const before = Float64Array.from(dynamics.speeds);
    const start = Float64Array.from(home.nodes, (n) => pace(n.id));
    const flow = dynamics.step(EVER, efforts, () => null, start);
    dynamics.speeds.set(before);
    return flow;
  }

  /** Holds the two sides of a clutch together. */
  private grip(node: Node, size: number): Effort[] {
    return this.joints
      .filter((j) => !j.open && j.slip?.limit !== undefined && j.terms[0]?.body === node.id)
      .map((j) => ({ terms: j.terms, at: (v) => [-size * 1e6 * v, -size * 1e6] }));
  }

  /** Torque at the driving arbor needed for each N·m at an arbor. */
  perTorque(arborId: string, from?: string): number {
    const flow = this.carry([{ arborId, torque: 1 }], from);
    return flow?.through.get(from ?? (this.home.get(arborId)?.root.id as string)) ?? 0;
  }

  /** Torque in every body when the loads are at rest, as a map from its id to N·m. */
  torques(loads: { arborId: string; torque: number }[]): Map<string, number> {
    const all = new Map<string, number>();
    for (const m of this.mechanisms) {
      const own = loads.filter((l) => this.home.get(l.arborId) === m);
      if (own.length === 0) continue;
      for (const [id, t] of this.carry(own, m.root.id)?.through ?? []) all.set(id, t);
    }
    return all;
  }

  /** Speeds and torques once all sources and loads balance, for each mechanism that is driven. */
  settle(): Map<Mechanism, Flow> {
    if (this.settled) return this.settled;
    this.settled = new Map();
    for (const m of this.mechanisms) {
      if (m.locked || m.sources.length === 0) continue;
      const before = Float64Array.from(m.dynamics.speeds);
      const { nominal } = this.context();
      // A governor shuts its engine far above the speed that it holds, so the search begins at that one.
      const governor = this.governorAt(m.root.id);
      const [fast, held] = governor ? [Math.abs(nominal(governor.arborId)), heldBy(governor)] : [0, 0];
      const share = held > 0 && fast > held ? held / fast : 1;
      const start = Float64Array.from(m.nodes, (n) => nominal(n.id) * share);
      this.settled.set(
        m,
        m.dynamics.step(EVER, m.efforts, () => null, start),
      );
      m.dynamics.speeds.set(before);
    }
    return this.settled;
  }

  /** Settled speed of a body in the direction it is driven, rpm. Zero when its sources cannot turn it. */
  steadyOf(id: string): number {
    const m = this.home.get(id);
    const speed = (m && this.settle().get(m)?.speeds.get(id)) ?? 0;
    const ahead = speed * this.way(id);
    const { nominal } = this.context();
    return ahead <= Math.abs(nominal(id)) * 2e-3 && !this.free.has(id) ? 0 : ahead / RAD_PER_RPM;
  }

  /** Speed of a source once it and its loads balance, rpm. Zero when it cannot turn them. */
  steady(source: SourcePart): number {
    return this.steadyOf(source.arborId);
  }

  /** Whether two bodies that a coupling should hold together settle at different speeds. The first should turn
   * `ratio` times as fast as the second. */
  slips(a: string, b: string, ratio = 1): boolean {
    const m = this.home.get(a);
    const speeds = m && this.settle().get(m)?.speeds;
    const { nominal } = this.context();
    const size = Math.max(Math.abs(nominal(a)), Math.abs(nominal(b) * ratio));
    return Math.abs((speeds?.get(a) ?? 0) - (speeds?.get(b) ?? 0) * ratio) > size * 2e-3;
  }

  // ---------------------------------------------------------------- moving

  /** Lets the sources and loads of a mechanism act for `dt` seconds. `pace` only slows down what is seen. */
  step(m: Mechanism, dt: number, pace = 1) {
    if (m.locked || m.adrift) return;
    if (varies(m)) return this.follow(m, dt * pace);
    const flow = m.dynamics.step(dt, m.efforts, (e) => {
      const [first] = e.terms;
      return first && e.terms.length === 1 ? this.turned(first.body) : null;
    });
    this.advance(m, (n) => (flow.speeds.get(n.id) as number) * dt * pace);
    this.note(m, flow);
  }

  /** The same where the place of a crank or a cam counts. That needs small steps, and slow motion is real. */
  private follow(m: Mechanism, time: number) {
    const bodies = m.efforts.flatMap((e) =>
      e.stands || e.pose || e.after ? e.terms.map((t) => t.body) : [],
    );
    let flow: Flow | null = null;
    // On average over the step it keeps its energy, but wheels that move in steps have to be where they should.
    const share = m.efforts.some((e) => e.pose) ? 1 : 0.5;
    for (let left = time; left > time * 1e-9; ) {
      const fastest = Math.max(...bodies.map((id) => Math.abs(this.speedOf(id))));
      const dt = Math.min(left, Math.max(time / 80, SMALL_TURN / (fastest || 1e-9)));
      const efforts = m.efforts.map((e) => this.atOnce(e, dt));
      const before = new Map(m.nodes.map((n) => [n.id, this.speedOf(n.id)]));
      flow = m.dynamics.step(dt, efforts, (e) => {
        const [first] = e.terms;
        return first && e.terms.length === 1 ? this.turned(first.body) : null;
      });
      const { speeds } = flow;
      const mean = (id: string) =>
        share * (speeds.get(id) as number) + (1 - share) * (before.get(id) as number);
      this.advance(m, (n) => mean(n.id) * dt);
      for (const e of m.efforts) e.after?.(dt, this.speedOf(e.terms[0]?.body ?? ''));
      left -= dt;
    }
    if (flow) this.note(m, flow);
  }

  /** An effort that depends on the place of its body, for the next short moment. */
  private atOnce(e: Effort, dt: number): Effort {
    if (e.pose) {
      const { terms, lead } = e.pose(
        (id) => this.angleOf(id),
        (id) => this.speedOf(id),
        dt,
      );
      return { ...e, terms, at: (speed) => e.at(speed - lead, null) };
    }
    const [term] = e.terms;
    if (!e.stands || !term) return e;
    const before = this.speedOf(term.body);
    // Halfway through the step, no energy is made up or lost on the way.
    const angle = (e.start ? this.turned(term.body) : this.angleOf(term.body)) + (before * dt) / 2;
    const [inertia, change] = e.swing?.(angle) ?? [0, 0];
    const slows = -inertia / dt - (change * before) / 2;
    return {
      ...e,
      at: (speed) => {
        const [torque, slope] = e.at(speed, angle);
        return [torque + slows * speed + (inertia * before) / dt, slope + slows];
      },
    };
  }

  /** Turns wheels that move in steps to a place that fits the arm that moves them. */
  private align(m: Mechanism) {
    for (const j of this.joints) {
      const [a, b] = j.terms;
      if (!j.aim || j.open || !a || !b || this.home.get(a.body) !== m) continue;
      const { every, to } = j.aim;
      const own = this.node(b.body);
      const off = to(this.angleOf(a.body)) - this.angleOf(own.id);
      const by = (off - every * Math.round(off / every)) / own.share;
      m.turned.set(own.cluster, (m.turned.get(own.cluster) as number) + by);
      for (const n of m.nodes) if (n.cluster === own.cluster) n.before -= by * n.share;
    }
  }

  /** Turns a mechanism as its first body does, with loads that depend on nothing. */
  turn(m: Mechanism, radians: number) {
    this.advance(m, (n) => n.ratio * radians);
  }

  private advance(m: Mechanism, by: (node: Node) => number) {
    const done = new Set<number>();
    for (const n of m.nodes) {
      if (done.has(n.cluster)) continue;
      done.add(n.cluster);
      m.turned.set(n.cluster, (m.turned.get(n.cluster) as number) + by(n) / n.share);
    }
  }

  /** How far a body has turned since the start, rad. */
  turned(id: string): number {
    const node = this.nodes.get(id);
    return node ? node.before + (this.home.get(id)?.turned.get(node.cluster) ?? 0) * node.share : 0;
  }

  /** Where it stands now, rad, so that all teeth meet. */
  angleOf(id: string): number {
    const node = this.nodes.get(id);
    return node ? node.phase + this.turned(id) - node.before : 0;
  }

  /** Whether something drives it, or would once every clutch and shifter takes hold. */
  private canBeDriven(m: Mechanism): boolean {
    const drives = this.design.parts.filter(isSource).filter((s) => !this.isAdrift(s.arborId));
    return m.sources.length > 0 || drives.some((s) => this.couldReach(s.arborId, m.root.id));
  }

  /** Goes on from where another version of the design stood, with the momentum it had. */
  adopt(before: Train) {
    for (const [id, now] of this.inside) Object.assign(now, before.inside.get(id));
    // A gear that has just been let go was where its arbor is.
    const was = (id: string) => (before.nodes.has(id) ? id : (this.nodes.get(id)?.arbor.id ?? id));
    for (const m of this.mechanisms) {
      const done = new Set<number>();
      for (const n of m.nodes) {
        if (!done.has(n.cluster)) m.turned.set(n.cluster, (before.angleOf(was(n.id)) - n.phase) / n.share);
        done.add(n.cluster);
        n.before = before.turned(was(n.id)) - (m.turned.get(n.cluster) as number) * n.share;
      }
      this.align(m);
      // A gear that was taken out of its train by hand was held by that hand. It does not spin on by itself.
      if (m.adrift || !this.canBeDriven(m)) continue;
      m.dynamics.join(new Map(m.nodes.map((n) => [n.id, before.speedOf(was(n.id))])));
    }
  }

  /** rad/s */
  speedOf(id: string): number {
    return this.home.get(id)?.dynamics.speed(id) ?? 0;
  }

  /** Notes speed and torque of every body of a mechanism, for the panels. */
  note(m: Mechanism, flow: Flow, faster = 1, stronger = 1) {
    for (const n of m.nodes) {
      const r = this.readings.get(n.id) as Reading;
      const omega = (flow.speeds.get(n.id) as number) * faster;
      r.rpm = omega / RAD_PER_RPM;
      r.torque = (flow.through.get(n.id) as number) * stronger;
      r.power = Math.abs(omega) * r.torque;
    }
  }
}

/** Whether what goes through a mechanism depends on where it stands. */
export const varies = (m: Mechanism) => m.efforts.some((e) => e.stands || e.pose || e.after);

/** The rule that two gears in mesh make. */
function meshOf(c: Contact): Joint {
  const [a, b] = [bodyOf(c.a), bodyOf(c.b)];
  return {
    ...{ id: c.id, contact: c, efficiency: c.forward, backward: c.backward },
    terms: [
      { body: a, k: c.ratio },
      { body: b, k: -1 },
    ],
    phase: (to, other) => (to === b ? phaseOfB(c, other) : phaseOfA(c, other)),
  };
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
  // Several gears may run loose on one arbor. Any of them says where it stands.
  const link = [...train.nodes.values()].find(
    (n) => n.arbor.id === arborId && n.drivenBy && 'contact' in n.drivenBy.via,
  )?.drivenBy;
  if (!link || !('contact' in link.via)) return null;
  const from: Point = link.from.arbor;
  const to = arborOf(design, arborId);
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const angle = mod((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI, 360);
  return { arbor: link.from.arbor, distance, angle, ...link.via };
}

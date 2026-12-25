import type { Effort, Joint } from './joint';

/** Solves a small linear system again and again. The factors are kept for as long as the matrix stays the same. */
class Solver {
  private readonly made: Float64Array;
  private readonly lu: Float64Array;
  private readonly row: Int32Array;
  private readonly size: Float64Array;
  private readonly weight: Float64Array;
  private ready = false;

  constructor(private readonly n: number) {
    this.made = new Float64Array(n * n);
    this.lu = new Float64Array(n * n);
    this.row = new Int32Array(n);
    this.size = new Float64Array(n);
    this.weight = new Float64Array(n);
  }

  solve(a: Float64Array, b: Float64Array): Float64Array | null {
    if (!this.ready || a.some((v, i) => v !== this.made[i])) {
      this.made.set(a);
      this.ready = this.factor();
      if (!this.ready) return null;
    }
    const { n, lu, row, size, weight } = this;
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const from = row[i] as number;
      let v = (b[from] as number) * (weight[from] as number);
      for (let j = 0; j < i; j++) v -= (lu[i * n + j] as number) * (x[j] as number);
      x[i] = v;
    }
    for (let i = n - 1; i >= 0; i--) {
      let v = x[i] as number;
      for (let j = i + 1; j < n; j++) v -= (lu[i * n + j] as number) * (x[j] as number);
      x[i] = v / (lu[i * n + i] as number);
    }
    for (let j = 0; j < n; j++) x[j] = (x[j] as number) * (size[j] as number);
    return x;
  }

  /** Columns and rows are brought to the same size first, because a watch and a mill differ by twenty digits. */
  private factor(): boolean {
    const { n, made, lu, row, size, weight } = this;
    const at = (list: Float64Array, i: number) => list[i] as number;
    for (let i = 0; i < n; i++) {
      let most = 0;
      for (let j = 0; j < n; j++) most = Math.max(most, Math.abs(at(made, i * n + j)));
      if (most === 0) return false;
      weight[i] = 1 / most;
      row[i] = i;
    }
    for (let j = 0; j < n; j++) {
      let most = 0;
      for (let i = 0; i < n; i++) most = Math.max(most, Math.abs(at(made, i * n + j) * at(weight, i)));
      if (most === 0) return false;
      size[j] = 1 / most;
      for (let i = 0; i < n; i++) lu[i * n + j] = (at(made, i * n + j) * at(weight, i)) / most;
    }
    for (let k = 0; k < n; k++) {
      let best = k;
      for (let i = k + 1; i < n; i++)
        if (Math.abs(at(lu, i * n + k)) > Math.abs(at(lu, best * n + k))) best = i;
      if (Math.abs(at(lu, best * n + k)) < 1e-14) return false;
      if (best !== k) {
        for (let j = 0; j < n; j++) {
          const v = at(lu, k * n + j);
          lu[k * n + j] = at(lu, best * n + j);
          lu[best * n + j] = v;
        }
        const r = row[k] as number;
        row[k] = row[best] as number;
        row[best] = r;
      }
      for (let i = k + 1; i < n; i++) {
        const f = at(lu, i * n + k) / at(lu, k * n + k);
        if (f === 0) continue;
        lu[i * n + k] = f;
        for (let j = k + 1; j < n; j++) lu[i * n + j] = at(lu, i * n + j) - f * at(lu, k * n + j);
      }
    }
    return true;
  }
}

/** Speeds, and what goes through every body, joint and effort at one moment. */
export interface Flow {
  /** rad/s, by body. */
  speeds: Map<string, number>;
  /** Torque that goes in at one place of a body and out at others, N·m. */
  through: Map<string, number>;
  /** For each joint, the torque it puts on each of its bodies, N·m, in the order of its terms. */
  joints: Map<string, number[]>;
  /** The same for efforts. */
  efforts: number[][];
  /** Power that the joints turn into heat, W. */
  lost: number;
}

/**
 * Some bodies whose speeds hang together, with only as many unknowns as there are ways to move. All torques
 * between them come out at the same time, so every joint can take its share of the power as friction.
 */
export class Dynamics {
  readonly speeds: Float64Array;
  private readonly index: Map<string, number>;
  private readonly solver: Solver;
  /** Way in which each joint pushes, from the last time. */
  private readonly push: number[];

  constructor(
    readonly bodies: string[],
    readonly inertia: Float64Array,
    /** Rigid joints that do not repeat each other. */
    readonly joints: Joint[],
    /** For each body, its speed for one unit of each free motion. */
    readonly basis: number[][],
  ) {
    this.index = new Map(bodies.map((id, i) => [id, i]));
    this.speeds = new Float64Array(bodies.length);
    this.push = joints.map(() => 1);
    this.solver = new Solver(bodies.length);
  }

  get freedom(): number {
    return this.basis[0]?.length ?? 0;
  }

  speed(body: string): number {
    const i = this.index.get(body);
    return i === undefined ? 0 : (this.speeds[i] as number);
  }

  /** Takes over speeds that the bodies had apart from each other. What they have in momentum is kept. */
  join(speeds: ReadonlyMap<string, number>) {
    const d = this.freedom;
    const a = new Float64Array(d * d);
    const b = new Float64Array(d);
    this.bodies.forEach((id, i) => {
      const row = this.basis[i] as number[];
      const mass = this.inertia[i] as number;
      for (let p = 0; p < d; p++) {
        b[p] = (b[p] as number) + (row[p] as number) * mass * (speeds.get(id) ?? 0);
        for (let q = 0; q < d; q++)
          a[p * d + q] = (a[p * d + q] as number) + (row[p] as number) * mass * (row[q] as number);
      }
    });
    const q = d > 0 ? new Solver(d).solve(a, b) : null;
    if (q) this.move(q, this.speeds);
  }

  private move(q: Float64Array | number[], into: Float64Array) {
    this.basis.forEach((row, i) => {
      into[i] = row.reduce((sum, k, p) => sum + k * (q[p] as number), 0);
    });
  }

  /**
   * One step of `dt` seconds. The torques are those at the end of the step, which keeps it stable however
   * stiff the parts are. With a very long step it finds where everything settles.
   */
  step(dt: number, efforts: Effort[], angle: (e: Effort) => number | null, from = this.speeds): Flow {
    const { bodies, inertia, joints, basis, push } = this;
    const n = bodies.length;
    const d = this.freedom;
    const terms = efforts.map((e) => e.terms.map((t) => [this.index.get(t.body) as number, t.k] as const));
    const ties = joints.map((j) => j.terms.map((t) => [this.index.get(t.body) as number, t.k] as const));
    const along = (list: readonly (readonly [number, number])[], v: Float64Array) =>
      list.reduce((sum, [i, k]) => sum + k * (v[i] as number), 0);
    const slopes = efforts.map((_, e) =>
      Array.from({ length: d }, (_, p) =>
        (terms[e] as [number, number][]).reduce(
          (sum, [i, k]) => sum + k * ((basis[i] as number[])[p] as number),
          0,
        ),
      ),
    );
    let speeds = Float64Array.from(from);
    let force: Float64Array = new Float64Array(n);
    // Where each effort is looked at. It moves until it agrees with the speeds that come out.
    const look = terms.map((t) => along(t, speeds));
    const flips = joints.map(() => 0);
    const share = joints.map((j) => j.terms.map(() => 1));
    const angles = efforts.map(angle);
    const read = efforts.map((e, i) => e.at(look[i] as number, angles[i] as number | null));

    for (let round = 0; round < 60; round++) {
      joints.forEach((joint, j) => {
        const wait = (flips[j] as number) > 8;
        joint.terms.forEach((t, i) => {
          const [body] = (ties[j] as [number, number][])[i] as [number, number];
          // Whoever receives the power gets a little less than the others put in.
          const gets = (push[j] as number) * t.k * (speeds[body] as number) > 0;
          const part =
            i === 0 && joint.terms.length === 2 ? (joint.backward ?? joint.efficiency) : joint.efficiency;
          (share[j] as number[])[i] = gets && !wait ? part : 1;
        });
      });
      const a = new Float64Array(n * n);
      const b = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const mass = (inertia[i] as number) / dt;
        for (let p = 0; p < d; p++) a[i * n + p] = mass * ((basis[i] as number[])[p] as number);
        b[i] = mass * (from[i] as number);
      }
      efforts.forEach((_, e) => {
        const [torque, slope] = read[e] as [number, number];
        const base = torque - slope * (look[e] as number);
        for (const [i, k] of terms[e] as [number, number][]) {
          b[i] = (b[i] as number) + k * base;
          if (slope === 0) continue;
          for (let p = 0; p < d; p++)
            a[i * n + p] = (a[i * n + p] as number) - k * slope * ((slopes[e] as number[])[p] as number);
        }
      });
      ties.forEach((tie, j) => {
        tie.forEach(([i, k], t) => {
          a[i * n + d + j] = (a[i * n + d + j] as number) - k * ((share[j] as number[])[t] as number);
        });
      });
      const x = this.solver.solve(a, b);
      if (!x) break;
      const next = new Float64Array(n);
      this.move(x, next);
      let settled = true;
      joints.forEach((_, j) => {
        const way = Math.sign(x[d + j] as number) || 1;
        if (way !== push[j]) {
          push[j] = way;
          flips[j] = (flips[j] as number) + 1;
          if ((flips[j] as number) <= 9) settled = false;
        }
      });
      for (let i = 0; i < n; i++)
        if (Math.sign(next[i] as number) !== Math.sign(speeds[i] as number) && round < 12) settled = false;
      efforts.forEach((e, i) => {
        const was = look[i] as number;
        let to = along(terms[i] as [number, number][], next);
        const { knee } = e;
        // Dry friction turns over at its knee. Jumping past it from side to side would never end.
        if (knee !== undefined && was !== knee && Math.sign(was - knee) === -Math.sign(to - knee)) to = knee;
        // Curves that bend the wrong way, like that of a water wheel, are closed in on from both sides.
        if (round > 10) to = (to + was) / 2;
        const [torque, slope] = read[i] as [number, number];
        const now = e.at(to, angles[i] as number | null);
        const guess = torque + slope * (to - was);
        if (Math.abs(now[0] - guess) > 1e-6 * Math.max(Math.abs(torque), Math.abs(now[0]), 1e-300))
          settled = false;
        look[i] = to;
        read[i] = now;
      });
      speeds = next;
      force = x.subarray(d);
      if (settled && round > 0) break;
    }
    this.speeds.set(speeds);
    return this.flow(speeds, force, share, ties, terms, read, look);
  }

  private flow(
    speeds: Float64Array,
    force: Float64Array,
    share: number[][],
    ties: (readonly [number, number])[][],
    terms: (readonly [number, number])[][],
    read: [number, number][],
    look: number[],
  ): Flow {
    const [into, out] = [new Float64Array(this.bodies.length), new Float64Array(this.bodies.length)];
    const count = (i: number, torque: number) => {
      const list = torque > 0 ? into : out;
      list[i] = (list[i] as number) + Math.abs(torque);
    };
    let lost = 0;
    const joints = new Map<string, number[]>();
    this.joints.forEach((joint, j) => {
      const torques = (ties[j] as [number, number][]).map(([i, k], t) => {
        const torque = (force[j] as number) * k * ((share[j] as number[])[t] as number);
        count(i, torque);
        lost -= torque * (speeds[i] as number);
        return torque;
      });
      joints.set(joint.id, torques);
    });
    const efforts = terms.map((list, e) => {
      const v = list.reduce((sum, [i, k]) => sum + k * (speeds[i] as number), 0);
      const [torque, slope] = read[e] as [number, number];
      const now = torque + slope * (v - (look[e] as number));
      return list.map(([i, k]) => {
        count(i, k * now);
        return k * now;
      });
    });
    const by = (value: (i: number) => number) => new Map(this.bodies.map((id, i) => [id, value(i)]));
    return {
      ...{ joints, efforts, lost },
      speeds: by((i) => speeds[i] as number),
      through: by((i) => Math.max(into[i] as number, out[i] as number)),
    };
  }
}

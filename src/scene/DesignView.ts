import {
  Box3,
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  type Object3D,
  type Plane,
  Quaternion,
  type Raycaster,
  Vector3,
} from 'three/webgpu';
import { lyingSpan, pillarsOf, seatUnder } from '../engine/compose';
import {
  type Arbor,
  type Design,
  type HandPart,
  halfHeight,
  isMachine,
  KITS,
  type Part,
  type Plate,
  type Point,
  partsOn,
} from '../engine/design';
import { blocksOf, boundsOf, mainPlate, rangeOf, type Staff, top } from '../engine/frame';
import type { Vec2 } from '../engine/gear';
import { type Walls, wallsOf } from '../engine/housing';
import { innerOf } from '../engine/inner';
import { circle, plateOutline, plateReach, windowsOf } from '../engine/outline';
import { specOf } from '../engine/parts';
import { offCentre } from '../engine/parts/hand';
import { axisOf } from '../engine/space';
import type { Analysis } from '../state/analysis';
import { simulation } from '../state/simulation';
import type { Cover } from '../state/store';
import { hourMarks, hourRing } from './dial';
import { toneOf } from './gears';
import { bearing, rod, screwHead, socketHead } from './hardware';
import { ghost, metal } from './materials';
import { Piece } from './Piece';
import { builderOf } from './parts';
import { buildInner } from './parts/inner';
import { BLUED, CAST, GOLD, IRON, OAK, OAK_DARK, STEEL, STONES } from './parts/tones';
import { nextRound } from './shared';
import { extrude } from './solids';
import { FLOOR_Y } from './studio';

const TAU = Math.PI * 2;
/** The largest side of any design, in world units. Everything is drawn at the size of a small table. */
const WORLD = 4.2;

const moved = (points: Vec2[], { x, y }: Point): Vec2[] => points.map(([px, py]) => [px + x, py + y]);

/** Frames and everything else that does not turn, when colours stand for speed or torque. */
const CLAY = '#cdc1b1';

/** Something whose height follows the levels as they come apart. */
interface Lifted {
  object: Object3D;
  /** Height it belongs to, and where its own origin is, as drawn. */
  level: number;
  base: number;
}

/** The 3D model of a design. It is built at a convenient size and scaled to the table. */
export class DesignView {
  readonly root = new Group();
  /** Radius of the plinth and the height of the model, in world units. */
  readonly size: { radius: number; height: number; upright: boolean; tall?: boolean };
  private readonly model = new Group();
  private readonly pieces = new Map<string, Piece>();
  private readonly lifted: Lifted[] = [];
  private readonly spins: { body: string; group: Group }[] = [];
  private readonly ticks: (() => void)[] = [];
  private readonly stand = new Group();
  /** Plates, and the walls of a housing. What covers the wheels can be made clear or taken away. */
  private readonly plates: { plate: Plate; piece: Piece; covers: boolean }[] = [];
  private readonly walls: Walls | null;
  /** Real millimetres to the size it is built at. */
  private readonly k: number;
  private readonly scale: number;
  private readonly middle: number;
  private spread = -1;
  private painted = false;
  private readonly staffs: Staff[];
  /** Pieces that belong to something that has another piece of its own. */
  private readonly loose: { id: string; piece: Piece }[] = [];

  constructor(
    private readonly design: Design,
    analysis: Analysis,
    flipped: boolean,
  ) {
    nextRound();
    this.k = KITS[design.kind].detail;
    this.walls = wallsOf(design);
    this.staffs = analysis.staffs;
    const box = boundsOf(design) ?? { left: -1, right: 1, bottom: -1, top: 1 };
    const range = rangeOf(design);
    const extent = Math.max(box.right - box.left, box.top - box.bottom, KITS[design.kind].extent * 0.45);
    this.scale = WORLD / (extent * this.k);
    this.middle = (range.low + range.high) / 2;

    for (const plate of design.plates) this.buildPlate(plate);
    if (this.walls) this.buildWalls(this.walls);
    this.buildPillars();
    for (const arbor of design.arbors) this.buildArbor(arbor);
    for (const part of design.parts) this.buildPart(part);

    const upright = design.pose === 'upright';
    this.model.position
      .set(-(box.left + box.right) / 2, -(box.top + box.bottom) / 2, 0)
      .multiplyScalar(this.k);
    const turned = new Group();
    if (flipped) turned.rotation.y = Math.PI;
    turned.add(this.model);
    this.root.add(turned, this.stand);
    const s = this.scale;
    this.root.scale.setScalar(s);
    const deep = (flipped ? -range.high : range.low) * this.k;
    const thick = (range.high - range.low) * this.k;
    if (upright) {
      const half = ((box.top - box.bottom) / 2) * this.k;
      const gap = 14 / s / 100;
      turned.position.z = -((flipped ? -1 : 1) * (range.low + range.high) * this.k) / 2;
      this.root.position.y = FLOOR_Y + (half + gap) * s;
      this.buildLegs(-half - gap, half, box);
      const width = ((box.right - box.left) / 2) * this.k;
      this.size = {
        radius: Math.max(width, thick) * s * (design.kind === 'large' ? 1.02 : 0.8),
        height: (2 * half + gap) * s,
        upright,
      };
    } else {
      this.root.rotation.x = -Math.PI / 2;
      const base = mainPlate(design);
      const under = base ? (flipped ? -top(base) : base.z) * this.k - deep : 0;
      const gap = under > 0.5 ? 6 / s / 100 : 0;
      this.root.position.y = FLOOR_Y + (gap - deep) * s;
      if (base && gap > 0) this.buildHolder(base, deep - gap, deep + under, flipped, box);
      const wide = (Math.hypot(box.right - box.left, box.top - box.bottom) / 2) * this.k;
      this.size = { radius: Math.min(wide, WORLD / s / 1.55) * s * 1.12, height: thick * s, upright };
      // A mill is looked at from the ground, and a gearbox from above.
      if (design.kind === 'large' && thick * s > this.size.radius * 0.9) this.size.tall = true;
    }
  }

  private piece(id: string): Piece {
    const piece = this.pieces.get(id) ?? new Piece(this.pieces.size % 2 === 0 ? 1 : -1);
    piece.group.userData.partId = id;
    this.pieces.set(id, piece);
    return piece;
  }

  /** Lets an object rise with its level. `base` is where its own zero is, in real millimetres. */
  private lift(object: Object3D, base: number, level = base) {
    this.lifted.push({ object, base, level });
  }

  // ------------------------------------------------------------ frame

  private buildPlate(plate: Plate) {
    const piece = this.piece(plate.id);
    const { k } = this;
    const outline = plateOutline(plate).map(([x, y]): Vec2 => [x * k, y * k]);
    const thick = plate.thickness * k;
    const edge = Math.min(0.08 * thick, 0.8);
    if (plate.role === 'dial') {
      const radius = plateReach(plate) * k;
      const faces = this.design.parts.find((p): p is HandPart => p.kind === 'hand')?.faces ?? 'up';
      const windows = windowsOf(this.design, plate).map((w) => w.map(([x, y]): Vec2 => [x * k, y * k]));
      const holes = [circle(radius * 0.05, 48), ...windows];
      piece.add(extrude(outline, holes, 0, thick, edge), '#ece3d4', 0.55, 0);
      const side = faces === 'down' ? -1 : 1;
      const read = windows.map((w) => w.map(([x, y]): Vec2 => [side * x, y]));
      const ring = hourRing(radius * 0.05, radius * 0.985, this.design.kind === 'watch', read);
      if (faces === 'down') ring.rotation.y = Math.PI;
      ring.receiveShadow = true;
      ring.position.z = faces === 'down' ? -0.1 : thick + 0.1;
      piece.group.add(ring);
      if (this.design.kind === 'watch') {
        const small = this.design.parts.flatMap((p) => {
          const arbor = this.design.arbors.find((a) => a.id === p.arborId);
          const scales = arbor
            ? (specOf(p).flats?.(p, this.design) ?? []).filter((f) => f.front && f.print)
            : [];
          if (arbor && scales.length > 0)
            return scales.map((f) => ({
              ...{
                x: (side * (arbor.x - plate.x) + (f.x ?? 0)) * k,
                y: (arbor.y - plate.y + (f.y ?? 0)) * k,
              },
              r: Math.max(...(f.loops()[0] ?? []).map(([x, y]) => Math.hypot(x, y))) * k,
            }));
          if (!arbor || !(p.kind === 'reserve' || (p.kind === 'hand' && offCentre(this.design, p))))
            return [];
          return [{ x: side * (arbor.x - plate.x) * k, y: (arbor.y - plate.y) * k, r: p.length * 1.16 * k }];
        });
        const taken = ([x, y]: Vec2) =>
          small.some((s) => Math.hypot(s.x - x, s.y - y) < s.r) ||
          read.some((loop) => loop.some(([u, v]) => Math.hypot(u - x, v - y) < radius * 0.13));
        const marks = piece.add(hourMarks(radius * 0.985, taken), STEEL, 0.3);
        if (faces === 'down') marks.rotation.y = Math.PI;
        marks.position.z = ring.position.z;
      }
    } else {
      const [hex, roughness, metalness] = toneOf(plate.material);
      const small = this.design.kind === 'watch';
      const kind = small ? 'jewel' : this.design.kind === 'machine' ? 'balls' : 'bush';
      const holes: { x: number; y: number; r: number }[] = [];
      for (const s of this.staffs) {
        if (!s.bearings.some((b) => b.id === plate.id)) continue;
        const r = (s.diameter / 2) * k;
        const at = { x: (s.x - plate.x) * k, y: (s.y - plate.y) * k };
        // Two arbors in line share one hole.
        if (holes.some((h) => Math.hypot(h.x - at.x, h.y - at.y) < 3)) continue;
        const seat = small ? Math.max(r * 2.5, 4.2) : r * (kind === 'balls' ? 2 : 1.6);
        holes.push({ ...at, r: seat });
        for (const { body, hex, roughness, metalness } of bearing(kind, r, seat, thick))
          piece.add(body, hex, roughness, metalness).position.set(at.x, at.y, 0);
      }
      const own = holes.map((h) => moved(circle(h.r, 48), h));
      const finish = !small ? 'plain' : plate.role === 'bridge' ? 'striped' : 'grained';
      piece.add(
        extrude(outline, own, 0, thick, edge),
        hex,
        roughness + 0.08,
        metalness * 0.75,
        piece.group,
        finish,
      );
    }
    piece.group.position.set(plate.x * k, plate.y * k, 0);
    this.lift(piece.group, plate.z);
    this.model.add(piece.group);
    this.plates.push({ plate, piece, covers: plate.id !== mainPlate(this.design)?.id });
  }

  /** The walls of a housing, with a rim and screws around its edge. They look and act like their plate. */
  private buildWalls({ plate, outer, inner, low, high, thickness, lid }: Walls) {
    const { k } = this;
    const piece = new Piece(-1);
    this.loose.push({ id: plate.id, piece });
    piece.group.userData.partId = plate.id;
    const big = (loop: Vec2[], by = 1) => loop.map(([x, y]): Vec2 => [x * k * by, y * k * by]);
    const [hex, roughness] = toneOf(plate.material);
    const tall = (high - low) * k;
    const chamfer = Math.min(thickness * k * 0.12, 1.2);
    piece.add(extrude(big(outer), [big(inner)], 0, tall, chamfer), hex, roughness + 0.12, 0.7);
    piece.group.position.set(plate.x * k, plate.y * k, 0);
    this.lift(piece.group, low);
    this.model.add(piece.group);
    this.plates.push({ plate, piece, covers: true });
    if (!lid) return;
    const cover = this.piece(lid.id);
    const r = Math.min(thickness * 0.36, KITS[this.design.kind].bridge.radius * 0.3) * k;
    const count = 8;
    for (let i = 0; i < count; i++) {
      const at = Math.round(((i + 0.5) / count) * outer.length) % outer.length;
      const [a, b] = [outer[at], inner[Math.round(((i + 0.5) / count) * inner.length) % inner.length]];
      if (!a || !b) continue;
      const head = cover.add(socketHead(r, r * 0.8, i * 0.7), STEEL, 0.4);
      head.position.set(((a[0] + b[0]) / 2) * k, ((a[1] + b[1]) / 2) * k, lid.thickness * k);
    }
  }

  private buildPillars() {
    const { k } = this;
    const radius = KITS[this.design.kind].bridge.radius * 0.5;
    const machine = isMachine(this.design);
    for (const [i, p] of pillarsOf(this.design).entries()) {
      if (p.plateId === this.walls?.lid?.id) continue;
      const piece = this.piece(p.plateId);
      const plate = this.design.plates.find((q) => q.id === p.plateId) as Plate;
      if (this.design.kind === 'large' && plate.material === 'oak') {
        const post = piece.add(
          new BoxGeometry(radius * 2 * k, radius * 2 * k, (p.from - p.to) * -k),
          OAK_DARK,
          0.8,
        );
        post.position.set((p.x - plate.x) * k, (p.y - plate.y) * k, ((p.from - p.to) * k) / 2);
        continue;
      }
      const post = piece.add(rod(radius * k, (p.from - p.to) * k, 0, 48), STEEL);
      const size = radius * 0.62 * k;
      const head = machine
        ? piece.add(socketHead(size, size * 0.7, i * 0.9), STEEL, 0.36)
        : piece.add(screwHead(size, size * 0.42, i * 2.4), BLUED, 0.4);
      post.position.set((p.x - plate.x) * k, (p.y - plate.y) * k, 0);
      head.position.set((p.x - plate.x) * k, (p.y - plate.y) * k, plate.thickness * k * 0.98);
    }
  }

  /** What carries a movement on the bench: a ring under its plate, or four feet. */
  private buildHolder(
    base: Plate,
    from: number,
    to: number,
    flipped: boolean,
    box: { left: number; right: number; top: number; bottom: number },
  ) {
    const { k } = this;
    const tin = metal('#b9ab99', 0.6, 0.35);
    const x = (flipped ? -1 : 1) * (base.x - (box.left + box.right) / 2) * k;
    const y = (base.y - (box.top + box.bottom) / 2) * k;
    const add = (mesh: Mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.stand.add(mesh);
    };
    if (this.design.kind === 'large') {
      // Courses of stone, a little narrower than the floor on top of them.
      const reach = plateReach(base) * k;
      const shrink = (share: number) =>
        moved(
          plateOutline(base).map(([px, py]): Vec2 => [(flipped ? -1 : 1) * px * k * share, py * k * share]),
          { x, y },
        );
      const courses = Math.max(1, Math.min(9, Math.round((to - from) / (260 * k))));
      const stone = metal(STONES, 0.95, 0);
      for (let i = 0; i < courses; i++) {
        const at = (n: number) => from + ((to - from) * n) / courses;
        const share = 0.985 - (i / courses) * 0.02;
        add(new Mesh(extrude(shrink(share), [shrink(share - 18 / reach)], at(i), at(i + 1), 0.5), stone));
      }
      return;
    }
    const dial = this.design.plates.find((p) => p.role === 'dial');
    if (base.shape.type === 'round' && dial && !flipped && dial.z < base.z) {
      // It lies on the edge of its dial, over a ring that leaves room for the hands.
      const r = plateReach(dial) * k;
      const foot = (dial.z - rangeOf(this.design).low) * k + from + 6 / this.scale / 100;
      add(new Mesh(extrude(circle(r * 0.99, 160), [circle(r * 0.93, 160)], from, foot, 0.4), tin));
      return;
    }
    if (base.shape.type === 'round' && !isMachine(this.design)) {
      const r = base.shape.radius * k;
      add(
        new Mesh(
          extrude(
            moved(circle(r * 1.03, 160), { x, y }),
            [moved(circle(r * 0.985, 160), { x, y })],
            from,
            to + base.thickness * k * 0.4,
            0.4,
          ),
          tin,
        ),
      );
      return;
    }
    const { shape } = base;
    const round = shape.type === 'round' ? shape.radius * 0.6 : 10;
    const reachX = (shape.type === 'rect' ? shape.width * 0.44 : round) * k;
    const reachY = (shape.type === 'rect' ? shape.height * 0.4 : round) * k;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const foot = new Mesh(rod(Math.max(9, reachX * 0.07), from, to, 40), tin);
      foot.position.set(x + sx * reachX, y + sy * reachY, 0);
      add(foot);
    }
  }

  /** Two legs under a design that stands, or a board behind a clock with a pendulum. */
  private buildLegs(
    floor: number,
    half: number,
    box: { left: number; right: number; top: number; bottom: number },
  ) {
    const { k } = this;
    const base = mainPlate(this.design);
    const wood = metal('#8f7a68', 0.75, 0);
    const steel = metal('#a0978d', 0.5, 0.6);
    const range = rangeOf(this.design);
    const back = ((range.low - range.high) / 2) * k;
    const add = (mesh: Mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.stand.add(mesh);
    };
    const swing = this.design.parts.some((p) => p.kind === 'escapement' && p.type === 'deadbeat');
    const cx = ((base?.x ?? 0) - (box.left + box.right) / 2) * k;
    const cy = ((base?.y ?? 0) - (box.top + box.bottom) / 2) * k;
    const reachBase = base ? plateReach(base) * k : 60;
    if (swing) {
      const width = reachBase * 0.92;
      const board = Array.from({ length: 160 }, (_, i): Vec2 => {
        const a = (i / 160) * TAU;
        const soft = (v: number) => Math.sign(v) * Math.abs(v) ** 0.14;
        return [
          cx + width * soft(Math.cos(a)),
          (half + floor + 8) / 2 + ((half - floor + 8) / 2) * soft(Math.sin(a)),
        ];
      });
      add(new Mesh(extrude(board, [], back - 40, back - 32, 2), wood));
      for (const [sx, sy] of [
        [-1, 1],
        [1, 1],
        [-1, -1],
        [1, -1],
      ] as const) {
        const post = new Mesh(rod(4, back - 34, back + 1, 40), steel);
        post.position.set(cx + sx * reachBase * 0.62, cy + sy * reachBase * 0.62, 0);
        add(post);
      }
      const foot = new Mesh(new BoxGeometry(width * 1.7, 10, 74), wood);
      foot.position.set(cx, floor + 5, back - 20);
      add(foot);
      return;
    }
    for (const side of [-1, 1]) {
      const height = cy - floor;
      const leg = new Mesh(new BoxGeometry(12, height, 12), steel);
      leg.position.set(
        cx + side * reachBase * 0.55,
        floor + height / 2,
        back + ((base?.z ?? 0) - range.low) * k - 6.2,
      );
      const foot = new Mesh(new BoxGeometry(18, 7, Math.max(70, (range.high - range.low) * k * 0.8)), steel);
      foot.position.set(leg.position.x, floor + 3.5, 0);
      add(leg);
      add(foot);
    }
  }

  // ------------------------------------------------------------ arbors and parts

  private buildArbor(arbor: Arbor) {
    const { k } = this;
    const spin = new Group();
    const { u, v, d } = axisOf(arbor);
    const holder = new Group();
    const piece = this.piece(arbor.id);
    const steel = arbor.hold === 'sleeve' ? GOLD : STEEL;
    const r = (arbor.diameter / 2) * k;
    if (arbor.lying) {
      const basis = new Matrix4().makeBasis(new Vector3(...u), new Vector3(...v), new Vector3(...d));
      holder.quaternion.copy(new Quaternion().setFromRotationMatrix(basis));
      holder.position.set(arbor.x * k, arbor.y * k, 0);
      this.lift(holder, arbor.lying.z);
      const { from, to } = lyingSpan(this.design, arbor);
      piece.add(rod(r, from * k, to * k, 40), steel);
      holder.add(piece.group);
      this.buildBlocks(arbor);
    } else {
      holder.position.set(arbor.x * k, arbor.y * k, 0);
      const staff = this.staffs.find((s) => s.id === arbor.id);
      const [from, to] = [staff?.from ?? 0, staff?.to ?? 1];
      const bar = piece.add(rod(r, -0.5, 0.5, 40), steel);
      this.ticks.push(() => {
        const [a, b] = [this.height(from), this.height(to)];
        bar.scale.z = b - a;
        bar.position.z = (a + b) / 2;
      });
      this.model.add(piece.group);
      piece.group.position.set(arbor.x * k, arbor.y * k, 0);
    }
    holder.add(spin);
    this.model.add(holder);
    this.spins.push({ body: arbor.id, group: spin });
  }

  /** Bearing blocks that carry a lying arbor on the plates below, or on a pier when there is none. */
  private buildBlocks(arbor: Arbor) {
    const { k, design } = this;
    const base = mainPlate(design);
    if (!arbor.lying || !base) return;
    const { z, angle } = arbor.lying;
    const piece = this.piece(arbor.id);
    const size = arbor.diameter * 2.2 * k;
    if (design.kind !== 'large') {
      const height = (z - top(base)) * k;
      if (height <= 0) return;
      for (const at of blocksOf(design, arbor)) {
        const block = piece.add(
          new BoxGeometry(height + size / 2, size, arbor.diameter * k),
          CAST,
          0.45,
          0.7,
        );
        // Across the arbor, its first direction points up.
        block.position.set(-height / 2 + size / 4, 0, at * k);
      }
      return;
    }
    const { from, to } = lyingSpan(design, arbor);
    const taken = partsOn(design, arbor.id);
    const free = (at: number) =>
      !taken.some((p) => Math.abs(p.at - at) < arbor.diameter * 0.7 + halfHeight(p));
    const seat = (at: number) => {
      const turn = (angle * Math.PI) / 180;
      return seatUnder(design, { x: arbor.x + at * Math.cos(turn), y: arbor.y + at * Math.sin(turn) }, z);
    };
    const spots: { at: number; floor: number }[] = [];
    const step = arbor.diameter * 0.25;
    for (let at = from + arbor.diameter * 0.8; at <= to - arbor.diameter * 0.8; at += step) {
      const floor = seat(at);
      if (floor !== null && free(at)) spots.push({ at, floor });
    }
    const held = [spots[0], spots.at(-1)].filter((s, i, all) => s !== undefined && all.indexOf(s) === i);
    const wheel = taken.find((p) => p.kind === 'waterwheel');
    if (wheel) {
      // A water wheel turns between the wall of the mill and a pier of its own.
      const out = wheel.at > (from + to) / 2 ? to - arbor.diameter * 0.8 : from + arbor.diameter * 0.8;
      if (seat(out) === null) held.push({ at: out, floor: rangeOf(design).low });
    }
    for (const spot of held) {
      if (!spot) continue;
      const height = (z - spot.floor) * k - size * 0.5;
      const stone = seat(spot.at) === null;
      const [deep, foot] = [arbor.diameter * k * (stone ? 1.5 : 1.1), size * (stone ? 1.3 : 0.75)];
      if (height > 0) {
        const wide = foot + height * (stone ? 0.08 : 0.16);
        const post: Vec2[] = [
          [-height - size * 0.5, -wide],
          [-size * 0.5, -foot],
          [-size * 0.5, foot],
          [-height - size * 0.5, wide],
        ];
        const mesh = piece.add(
          extrude(post, [], -deep / 2, deep / 2, 0.4),
          stone ? STONES : OAK,
          stone ? 0.95 : 0.8,
          0,
        );
        mesh.position.z = spot.at * k;
      }
      const cap: Vec2[] = circle(size * 0.55, 48).map(([u, v]) => [Math.max(u, -size * 0.5), v]);
      const bearing = piece.add(extrude(cap, [], -deep * 0.4, deep * 0.4, 0.3), IRON, 0.5, 0.7);
      bearing.position.z = spot.at * k;
    }
  }

  /** What turns with an arbor, or with a gear that runs loose on it. */
  private turning(body: string): Group {
    const found = this.spins.find((s) => s.body === body);
    if (found) return found.group;
    const part = this.design.parts.find((p) => p.id === body);
    const own = new Group();
    this.turning(part?.arborId as string).parent?.add(own);
    this.spins.push({ body, group: own });
    return own;
  }

  private buildPart(part: Part) {
    const { design, k, model } = this;
    const arbor = design.arbors.find((a) => a.id === part.arborId) as Arbor;
    const piece = this.piece(part.id);
    const place = (object: Object3D) => {
      if (arbor.lying) object.position.z = part.at * k;
      else this.lift(object, part.at);
    };
    const own = (object: Object3D) => {
      if (object !== piece.group) object.userData.partId ??= part.id;
      piece.adopt(object);
      return object;
    };
    builderOf(part)(part, {
      ...{ design, k, arbor, bore: (arbor.diameter / 2) * k, piece, model },
      turning: (body) => this.turning(body),
      mount: (object = piece.group, body = arbor.id) => {
        this.turning(body).add(object);
        place(own(object));
      },
      fix: (object) => {
        this.turning(arbor.id).parent?.add(object);
        place(own(object));
      },
      lift: (object, base, level) => this.lift(object, base, level),
      tick: (update) => this.ticks.push(update),
    });
    const inner = innerOf(design, part.id);
    if (inner)
      buildInner(part, inner, {
        ...{ k, piece, model, height: (z) => this.height(z) },
        lift: (object, base, level) => this.lift(object, base, level),
        tick: (update) => this.ticks.push(update),
      });
  }

  // ------------------------------------------------------------ every frame

  /** Where a real height is drawn, with the levels moved apart. */
  private height(z: number): number {
    return (z + (z - this.middle) * this.spread * 3) * this.k;
  }

  /** Colours that stand for speed or torque, or null for the metals themselves. */
  paint(colour: ((id: string) => string | null) | null) {
    this.painted = colour !== null;
    if (!colour) return;
    for (const { id, piece } of this.all()) piece.look.paint.set(colour(id) ?? CLAY);
  }

  private all() {
    return [...[...this.pieces].map(([id, piece]) => ({ id, piece })), ...this.loose];
  }

  /** Brings the model up to date. True while a colour is still on its way. */
  update(state: {
    explode: number;
    cover: Cover;
    selection: string[];
    hovered: string | null;
    hidden: string[];
    faults: ReadonlySet<string>;
  }): boolean {
    if (this.spread !== state.explode) {
      this.spread = state.explode;
      for (const { object, base, level } of this.lifted)
        object.position.z = this.height(level) + (base - level) * this.k;
    }
    for (const { body, group } of this.spins) group.rotation.z = simulation.angle(body);
    for (const tick of this.ticks) tick();
    for (const { plate, piece, covers } of this.plates) {
      piece.setClear(state.cover === 'clear' && covers);
      piece.group.visible = !(state.cover === 'hidden' && covers) && !state.hidden.includes(plate.id);
    }
    const chosen = new Set(state.selection);
    let busy = false;
    for (const { id, piece } of this.all()) {
      const to = { chosen: chosen.has(id), hovered: state.hovered === id, painted: this.painted };
      if (piece.update({ ...to, fault: state.faults.has(id) })) busy = true;
    }
    if (state.hidden.length === 0) return busy;
    this.model.traverse((o) => {
      const id = o.userData.partId as string | undefined;
      if (!id || this.plates.some((p) => p.plate.id === id)) return;
      const owner = this.design.parts.find((p) => p.id === id)?.arborId ?? id;
      o.visible = !state.hidden.includes(id) && !state.hidden.includes(owner);
    });
    return busy;
  }

  /** What a ray meets first. Outlines are looked through, unless there is nothing behind them. */
  pick(raycaster: Raycaster, cut: Plane | null): string | null {
    let outline: string | null = null;
    for (const hit of raycaster.intersectObject(this.model, true)) {
      if (cut && cut.distanceToPoint(hit.point) < 0) continue;
      let object: Object3D | null = hit.object;
      let seen = true;
      let id: string | null = null;
      while (object) {
        seen &&= object.visible;
        id ??= (object.userData.partId as string | undefined) ?? null;
        object = object.parent;
      }
      if (!seen || !id) continue;
      if (!(hit.object instanceof Mesh) || hit.object.material !== ghost) return id;
      outline ??= id;
    }
    return outline;
  }

  /** Points all over the model as it is now, in the world, to see how much room it takes. */
  outline(): Vector3[] {
    this.root.updateMatrixWorld(true);
    const points: Vector3[] = [];
    this.root.traverseVisible((o) => {
      if (!(o instanceof Mesh)) return;
      const position = o.geometry.getAttribute('position');
      const step = Math.max(1, Math.floor(position.count / 90));
      for (let i = 0; i < position.count; i += step)
        points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld));
    });
    return points;
  }

  /** The middle of some things as they are shown now, in the world. An arbor or group counts with all of it. */
  middleOf(ids: string[]): Vector3 | null {
    const { parts, groups } = this.design;
    const all = new Set(ids);
    for (const g of groups) if (all.has(g.id)) for (const m of g.members) all.add(m);
    for (const p of parts) if (all.has(p.arborId)) all.add(p.id);
    this.root.updateMatrixWorld(true);
    const box = new Box3();
    for (const { id, piece } of this.all()) if (all.has(id)) box.expandByObject(piece.group);
    return box.isEmpty() ? null : box.getCenter(new Vector3());
  }

  dispose() {
    this.root.removeFromParent();
    for (const { piece } of this.all()) piece.dispose();
    this.stand.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
  }
}

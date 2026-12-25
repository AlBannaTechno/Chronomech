import {
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  type Object3D,
  Quaternion,
  type Raycaster,
  Vector3,
} from 'three/webgpu';
import { lyingSpan, pillarsOf } from '../engine/compose';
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
import { boundsOf, mainPlate, rangeOf, type Staff, top } from '../engine/frame';
import type { Vec2 } from '../engine/gear';
import { circle, plateOutline, plateReach, windowsOf } from '../engine/outline';
import { axisOf } from '../engine/space';
import type { Analysis } from '../state/analysis';
import { simulation } from '../state/simulation';
import type { Cover } from '../state/store';
import { hourRing } from './dial';
import { toneOf } from './gears';
import { rod } from './hardware';
import { frameMetal } from './materials';
import { Piece } from './Piece';
import { builderOf } from './parts';
import { BLUED, GARNET, GOLD, STEEL } from './parts/tones';
import { extrude } from './solids';
import { FLOOR_Y } from './studio';

const TAU = Math.PI * 2;
/** The largest side of any design, in world units. Everything is drawn at the size of a small table. */
const WORLD = 4.2;
const INK = '#6a5b4d';

const moved = (points: Vec2[], { x, y }: Point): Vec2[] => points.map(([px, py]) => [px + x, py + y]);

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
  readonly size: { radius: number; height: number; upright: boolean };
  private readonly model = new Group();
  private readonly pieces = new Map<string, Piece>();
  private readonly lifted: Lifted[] = [];
  private readonly spins: { body: string; group: Group }[] = [];
  private readonly ticks: (() => void)[] = [];
  private readonly stand = new Group();
  private readonly plates: { plate: Plate; piece: Piece }[] = [];
  /** Real millimetres to the size it is built at. */
  private readonly k: number;
  private readonly scale: number;
  private readonly middle: number;
  private spread = -1;
  private readonly staffs: Staff[];

  constructor(
    private readonly design: Design,
    analysis: Analysis,
    flipped: boolean,
  ) {
    this.k = KITS[design.kind].detail;
    this.staffs = analysis.staffs;
    const box = boundsOf(design) ?? { left: -1, right: 1, bottom: -1, top: 1 };
    const range = rangeOf(design);
    const extent = Math.max(box.right - box.left, box.top - box.bottom, KITS[design.kind].extent * 0.45);
    this.scale = WORLD / (extent * this.k);
    this.middle = (range.low + range.high) / 2;

    for (const plate of design.plates) this.buildPlate(plate);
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
      this.size = { radius: Math.max(width, thick) * s * 0.8, height: (2 * half + gap) * s, upright };
    } else {
      this.root.rotation.x = -Math.PI / 2;
      const base = mainPlate(design);
      const under = base ? (flipped ? -top(base) : base.z) * this.k - deep : 0;
      const gap = under > 0.5 ? 6 / s / 100 : 0;
      this.root.position.y = FLOOR_Y + (gap - deep) * s;
      if (base && gap > 0) this.buildHolder(base, deep - gap, deep + under, flipped, box);
      const wide = (Math.hypot(box.right - box.left, box.top - box.bottom) / 2) * this.k;
      this.size = { radius: Math.min(wide, WORLD / s / 1.55) * s * 1.12, height: thick * s, upright };
    }
  }

  private piece(id: string): Piece {
    const piece = this.pieces.get(id) ?? new Piece(INK);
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
      ring.position.z = faces === 'down' ? -0.1 : thick + 0.1;
      piece.group.add(ring);
    } else {
      const [hex, roughness] = toneOf(plate.material);
      const holes: Vec2[][] = [];
      const small = this.design.kind === 'watch';
      for (const s of this.staffs) {
        if (!s.bearings.some((b) => b.id === plate.id)) continue;
        const r = (s.diameter / 2) * k;
        const at = { x: (s.x - plate.x) * k, y: (s.y - plate.y) * k };
        const seat = small ? Math.max(r * 2.6, 4.4) : r * 1.55;
        holes.push(moved(circle(seat, 48), at));
        const bush = piece.add(
          extrude(circle(seat, 48), [circle(r * 1.04, 32)], thick * 0.12, thick * 0.94, edge),
          small ? GARNET : '#b98f62',
          0.3,
          small ? 0.1 : 1,
        );
        bush.position.set(at.x, at.y, 0);
      }
      // Two arbors in line share one hole.
      const own = holes.filter((h, i) => holes.findIndex((o) => near(o, h)) === i);
      piece.add(
        extrude(outline, own, 0, thick, edge),
        hex,
        roughness + 0.06,
        0.75,
        piece.group,
        small && plate.role === 'bridge',
      );
    }
    piece.group.position.set(plate.x * k, plate.y * k, 0);
    this.lift(piece.group, plate.z);
    this.model.add(piece.group);
    this.plates.push({ plate, piece });
  }

  private buildPillars() {
    const { k } = this;
    const radius = KITS[this.design.kind].bridge.radius * 0.5;
    for (const p of pillarsOf(this.design)) {
      const piece = this.piece(p.plateId);
      const plate = this.design.plates.find((q) => q.id === p.plateId) as Plate;
      const post = piece.add(rod(radius * k, (p.from - p.to) * k, 0, 48), STEEL);
      const head = piece.add(
        rod(radius * 0.55 * k, plate.thickness * k, (plate.thickness + radius * 0.16) * k, 40),
        isMachine(this.design) ? STEEL : BLUED,
        0.34,
      );
      for (const m of [post, head]) m.position.set((p.x - plate.x) * k, (p.y - plate.y) * k, 0);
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
    const metal = frameMetal('#a0978d', 0.5, 0.6);
    const x = (flipped ? -1 : 1) * (base.x - (box.left + box.right) / 2) * k;
    const y = (base.y - (box.top + box.bottom) / 2) * k;
    const add = (mesh: Mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.stand.add(mesh);
    };
    if (base.shape.type === 'round') {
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
          metal,
        ),
      );
      return;
    }
    const reachX = base.shape.type === 'rect' ? base.shape.width * 0.44 * k : 10;
    const reachY = base.shape.type === 'rect' ? base.shape.height * 0.4 * k : 10;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const foot = new Mesh(rod(9, from, to, 40), metal);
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
    const wood = frameMetal('#8f7a68', 0.75, 0);
    const steel = frameMetal('#a0978d', 0.5, 0.6);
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
      this.buildBlocks(arbor, from, to);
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

  /** Bearing blocks that carry a lying arbor on the plate below. */
  private buildBlocks(arbor: Arbor, from: number, to: number) {
    const { k, design } = this;
    const base = mainPlate(design);
    if (!arbor.lying || !base) return;
    const piece = this.piece(arbor.id);
    const size = arbor.diameter * 2.2 * k;
    const height = (arbor.lying.z - top(base)) * k;
    if (height <= 0) return;
    const taken = partsOn(design, arbor.id);
    for (const [end, step] of [
      [from, 1],
      [to, -1],
    ] as const) {
      // Just beside the first part from this end.
      let at = end + step * arbor.diameter * 0.8;
      const blocked = () => taken.some((p) => Math.abs(p.at - at) < arbor.diameter * 0.7 + halfHeight(p));
      for (let i = 0; i < 400 && blocked(); i++) at += step * arbor.diameter * 0.25;
      const block = piece.add(
        new BoxGeometry(height + size / 2, size, arbor.diameter * k),
        '#a0978d',
        0.45,
        0.7,
      );
      // Across the arbor, its first direction points up.
      block.position.set(-height / 2 + size / 4, 0, at * k);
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
    builderOf(part)(part, {
      ...{ design, k, arbor, bore: (arbor.diameter / 2) * k, piece, model },
      turning: (body) => this.turning(body),
      mount: (object = piece.group, body = arbor.id) => {
        this.turning(body).add(object);
        place(object);
      },
      fix: (object) => {
        this.turning(arbor.id).parent?.add(object);
        place(object);
      },
      lift: (object, base, level) => this.lift(object, base, level),
      tick: (update) => this.ticks.push(update),
    });
  }

  // ------------------------------------------------------------ every frame

  /** Where a real height is drawn, with the levels moved apart. */
  private height(z: number): number {
    return (z + (z - this.middle) * this.spread * 3) * this.k;
  }

  update(state: {
    explode: number;
    cover: Cover;
    selection: string[];
    hidden: string[];
    faults: ReadonlySet<string>;
  }) {
    if (this.spread !== state.explode) {
      this.spread = state.explode;
      for (const { object, base, level } of this.lifted)
        object.position.z = this.height(level) + (base - level) * this.k;
    }
    for (const { body, group } of this.spins) group.rotation.z = simulation.angle(body);
    for (const tick of this.ticks) tick();
    const base = mainPlate(this.design)?.id;
    for (const { plate, piece } of this.plates) {
      const covers = plate.id !== base;
      piece.setClear(state.cover === 'clear' && covers);
      piece.group.visible = !(state.cover === 'hidden' && covers) && !state.hidden.includes(plate.id);
    }
    const chosen = new Set(state.selection);
    for (const [id, piece] of this.pieces) piece.update(chosen.has(id), state.faults.has(id));
    if (state.hidden.length === 0) return;
    this.model.traverse((o) => {
      const id = o.userData.partId as string | undefined;
      if (!id || this.plates.some((p) => p.plate.id === id)) return;
      const owner = this.design.parts.find((p) => p.id === id)?.arborId ?? id;
      o.visible = !state.hidden.includes(id) && !state.hidden.includes(owner);
    });
  }

  pick(raycaster: Raycaster): string | null {
    for (const hit of raycaster.intersectObject(this.model, true)) {
      let object: Object3D | null = hit.object;
      let seen = true;
      let id: string | null = null;
      while (object) {
        seen &&= object.visible;
        id ??= (object.userData.partId as string | undefined) ?? null;
        object = object.parent;
      }
      if (seen && id) return id;
    }
    return null;
  }

  dispose() {
    this.root.removeFromParent();
    for (const piece of this.pieces.values()) piece.dispose();
    this.stand.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
  }
}

const near = (a: Vec2[], b: Vec2[]) => {
  const [p, q] = [a[0], b[0]];
  return p !== undefined && q !== undefined && Math.hypot(p[0] - q[0], p[1] - q[1]) < 3;
};

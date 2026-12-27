import {
  Box3,
  BoxGeometry,
  type BufferGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  type Plane,
  Quaternion,
  type Ray,
  type Raycaster,
  Vector3,
} from 'three/webgpu';
import { type Board, boardOutline, standOf, wholeBounds, wholeRange } from '../engine/base';
import { caseOf, hasCrown } from '../engine/case';
import { lyingSpan, pillarsOf, seatUnder } from '../engine/compose';
import {
  type Arbor,
  arborOf,
  BASE,
  CASE,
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
import { blocksOf, floorOf, mainPlate, rangeOf, type Staff, top } from '../engine/frame';
import type { Vec2 } from '../engine/gear';
import { type Walls, wallsOf } from '../engine/housing';
import { innerOf } from '../engine/inner';
import { hoopsOf, isOpen, marksOf, openingOf, outlineOf } from '../engine/openframe';
import { circle, plateDistance, plateOutline, plateReach, windowsOf } from '../engine/outline';
import { linksOf, specOf } from '../engine/parts';
import { offCentre } from '../engine/parts/hand';
import { railsOf, rollersOf, trackOf } from '../engine/parts/rails';
import { beside } from '../engine/parts/shifter';
import { anchorEnds, bobDepth } from '../engine/pendulum';
import { axisOf, type Vec3 } from '../engine/space';
import type { Analysis } from '../state/analysis';
import { simulation } from '../state/simulation';
import type { Cover } from '../state/store';
import { buildCaseInto } from './case';
import { hourMarks, hourRing, seeThrough } from './dial';
import { toneOf } from './gears';
import { bearing, rod, screwHead, socketHead } from './hardware';
import { coming, ghost, glass, metal, through } from './materials';
import { Piece } from './Piece';
import { builderOf } from './parts';
import { buildInner } from './parts/inner';
import { BLUED, CAST, GOLD, IRON, OAK, OAK_DARK, PALE_OAK, STEEL, STONES } from './parts/tones';
import { nextRound } from './shared';
import { extrude } from './solids';
import { FLOOR_Y } from './studio';

const TAU = Math.PI * 2;
/** The largest side of any design, in world units. Everything is drawn at the size of a small table. */
const WORLD = 4.2;

/** Numbers that are the same but for rounding. */
const tidy = (v: number) => Number(v.toFixed(6));
const moved = (points: Vec2[], { x, y }: Point): Vec2[] => points.map(([px, py]) => [px + x, py + y]);

/** Frames and everything else that does not turn, when colours stand for speed or torque. */
const CLAY = '#cdc1b1';
/** The same in an X-ray, where only outlines are left. */
const PENCIL = '#6a5b4d';
/** The bed of stones under rails. */
const GRAVEL = '#a79b8c';
/** Dark wood behind a clock. */
const BOARD = '#8f7a68';

/** Something whose height follows the levels as they come apart. */
interface Lifted {
  object: Object3D;
  /** Height it belongs to, and where its own origin is, as drawn. */
  level: number;
  base: number;
}

/** What was built for one plate, arbor or part, so that it can be moved or made again without the others. */
interface Unit {
  objects: Object3D[];
  lifted: Lifted[];
  ticks: (() => void)[];
}

/** Numbers for outlines, which stay the same objects for as long as their shape does. */
const marks = new WeakMap<object, number>();
let marked = 0;
const markOf = (outline: object) => {
  const mark = marks.get(outline) ?? ++marked;
  marks.set(outline, mark);
  return mark;
};

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** What the track under a design follows from. */
const tracked = (design: Design) => {
  const rails = railsOf(design);
  return rails && [trackOf(rails), rails.level, rails.at, rollersOf(design)[0]];
};
/** Parts that leave room for what sits beside them on their arbor. */
const BESIDE = new Set<Part['kind']>(['turbine', 'sails', 'waterwheel']);
/** Parts that reach for others: an engine stands on the frame, and a governor for its valve. */
const REACHING = new Set<Part['kind']>(['steam', 'governor', 'railwheel', 'rod', 'boiler', 'wagons']);
/** What a part takes from its surroundings, such as the way to the dial or the room for its wheels. */
function lookOf(design: Design, part: Part): string {
  const { x, y, lying } = arborOf(design, part.arborId);
  const near = ({ x: a, y: b, ...rest }: Point) => ({ ...rest, x: a - x, y: b - y });
  const inner = innerOf(design, part.id);
  const dial = design.plates.find((p) => p.role === 'dial');
  const facts = {
    all: REACHING.has(part.kind) && [design.plates, design.arbors, design.parts],
    inner: inner && [part.at, inner.cogs.map(near), inner.pins.map(near), inner.rollers],
    flats: specOf(part)
      .flats?.(part, design)
      .map((flat) => [flat, flat.loops()]),
    beside: BESIDE.has(part.kind) && partsOn(design, part.arborId).map((p) => ({ ...p, at: p.at - part.at })),
    // A sleeve takes hold of the gears on its line, also of one that ends there on another arbor.
    held:
      part.kind === 'shifter' && Object.entries(beside(design, part)).map(([side, g]) => [side, g.id, g.at]),
    dial: (part.kind === 'hand' || part.kind === 'reserve') && dial && dial.z - part.at,
    floor: (part.kind === 'brake' || part.kind === 'weight') && lying && lying.z - floorOf(design),
    anchor: part.kind === 'escapement' && part.type === 'deadbeat' && anchorEnds(design, part),
    balance: part.kind === 'escapement' && part.balanceAt !== undefined && part.balanceAt - part.at,
  };
  return JSON.stringify(facts, (_, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
}
const sameIds = (a: { id: string }[], b: { id: string }[]) =>
  a.length === b.length && a.every((p, i) => p.id === b[i]?.id);

/** The 3D model of a design. It is built at a convenient size and scaled to the table. */
export class DesignView {
  readonly root = new Group();
  /** Radius of the plinth and the height of the model, in world units. */
  readonly size: { radius: number; height: number; upright: boolean; tall?: boolean };
  private readonly model = new Group();
  private readonly pieces = new Map<string, Piece>();
  private lifted: Lifted[] = [];
  private readonly spins: { body: string; group: Group }[] = [];
  private ticks: (() => void)[] = [];
  private readonly units = new Map<string, Unit>();
  private unit: Unit | null = null;
  /** Holds what is about to be placed, beside the model and with the same origin. */
  private readonly guests = new Group();
  private readonly stand = new Group();
  /** Lets legs, feet and a board step back like everything else. */
  private readonly under = new Piece();
  private readonly track = new Group();
  /** Plates, and the walls of a housing. What covers the wheels can be made clear or taken away. */
  private plates: { plate: { id: string }; piece: Piece; covers: boolean }[] = [];
  private walls: Walls | null;
  /** Real millimetres to the size it is built at. */
  private readonly k: number;
  private readonly scale: number;
  private readonly middle: number;
  private spread = -1;
  private painted = false;
  private xrayed = false;
  private staffs: Staff[];
  /** Pieces that belong to something that has another piece of its own. */
  private loose: { id: string; piece: Piece }[] = [];

  constructor(
    public design: Design,
    analysis: Analysis,
    flipped: boolean,
    /** Set for something that is about to be placed: the model it goes into, and the ids that are new. */
    private readonly into?: { view: DesignView; fresh: ReadonlySet<string> },
  ) {
    if (!into) nextRound();
    this.k = KITS[design.kind].detail;
    this.walls = wallsOf(design);
    this.staffs = analysis.staffs;
    const box = wholeBounds(design) ?? { left: -1, right: 1, bottom: -1, top: 1 };
    const range = wholeRange(design);
    const extent = Math.max(box.right - box.left, box.top - box.bottom, KITS[design.kind].extent * 0.45);
    this.scale = WORLD / (extent * this.k);
    this.middle = (range.low + range.high) / 2;
    if (into) {
      this.scale = into.view.scale;
      this.middle = into.view.middle;
    }

    for (const plate of design.plates) this.make(plate.id, () => this.buildPlate(plate));
    this.remakeWalls();
    this.remakeBase();
    this.remakeCase();
    this.model.add(this.track);
    if (!into) this.remakeTrack();
    for (const arbor of design.arbors) {
      this.buildHolder(arbor);
      this.make(arbor.id, () => this.buildArbor(arbor));
    }
    for (const part of design.parts) this.make(part.id, () => this.buildPart(part));

    if (into) {
      this.size = into.view.size;
      into.view.guests.add(this.model);
      this.dressGuest();
      return;
    }

    const upright = design.pose === 'upright';
    this.model.position
      .set(-(box.left + box.right) / 2, -(box.top + box.bottom) / 2, 0)
      .multiplyScalar(this.k);
    this.guests.position.copy(this.model.position);
    const turned = new Group();
    if (flipped) turned.rotation.y = Math.PI;
    turned.add(this.model, this.guests);
    this.root.add(turned, this.stand);
    const s = this.scale;
    this.root.scale.setScalar(s);
    const deep = (flipped ? -range.high : range.low) * this.k;
    const thick = (range.high - range.low) * this.k;
    if (upright) {
      const half = ((box.top - box.bottom) / 2) * this.k;
      const own = standOf(design) !== null || railsOf(design) !== null;
      const gap = own ? 0 : 14 / s / 100;
      turned.position.z = -((flipped ? -1 : 1) * (range.low + range.high) * this.k) / 2;
      this.root.position.y = FLOOR_Y + (half + gap) * s;
      if (!own) this.buildLegs(-half - gap, half, box);
      const width = ((box.right - box.left) / 2) * this.k;
      this.size = {
        radius: Math.max(width, thick) * s * (design.kind === 'large' ? 1.02 : 0.8),
        height: (2 * half + gap) * s,
        upright,
      };
    } else {
      this.root.rotation.x = -Math.PI / 2;
      const base = mainPlate(design);
      // A watch in its case lies on that.
      const cased = caseOf(design) !== null;
      const under = base && !cased ? (flipped ? -top(base) : base.z) * this.k - deep : 0;
      const gap = under > 0.5 ? 6 / s / 100 : 0;
      this.root.position.y = FLOOR_Y + (gap - deep) * s;
      if (base && gap > 0) this.buildFoot(base, deep - gap, deep + under, flipped, box);
      const wide = (Math.hypot(box.right - box.left, box.top - box.bottom) / 2) * this.k;
      this.size = { radius: Math.min(wide, WORLD / s / 1.55) * s * 1.12, height: thick * s, upright };
      // A mill is looked at from the ground, and a gearbox from above.
      if (design.kind === 'large' && thick * s > this.size.radius * 0.9) this.size.tall = true;
    }
    this.under.adopt(this.stand);
  }

  private piece(id: string): Piece {
    const piece = this.pieces.get(id) ?? new Piece(this.pieces.size % 2 === 0 ? 1 : -1);
    piece.group.userData.partId = id;
    this.pieces.set(id, piece);
    return piece;
  }

  /** Builds something and remembers what it consists of. */
  private make(id: string, build: () => void) {
    const known = new Set(this.model.children);
    const [lifted, ticks] = [this.lifted.length, this.ticks.length];
    const unit: Unit = { objects: [], lifted: [], ticks: [] };
    this.unit = unit;
    build();
    this.unit = null;
    unit.objects.push(...this.model.children.filter((o) => !known.has(o) && !unit.objects.includes(o)));
    unit.lifted = this.lifted.slice(lifted);
    unit.ticks = this.ticks.slice(ticks);
    this.units.set(id, unit);
  }

  /** Takes away what was built for something and builds it as it is now, with the colours it has. */
  private remake(id: string, build: () => void) {
    const [unit, piece] = [this.units.get(id), this.pieces.get(id)];
    for (const o of unit?.objects ?? []) o.removeFromParent();
    this.lifted = this.lifted.filter((l) => !unit?.lifted.includes(l));
    this.ticks = this.ticks.filter((t) => !unit?.ticks.includes(t));
    piece?.group.removeFromParent();
    piece?.dispose();
    this.pieces.delete(id);
    this.make(id, build);
    const { look } = this.pieces.get(id) ?? {};
    if (piece && look) Object.assign(look, piece.look);
  }

  /** Lets an object rise with its level. `base` is where its own zero is, in real millimetres. */
  private lift(object: Object3D, base: number, level = base) {
    this.lifted.push({ object, base, level });
  }

  // ------------------------------------------------------------ frame

  private buildPlate(plate: Plate) {
    const piece = this.piece(plate.id);
    const { k } = this;
    const body = outlineOf(this.design, plate);
    const big = (loop: Vec2[]) => loop.map(([x, y]): Vec2 => [x * k, y * k]);
    const outline = big(body.outer);
    const thick = plate.thickness * k;
    const edge = Math.min(0.08 * thick, 0.8);
    if (plate.role === 'dial') {
      const radius = plateReach(plate) * k;
      const faces = this.design.parts.find((p): p is HandPart => p.kind === 'hand')?.faces ?? 'up';
      const windows = windowsOf(this.design, plate).map((w) => w.map(([x, y]): Vec2 => [x * k, y * k]));
      const opening = openingOf(this.design, plate) * k;
      const holes = opening > 0 ? body.holes.map(big) : [circle(radius * 0.05, 48), ...windows];
      piece.add(extrude(outline, holes, 0, thick, edge), '#ece3d4', 0.55, 0);
      const side = faces === 'down' ? -1 : 1;
      const read = windows.map((w) => w.map(([x, y]): Vec2 => [side * x, y]));
      const bars = marksOf(this.design, plate) === 'bars';
      const ring = hourRing(opening > 0 ? opening * 1.012 : radius * 0.05, radius * 0.985, bars, read);
      if (faces === 'down') ring.rotation.y = Math.PI;
      ring.receiveShadow = true;
      ring.position.z = faces === 'down' ? -0.1 : thick + 0.1;
      piece.group.add(ring);
      // An open dial hides nothing.
      if (opening === 0) piece.group.userData.print = ring;
      if (bars) {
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
        const marks = piece.add(hourMarks(radius * 0.985, taken, opening), STEEL, 0.3);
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
      const own = [...body.holes.map(big), ...holes.map((h) => moved(circle(h.r, 48), h))];
      // Behind the wheels of a watch that shows them, the plate is finished as finely as its bridges.
      const shown = plate.role === 'bridge' || this.design.face === 'over';
      const finish = !small ? 'plain' : shown ? 'striped' : 'grained';
      piece.add(
        extrude(outline, own, 0, thick, edge),
        hex,
        roughness + 0.08,
        metalness * 0.75,
        piece.group,
        finish,
      );
    }
    this.buildPillars(plate);
    this.buildRods(plate);
    piece.group.position.set(plate.x * k, plate.y * k, 0);
    this.lift(piece.group, plate.z);
    this.model.add(piece.group);
    this.plates.push({ plate, piece, covers: plate.id !== mainPlate(this.design)?.id });
  }

  /** What the body of a plate follows from, apart from where it is. */
  private shapeOf(plate: Plate, design: Design, staffs: Staff[]) {
    const { x, y, z, ...own } = plate;
    const held = staffs
      .filter((s) => s.bearings.some((b) => b.id === plate.id))
      .map((s) => [tidy(s.x - x), tidy(s.y - y), s.diameter]);
    const pillars = pillarsOf(design)
      .filter((p) => p.plateId === plate.id)
      .map((p) => [tidy(p.x - x), tidy(p.y - y), tidy(p.from - p.to), p.r]);
    // An open frame follows what it holds.
    const bars = isOpen(plate) && [
      markOf(outlineOf(design, plate)),
      hoopsOf(design)
        .filter((h) => h.plateId === plate.id)
        .map((h) => [
          h.rod,
          tidy(h.from - z),
          tidy(h.to - z),
          ...h.rods.map((p) => [tidy(p.x - x), tidy(p.y - y)]),
        ]),
    ];
    // A dial has its windows and small circles of hours where the arbors are that they belong to.
    const faces = design.parts.flatMap((p) => {
      const small = p.kind === 'reserve' || (p.kind === 'hand' && offCentre(design, p));
      const arbor = small && design.arbors.find((a) => a.id === p.arborId);
      return arbor ? [[tidy(arbor.x - x), tidy(arbor.y - y)]] : [];
    });
    const front = plate.role === 'dial' && [faces, windowsOf(design, plate)];
    return JSON.stringify([own, held, pillars, front, bars]);
  }

  private remakeBase() {
    this.remake(BASE, () => this.buildBase());
  }

  /** The slab that a design stands on, with legs up to its main plate. */
  private buildBase() {
    const { k } = this;
    const stand = standOf(this.design);
    if (!stand) return;
    const { base, legs, leg, foot, z } = stand;
    const piece = this.piece(BASE);
    const [hex, roughness, metalness] = toneOf(base.material);
    const wood = base.material === 'oak';
    const tone = [wood ? PALE_OAK : hex, wood ? 0.8 : roughness + 0.2, wood ? 0 : metalness * 0.6] as const;
    const [w, h] = [((stand.right - stand.left) / 2) * k, (stand.top - stand.bottom) * k];
    // The edges run round when one looks at it from the front.
    const r = Math.min(h * 0.3, w * 0.1);
    const face: Vec2[] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].flatMap(([sx, sy], corner) =>
      Array.from({ length: 9 }, (_, i): Vec2 => {
        const a = Math.PI + ((corner + i / 8) * Math.PI) / 2;
        return [
          (sx as number) * (w - r) + r * Math.cos(a),
          h / 2 + (sy as number) * (h / 2 - r) + r * Math.sin(a),
        ];
      }),
    );
    const slab = piece.add(
      base.round
        ? extrude(circle(w, 160), [], 0, h, h * 0.2)
            .rotateX(-Math.PI / 2)
            .scale(1, 1, 0.5 / w)
        : extrude(face, [], -0.5, 0.5, 0),
      ...tone,
    );
    slab.position.set(((stand.left + stand.right) / 2) * k, stand.bottom * k, 0);
    this.ticks.push(() => {
      const [a, b] = [this.height(stand.back), this.height(stand.front)];
      slab.scale.z = b - a;
      slab.position.z = (a + b) / 2;
    });
    const feet = new Group();
    for (const p of legs) {
      const post = piece.add(rod(leg * k, 0, (p.y - stand.top) * k, 48), STEEL, 0.42, 0.8, feet);
      const plate = piece.add(rod(foot.radius * k, 0, foot.height * k, 64), STEEL, 0.42, 0.8, feet);
      for (const mesh of [post, plate]) {
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(p.x * k, stand.top * k, 0);
      }
    }
    piece.group.add(feet);
    this.lift(feet, z);
    if (stand.board) this.buildBoard(piece, stand.board, stand.top);
    this.model.add(piece.group);
  }

  /** A board that carries a clock from behind, on a foot of its own, with posts to the main plate. */
  private buildBoard(piece: Piece, board: Board, floor: number) {
    const { k } = this;
    const [left, right, low] = [board.left * k, board.right * k, floor * k];
    const outline = boardOutline(board, floor).map(([x, y]): Vec2 => [x * k, y * k]);
    const wood = new Group();
    const thick = (board.front - board.back) * k;
    piece.add(extrude(outline, [], -thick, 0, thick * 0.25), BOARD, 0.75, 0, wood);
    const foot = new BoxGeometry((right - left) * 0.85, thick * 0.9, thick * 5);
    piece.add(foot, BOARD, 0.75, 0, wood).position.set((left + right) / 2, low + thick * 0.45, thick * 1.2);
    piece.group.add(wood);
    this.lift(wood, board.front);
    const plate = mainPlate(this.design);
    for (const p of board.posts) {
      const post = piece.add(rod(board.post * k, 0, 1, 40), STEEL, 0.5, 0.6);
      post.position.set(p.x * k, p.y * k, 0);
      this.ticks.push(() => {
        const [a, b] = [this.height(board.front), this.height(plate?.z ?? 0)];
        post.position.z = a;
        post.scale.z = b - a;
      });
    }
  }

  private remakeCase() {
    const old = this.pieces.get(CASE);
    this.plates = this.plates.filter((p) => p.piece !== old);
    this.remake(CASE, () => this.buildCase());
  }

  private remakeTrack() {
    this.track.clear();
    this.rolls = null;
    const rails = railsOf(this.design);
    if (!rails) return;
    const { k } = this;
    const { rail, head, foot, sleeper, bed, middle } = trackOf(rails);
    const box = wholeBounds(this.design) ?? { left: -1, right: 1, bottom: -1, top: 1 };
    const range = wholeRange(this.design);
    // As long as the plinth is wide.
    const half = Math.max(box.right - box.left, range.high - range.low) * 0.485;
    const [centre, level] = [((box.left + box.right) / 2) * k, rails.level * k];
    const add = (geometry: BufferGeometry, material: Material) => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.track.add(mesh);
      return mesh;
    };
    /** Something with the same outline all along the line: across it and up from the top of the rails. */
    const bar = (shape: Vec2[], material: Material, edge = 0) => {
      const body = extrude(
        shape.map(([z, y]): Vec2 => [z * k, y * k]),
        [],
        -half * k,
        half * k,
        edge,
      );
      const mesh = add(body, material);
      mesh.rotation.y = -TAU / 4;
      mesh.position.set(centre, level, 0);
      return mesh;
    };
    const steel = metal(STEEL, 0.4, 1);
    const [h, f, t] = [head / 2, foot / 2, rail * 0.055];
    const profile: Vec2[] = [
      [h, -rail * 0.02],
      [h, -rail * 0.24],
      [t, -rail * 0.33],
      [t, -rail * 0.84],
      [f, -rail * 0.92],
      [f, -rail],
      [-f, -rail],
      [-f, -rail * 0.92],
      [-t, -rail * 0.84],
      [-t, -rail * 0.33],
      [-h, -rail * 0.24],
      [-h, -rail * 0.02],
      [-h * 0.8, 0],
      [h * 0.8, 0],
    ];
    const lines = rails.at.map(({ z }) => ({ z, mesh: bar(profile, steel) }));
    const [top, floor] = [-rail - sleeper.high * 0.4, -trackOf(rails).high];
    const wide = sleeper.long / 2 + bed * 0.4;
    const stones = bar(
      [
        [-wide - bed, floor],
        [wide + bed, floor],
        [wide, top],
        [-wide, top],
      ],
      metal(GRAVEL, 0.98, 0),
    );
    const count = Math.ceil((2 * half) / sleeper.apart) + 1;
    const wood = new BoxGeometry(sleeper.wide * k, sleeper.high * k, sleeper.long * k);
    const ties = new InstancedMesh(wood, metal(OAK_DARK, 0.85, 0), count);
    ties.castShadow = true;
    ties.receiveShadow = true;
    ties.frustumCulled = false;
    this.track.add(ties);
    const place = new Matrix4();
    const [roller] = rollersOf(this.design);
    this.rolls = () => {
      for (const { z, mesh } of lines) mesh.position.z = this.height(z);
      const mid = this.height(middle);
      stones.position.z = mid;
      ties.position.set(centre, level - (rail + sleeper.high / 2) * k, mid);
      // The ground goes by under a design that rolls. At both ends of the track a sleeper is cut off.
      const gone = roller ? simulation.turned(roller.arborId) * roller.radius : 0;
      const first = ((gone % sleeper.apart) + sleeper.apart) % sleeper.apart;
      for (let i = 0; i < count; i++) {
        const x = -half + first + i * sleeper.apart;
        const [from, to] = [x - sleeper.wide / 2, x + sleeper.wide / 2].map((v) =>
          Math.max(-half, Math.min(half, v)),
        ) as [number, number];
        place
          .makeScale(Math.max(1e-4, (to - from) / sleeper.wide), 1, 1)
          .setPosition(((from + to) / 2) * k, 0, 0);
        ties.setMatrixAt(i, place);
      }
      ties.instanceMatrix.needsUpdate = true;
    };
    this.under.adopt(this.track);
  }
  /** Moves the ground along under a design that rolls. */
  private rolls: (() => void) | null = null;

  /** What a watch is worn in. It covers the wheels from the side, so it can be made clear like a bridge. */
  private buildCase() {
    const { k, design } = this;
    const shell = caseOf(design);
    if (!shell) return;
    const piece = this.piece(CASE);
    const { ring, fittings } = buildCaseInto(piece, shell, k, hasCrown(design));
    this.ticks.push(() => {
      const [a, b] = [this.height(shell.low), this.height(shell.high)];
      ring.scale.z = (b - a) / ((shell.high - shell.low) * k);
      ring.position.z = (a + b) / 2;
      fittings.position.z = (a + b) / 2;
    });
    piece.group.position.set(shell.x * k, shell.y * k, 0);
    this.model.add(piece.group);
    this.plates.push({ plate: { id: CASE }, piece, covers: true });
  }

  private remakeWalls() {
    const { walls } = this;
    this.remake('walls', () => walls && this.buildWalls(walls));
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

  /** The rods that hold the ring of a planetary stage in the hoop of an open frame. */
  private buildRods(plate: Plate) {
    const { k } = this;
    for (const h of hoopsOf(this.design)) {
      if (h.plateId !== plate.id) continue;
      for (const [i, p] of h.rods.entries()) {
        const piece = this.piece(plate.id);
        const at = [(p.x - plate.x) * k, (p.y - plate.y) * k] as const;
        piece
          .add(rod(h.rod * k, (h.from - plate.z) * k, (h.to - plate.z) * k, 32), STEEL)
          .position.set(...at, 0);
        const head = piece.add(socketHead(h.rod * 1.25 * k, h.rod * k, i * 0.9), STEEL, 0.36);
        head.position.set(...at, (h.to - plate.z) * k);
      }
    }
  }

  private buildPillars(plate: Plate) {
    const { k } = this;
    const machine = isMachine(this.design);
    for (const [i, p] of pillarsOf(this.design).entries()) {
      if (p.plateId !== plate.id || p.plateId === this.walls?.lid?.id) continue;
      const piece = this.piece(p.plateId);
      const radius = p.r;
      if (this.design.kind === 'large' && plate.material === 'oak') {
        const post = piece.add(
          new BoxGeometry(radius * 2 * k, radius * 2 * k, (p.from - p.to) * -k),
          OAK_DARK,
          0.8,
        );
        post.position.set((p.x - plate.x) * k, (p.y - plate.y) * k, ((p.from - p.to) * k) / 2);
        continue;
      }
      const post = piece.add(rod(radius * k, (p.from - plate.z) * k, (p.to - plate.z) * k, 48), STEEL);
      if (plate.role === 'dial') {
        post.position.set((p.x - plate.x) * k, (p.y - plate.y) * k, 0);
        continue;
      }
      const size = radius * (isOpen(plate) ? 1.05 : 0.62) * k;
      const head = machine
        ? piece.add(socketHead(size, size * 0.7, i * 0.9), STEEL, 0.36)
        : piece.add(screwHead(size, size * 0.42, i * 2.4), BLUED, 0.4);
      post.position.set((p.x - plate.x) * k, (p.y - plate.y) * k, 0);
      head.position.set((p.x - plate.x) * k, (p.y - plate.y) * k, plate.thickness * k * 0.98);
    }
  }

  /** What carries a movement on the bench: a ring under its plate, or four feet. */
  private buildFoot(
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
    const wood = metal(BOARD, 0.75, 0);
    const steel = metal('#a0978d', 0.5, 0.6);
    const range = rangeOf(this.design);
    const back = ((range.low - range.high) / 2) * k;
    const add = (mesh: Mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.stand.add(mesh);
    };
    const swing = this.design.parts.find((p) => p.kind === 'escapement' && p.type === 'deadbeat');
    const cx = ((base?.x ?? 0) - (box.left + box.right) / 2) * k;
    const cy = ((base?.y ?? 0) - (box.top + box.bottom) / 2) * k;
    const reachBase = base ? plateReach(base) * k : 60;
    if (swing?.kind === 'escapement') {
      // The pendulum swings between the back plate and the board.
      const deep = Math.max(32, (2 * bobDepth(swing) + 3 * KITS[this.design.kind].gap) * k);
      const width = reachBase * 0.92;
      const board = Array.from({ length: 160 }, (_, i): Vec2 => {
        const a = (i / 160) * TAU;
        const soft = (v: number) => Math.sign(v) * Math.abs(v) ** 0.14;
        return [
          cx + width * soft(Math.cos(a)),
          (half + floor + 8) / 2 + ((half - floor + 8) / 2) * soft(Math.sin(a)),
        ];
      });
      add(new Mesh(extrude(board, [], back - deep - 8, back - deep, 2), wood));
      for (const [sx, sy] of [
        [-1, 1],
        [1, 1],
        [-1, -1],
        [1, -1],
      ] as const) {
        const post = new Mesh(rod(4, back - deep - 2, back + 1, 40), steel);
        post.position.set(cx + sx * reachBase * 0.62, cy + sy * reachBase * 0.62, 0);
        add(post);
      }
      const foot = new Mesh(new BoxGeometry(width * 1.7, 7, deep + 42), wood);
      foot.position.set(cx, floor + 3.5, back + (5 - deep - 9) / 2 - 2);
      add(foot);
      return;
    }
    // A watch in its case has a single one, under the case.
    const shell = caseOf(this.design);
    for (const side of shell ? [0] : [-1, 1]) {
      const height = shell
        ? (shell.y - (shell.inner + shell.outer) / 2 - box.bottom) * k - half - floor
        : cy - floor;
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

  /** What turns with an arbor, and what stands still beside it, hangs on this. */
  private buildHolder(arbor: Arbor) {
    const [holder, group] = [new Group(), new Group()];
    holder.add(group);
    this.model.add(holder);
    this.spins.push({ body: arbor.id, group });
    this.seat(arbor);
  }

  /** Puts everything on an arbor where that arbor is. */
  private seat(arbor: Arbor) {
    const holder = this.turning(arbor.id).parent as Group;
    holder.position.set(arbor.x * this.k, arbor.y * this.k, 0);
    holder.quaternion.identity();
    this.lifted = this.lifted.filter((l) => l.object !== holder);
    if (!arbor.lying) return;
    const { u, v, d } = axisOf(arbor);
    const basis = new Matrix4().makeBasis(new Vector3(...u), new Vector3(...v), new Vector3(...d));
    holder.quaternion.copy(new Quaternion().setFromRotationMatrix(basis));
    this.lift(holder, arbor.lying.z);
  }

  private buildArbor(arbor: Arbor) {
    const { k } = this;
    const piece = this.piece(arbor.id);
    const steel = arbor.hold === 'sleeve' ? GOLD : STEEL;
    const r = (arbor.diameter / 2) * k;
    if (arbor.lying) {
      const { from, to } = lyingSpan(this.design, arbor);
      piece.add(rod(r, from * k, to * k, 40), steel);
      this.turning(arbor.id).parent?.add(piece.group);
      this.buildBlocks(arbor);
      return;
    }
    const bar = piece.add(rod(r, -0.5, 0.5, 40), steel);
    this.ticks.push(() => {
      const staff = this.staffs.find((s) => s.id === arbor.id);
      const [a, b] = [this.height(staff?.from ?? 0), this.height(staff?.to ?? 1)];
      bar.scale.z = b - a;
      bar.position.z = (a + b) / 2;
    });
    this.model.add(piece.group);
    piece.group.position.set(arbor.x * k, arbor.y * k, 0);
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
      this.unit?.objects.push(object);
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

  // ------------------------------------------------------------ while something is dragged

  /**
   * Shows another version of the design with what is built already: moved things move, and only what has
   * another shape is made again. The model keeps its size and place on the table meanwhile. False when the
   * two versions do not have the same things in them.
   */
  follow(design: Design, staffs: Staff[]): boolean {
    const was = this.design;
    if (design === was) return true;
    if ((design.base === undefined) !== (was.base === undefined)) return false;
    if ((design.case === undefined) !== (was.case === undefined)) return false;
    for (const key of ['plates', 'arbors', 'parts'] as const)
      if (!sameIds(design[key], was[key])) return false;
    const old = { staffs: this.staffs, walls: this.walls };
    this.design = design;
    this.staffs = staffs;
    this.walls = wallsOf(design);
    this.spread = -1;

    const lid = this.walls?.lid ?? old.walls?.lid;
    const walled = !same(this.walls, old.walls);
    let redone = walled;
    for (const [i, plate] of design.plates.entries()) {
      const before = was.plates[i] as Plate;
      const other = this.shapeOf(plate, design, staffs) !== this.shapeOf(before, was, old.staffs);
      // The screws of the walls sit in the lid, so both are made together.
      if (!other && !(walled && plate.id === lid?.id)) this.slidePlate(plate, before);
      else {
        const piece = this.pieces.get(plate.id);
        this.plates = this.plates.filter((p) => p.piece !== piece);
        this.remake(plate.id, () => this.buildPlate(plate));
        redone ||= plate.id === lid?.id;
      }
    }
    if (redone) {
      this.plates = this.plates.filter((p) => !this.loose.some((l) => l.piece === p.piece));
      for (const { piece } of this.loose) piece.dispose();
      this.loose = [];
      this.remakeWalls();
    }

    if (!same(standOf(design), standOf(was))) this.remakeBase();
    if (!same(caseOf(design), caseOf(was))) this.remakeCase();
    if (!this.into && !same(tracked(design), tracked(was))) this.remakeTrack();

    const shift = new Map<string, Vec3>();
    // The blocks under a lying arbor stand on the main plate.
    const level = floorOf(design) === floorOf(was);
    for (const [i, arbor] of design.arbors.entries()) {
      const before = was.arbors[i] as Arbor;
      const [z, wasAt] = [arbor.lying?.z ?? 0, before.lying?.z ?? 0];
      shift.set(arbor.id, [arbor.x - before.x, arbor.y - before.y, z - wasAt]);
      if (arbor !== before) this.seat(arbor);
      const { x: _x, y: _y, ...own } = arbor;
      const { x: _u, y: _v, ...then } = before;
      const bar = (d: Design, a: Arbor) => a.lying && lyingSpan(d, a);
      const alike = same(own, then) && same(bar(design, arbor), bar(was, before)) && (level || !arbor.lying);
      if (!alike || (arbor.lying && design.kind === 'large' && arbor !== before))
        this.remake(arbor.id, () => this.buildArbor(arbor));
      else if (!arbor.lying)
        this.pieces.get(arbor.id)?.group.position.set(arbor.x * this.k, arbor.y * this.k, 0);
    }
    for (const [i, part] of design.parts.entries()) this.followPart(part, was.parts[i] as Part, was, shift);
    if (this.into) this.dressGuest();
    return true;
  }

  private slidePlate(plate: Plate, before: Plate) {
    if (plate === before) return;
    this.pieces
      .get(plate.id)
      ?.group.position.setX(plate.x * this.k)
      .setY(plate.y * this.k);
    for (const l of this.units.get(plate.id)?.lifted ?? []) {
      l.base += plate.z - before.z;
      l.level += plate.z - before.z;
    }
  }

  private followPart(part: Part, before: Part, was: Design, shift: Map<string, Vec3>) {
    const [dx, dy, dz] = shift.get(part.arborId) as Vec3;
    const rise = part.at - before.at;
    const lying = this.design.arbors.find((a) => a.id === part.arborId)?.lying !== undefined;
    // A part between two arbors keeps its shape only when both go the same way.
    const apart = linksOf(part).some((id) => !same(shift.get(id), [dx, dy, dz]));
    const { at: _at, balanceAt: _b, ...own } = part as Part & { balanceAt?: number };
    const { at: _was, balanceAt: _c, ...then } = before as Part & { balanceAt?: number };
    // A hand off the middle of the dial is a small one.
    const other = part.kind === 'hand' && offCentre(this.design, part) !== offCentre(was, part);
    if (apart || other || !same(own, then) || lookOf(this.design, part) !== lookOf(was, before))
      return this.remake(part.id, () => this.buildPart(part));
    const unit = this.units.get(part.id);
    if (!unit) return;
    for (const l of unit.lifted) {
      l.base += rise;
      l.level += rise;
    }
    for (const o of unit.objects) {
      // What turns with its arbor has gone along with it already.
      if (o.parent === this.model) o.position.add(new Vector3(dx * this.k, dy * this.k, 0));
      else if (lying) o.position.z += rise * this.k;
    }
  }

  /** Something that is about to be placed is shown in one colour, and only what is new. */
  private dressGuest() {
    const meshes: Mesh[] = [];
    this.model.traverse((o) => {
      if (o instanceof Mesh && o.material !== coming && o.material !== through) meshes.push(o);
    });
    for (const mesh of meshes) {
      mesh.material = coming;
      if (mesh instanceof InstancedMesh) continue;
      const behind = new Mesh(mesh.geometry, through);
      behind.userData.look = mesh.userData.look;
      mesh.add(behind);
    }
    for (const { id, piece } of this.all()) piece.wear(coming, this.into?.fresh.has(id) === true);
  }

  // ------------------------------------------------------------ between the screen and the design

  /** Where the model lies in the world. What is in it does not matter for that, and may be a lot. */
  private get lies(): Matrix4 {
    this.model.updateWorldMatrix(true, false);
    return this.model.matrixWorld;
  }

  /** A ray in the world, as it goes through the model in its own size. */
  private within(ray: Ray): Ray {
    return ray.clone().applyMatrix4(this.lies.clone().invert());
  }

  /** Where a point of the design is in the world, as it is shown now. */
  toWorld([x, y, z]: Vec3): Vector3 {
    return new Vector3(x * this.k, y * this.k, this.height(z)).applyMatrix4(this.lies);
  }

  /** The same for a point of something that keeps its shape, and goes along with a level of the design. */
  toWorldWith([x, y, z]: Vec3, level: number): Vector3 {
    const at = new Vector3(x * this.k, y * this.k, this.height(level) + (z - level) * this.k);
    return at.applyMatrix4(this.lies);
  }

  /**
   * Whether a plate, a bridge, the dial or a wall stands between an eye and a point, both in the world. An open
   * frame hides nothing, and neither does what is cut away.
   */
  hides(eye: Vector3, at: Vector3, cut: Plane | null): boolean {
    if (this.xrayed) return false;
    const into = this.lies.clone().invert();
    const [a, b] = [eye.clone().applyMatrix4(into), at.clone().applyMatrix4(into)];
    const { walls } = this;
    const z = this.heightAt(b.z);
    if (walls && !cut && this.solid(walls.plate.id) && z > walls.low && z < walls.high) return true;
    return this.design.plates.some((plate) => {
      if (isOpen(plate) || !this.solid(plate.id)) return false;
      const t = (this.height(plate.z) + (plate.thickness / 2) * this.k - a.z) / (b.z - a.z);
      if (!(t > 0 && t < 0.998)) return false;
      const p = a.clone().lerp(b, t);
      const on = { x: p.x / this.k, y: p.y / this.k };
      if (plateDistance(plate, on) > 0) return false;
      // One looks through the middle of an open dial.
      if (Math.hypot(on.x - plate.x, on.y - plate.y) < openingOf(this.design, plate)) return false;
      return !cut || cut.distanceToPoint(p.applyMatrix4(this.lies)) > 0;
    });
  }

  /** Whether a plate is seen as it is, and not as an outline or not at all. */
  private solid(id: string): boolean {
    return this.plates.some((p) => p.plate.id === id && p.piece.solid && p.piece.group.visible);
  }

  /** The point of the design at a place in the world. */
  toDesign(at: Vector3): Vec3 {
    const p = at.clone().applyMatrix4(this.lies.clone().invert());
    return [p.x / this.k, p.y / this.k, this.heightAt(p.z)];
  }

  /** Where a ray goes through a level of the design. Null when it runs along it, or away from it. */
  onLevel(ray: Ray, z: number): Point | null {
    const { origin, direction } = this.within(ray);
    const t = (this.height(z) - origin.z) / direction.z;
    if (!Number.isFinite(t) || t <= 0) return null;
    return { x: (origin.x + direction.x * t) / this.k, y: (origin.y + direction.y * t) / this.k };
  }

  /** The height at which a ray comes nearest to an upright line through a point. */
  onUpright(ray: Ray, at: Point): number | null {
    const { origin, direction: d } = this.within(ray);
    const flat = d.x * d.x + d.y * d.y;
    if (flat < 1e-6) return null;
    const t = ((at.x * this.k - origin.x) * d.x + (at.y * this.k - origin.y) * d.y) / flat;
    return this.heightAt(origin.z + d.z * t);
  }

  /** How far along a line through a point, mm, a ray comes nearest to it. Null when it looks along the line. */
  onLine(ray: Ray, at: Vec3, way: Vec3): number | null {
    if (Math.abs(way[2]) > 0.5) {
      const z = this.onUpright(ray, { x: at[0], y: at[1] });
      return z === null ? null : (z - at[2]) * Math.sign(way[2]);
    }
    const { origin, direction: d } = this.within(ray);
    const line = new Vector3(way[0] * this.k, way[1] * this.k, 0);
    const from = origin.sub(new Vector3(at[0] * this.k, at[1] * this.k, this.height(at[2])));
    const [a, b, c] = [d.dot(d), d.dot(line), line.dot(line)];
    const den = a * c - b * b;
    if (den < 1e-4 * a * c) return null;
    return (a * line.dot(from) - b * d.dot(from)) / den;
  }

  /** How the design lies in the world. */
  frame(): Matrix4 {
    return this.lies.clone();
  }

  /** Size of a millimetre in the world. */
  get millimetre() {
    return this.k * this.scale;
  }

  // ------------------------------------------------------------ every frame

  /** Where a real height is drawn, with the levels moved apart. */
  private height(z: number): number {
    return (z + (z - this.middle) * Math.max(0, this.spread) * 3) * this.k;
  }

  /** The real height of something that is drawn at some level. */
  private heightAt(drawn: number): number {
    const spread = Math.max(0, this.spread) * 3;
    return (drawn / this.k + this.middle * spread) / (1 + spread);
  }

  /** Colours that stand for speed or torque, or null for the metals themselves. */
  paint(colour: ((id: string) => string | null) | null) {
    this.painted = colour !== null;
    if (!colour) return;
    for (const { id, piece } of this.all()) piece.look.paint.set(colour(id) ?? CLAY);
  }

  /** Colours that only outlines have, such as in an X-ray. */
  tint(colour: (id: string) => string | null) {
    for (const { id, piece } of this.all()) piece.look.paint.set(colour(id) ?? PENCIL);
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
    /** Outlines of everything. */
    xray?: boolean;
    /** What everything else steps back for, and whether it is looked at from the side of the main plate. */
    focus?: { ids: ReadonlySet<string>; behind: boolean } | null;
  }): boolean {
    const { xray = false, focus = null } = state;
    if (this.spread !== state.explode) {
      this.spread = state.explode;
      for (const { object, base, level } of this.lifted)
        object.position.z = this.height(level) + (base - level) * this.k;
    }
    for (const { body, group } of this.spins) group.rotation.z = simulation.angle(body);
    for (const tick of this.ticks) tick();
    this.rolls?.();
    for (const { plate, piece, covers } of this.plates) {
      // What is looked at must not be hidden behind a plate.
      const aside = focus !== null && !focus.ids.has(plate.id) && (covers || focus.behind);
      if (xray) piece.setClear(glass, true);
      else piece.setClear((state.cover === 'clear' && covers) || aside ? ghost : null);
      const { print } = piece.group.userData;
      if (print instanceof Mesh) seeThrough(print, !piece.solid);
      // On show, a watch must not float over its stand without its case.
      const away = state.cover === 'hidden' && covers && !(state.xray !== undefined && plate.id === CASE);
      piece.group.visible = !away && !state.hidden.includes(plate.id);
    }
    if (xray || this.xrayed) {
      this.xrayed = xray;
      const plates = new Set(this.plates.map((p) => p.piece));
      // What it all stands on stays as it is.
      for (const { id, piece } of this.all())
        if (id !== BASE && !plates.has(piece)) piece.setClear(xray ? glass : null, true);
    }
    const chosen = new Set(state.selection);
    let busy = false;
    for (const { id, piece } of this.all()) {
      const to = { chosen: chosen.has(id), hovered: state.hovered === id, painted: this.painted };
      const faded = focus !== null && !focus.ids.has(id);
      if (piece.update({ ...to, fault: state.faults.has(id), faded })) busy = true;
    }
    const still = { chosen: false, hovered: false, painted: false, fault: false };
    if (this.under.update({ ...still, faded: focus !== null })) busy = true;
    if (state.hidden.length === 0) return busy;
    this.model.traverse((o) => {
      const id = o.userData.partId as string | undefined;
      if (!id || this.plates.some((p) => p.plate.id === id)) return;
      const owner = this.design.parts.find((p) => p.id === id)?.arborId ?? id;
      o.visible = !state.hidden.includes(id) && !state.hidden.includes(owner);
    });
    return busy;
  }

  /** What a ray meets first, and where. Outlines are looked through, unless there is nothing behind them. */
  pick(raycaster: Raycaster, cut: Plane | null): { id: string; at: Vector3 } | null {
    let outline: { id: string; at: Vector3 } | null = null;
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
      const clear = hit.object instanceof Mesh && hit.object.material === ghost;
      if (!clear) return { id, at: hit.point };
      outline ??= { id, at: hit.point };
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
    if (points.length > 0) return points;
    // An empty design shows the place where its first plate would go.
    const r = KITS[this.design.kind].plate.radius * 1.1;
    for (const [x, y] of [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
    ] as const)
      points.push(this.toWorld([x, y, 0]));
    return points;
  }

  /** Everything that belongs to some things: the parts on an arbor, and the members of a group. */
  belonging(ids: string[]): Set<string> {
    const { parts, groups } = this.design;
    const all = new Set(ids);
    for (const g of groups) if (all.has(g.id)) for (const m of g.members) all.add(m);
    for (const p of parts) if (all.has(p.arborId)) all.add(p.id);
    return all;
  }

  /** The room that some things take as they are shown now, in the world. An arbor or group counts with all of it. */
  boxOf(ids: string[]): Box3 | null {
    const all = this.belonging(ids);
    this.root.updateMatrixWorld(true);
    const box = new Box3();
    for (const { id, piece } of this.all()) if (all.has(id)) box.expandByObject(piece.group);
    // A motor or a load stands beside its piece, not in it.
    for (const id of all) for (const o of this.units.get(id)?.objects ?? []) box.expandByObject(o);
    return box.isEmpty() ? null : box;
  }

  /** The middle of that room. */
  middleOf(ids: string[]): Vector3 | null {
    return this.boxOf(ids)?.getCenter(new Vector3()) ?? null;
  }

  dispose() {
    this.root.removeFromParent();
    this.model.removeFromParent();
    for (const { piece } of this.all()) piece.dispose();
    this.stand.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
  }
}

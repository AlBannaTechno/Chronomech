import {
  BoxGeometry,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  type Object3D,
  Quaternion,
  type Raycaster,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { lyingSpan, pillarsOf } from '../engine/compose';
import {
  type Arbor,
  type Design,
  type EscapementPart,
  type GearPart,
  type HandPart,
  KITS,
  type PlanetaryPart,
  type Plate,
  type Point,
  ringOfPlanetary,
  type SpringPart,
  type WeightPart,
} from '../engine/design';
import { escapeWheelOutline, palletShapes } from '../engine/escapement';
import { boundsOf, mainPlate, rangeOf, type Staff, top } from '../engine/frame';
import { STANDARD_PRESSURE_ANGLE, type Vec2 } from '../engine/gear';
import { capsule, circle, plateOutline, plateReach, spokeWindows } from '../engine/outline';
import { balanceRim, escapementPoints, escapementSpec } from '../engine/regulator';
import { axisOf } from '../engine/space';
import type { Analysis } from '../state/analysis';
import { simulation } from '../state/simulation';
import type { Cover } from '../state/store';
import { hourRing } from './dial';
import { buildGear, toneOf } from './gears';
import { brakeUnit, motorBody, rod } from './hardware';
import { frameMetal } from './materials';
import { Piece } from './Piece';
import { Ribbon } from './Ribbon';
import { extrude } from './solids';
import { FLOOR_Y } from './studio';

const TAU = Math.PI * 2;
/** The largest side of any design, in world units. Everything is drawn at the size of a small table. */
const WORLD = 4.2;
const STEEL = '#c2beb8';
const BLUED = '#3d5a70';
const GOLD = '#d2a777';
const GARNET = '#8a3a33';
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
  private readonly spins: { arborId: string; group: Group }[] = [];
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
    for (const part of design.parts) this.buildPart(part.id);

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
      piece.add(extrude(outline, [circle(radius * 0.05, 48)], 0, thick, edge), '#ece3d4', 0.55, 0);
      const ring = hourRing(radius * 0.05, radius * 0.985, this.design.kind === 'watch');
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
        this.design.kind === 'machine' ? STEEL : BLUED,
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
    this.spins.push({ arborId: arbor.id, group: spin });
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
    const taken = design.parts.filter((p) => p.arborId === arbor.id);
    for (const [end, step] of [
      [from, 1],
      [to, -1],
    ] as const) {
      // Just beside the first part from this end.
      let at = end + step * arbor.diameter * 0.8;
      const blocked = () =>
        taken.some(
          (p) =>
            Math.abs(p.at - at) <
            arbor.diameter * 0.7 + (p.kind === 'motor' ? 31 : 'width' in p ? p.width / 2 : 6),
        );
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

  private spinOf(arborId: string): Group {
    return this.spins.find((s) => s.arborId === arborId)?.group as Group;
  }

  private buildPart(id: string) {
    const { design, k } = this;
    const part = design.parts.find((p) => p.id === id);
    if (!part) return;
    const arbor = design.arbors.find((a) => a.id === part.arborId) as Arbor;
    const piece = this.piece(part.id);
    const bore = (arbor.diameter / 2) * k;
    const mount = (object: Object3D = piece.group) => {
      this.spinOf(arbor.id).add(object);
      if (arbor.lying) object.position.z = part.at * k;
      else this.lift(object, part.at);
    };
    switch (part.kind) {
      case 'gear': {
        const drawn: GearPart = { ...part, module: part.module * k, width: part.width * k };
        buildGear(piece, drawn, bore);
        mount();
        break;
      }
      case 'planetary':
        this.buildPlanetary(piece, part, bore);
        this.lift(piece.group, part.at);
        piece.group.position.set(arbor.x * k, arbor.y * k, 0);
        this.model.add(piece.group);
        break;
      case 'motor': {
        const { group, rotor } = motorBody();
        const still = new Group();
        still.add(group);
        group.position.z = -31;
        this.fixTo(arbor, still, part.at);
        still.userData.partId = part.id;
        this.ticks.push(() => {
          rotor.rotation.z = simulation.angle(arbor.id);
        });
        break;
      }
      case 'brake': {
        const { disc, calipers } = brakeUnit();
        const still = new Group();
        still.add(disc, calipers);
        still.userData.partId = part.id;
        this.fixTo(arbor, still, part.at);
        this.ticks.push(() => {
          disc.rotation.z = simulation.angle(arbor.id);
        });
        break;
      }
      case 'spring':
        this.buildSpring(piece, part);
        mount();
        break;
      case 'weight':
        this.buildWeight(piece, part, arbor);
        break;
      case 'escapement':
        this.buildEscapement(piece, part, arbor);
        break;
      case 'hand':
        this.buildHand(piece, part, arbor);
        break;
    }
  }

  /** Puts something that does not turn on an arbor. */
  private fixTo(arbor: Arbor, object: Object3D, at: number) {
    if (arbor.lying) {
      const holder = this.spinOf(arbor.id).parent as Object3D;
      object.position.z = at * this.k;
      holder.add(object);
      return;
    }
    object.position.set(arbor.x * this.k, arbor.y * this.k, 0);
    this.lift(object, at);
    this.model.add(object);
  }

  private buildPlanetary(piece: Piece, p: PlanetaryPart, bore: number) {
    const { k } = this;
    const m = p.module * k;
    const width = p.width * k;
    const gear = (teeth: number, extra: Partial<GearPart> = {}): GearPart => ({
      ...{ kind: 'gear', type: 'spur', id: '', name: '', arborId: '', at: 0, teeth, module: m, width },
      ...{ pressureAngle: STANDARD_PRESSURE_ANGLE, material: 'steel', spokes: 0 },
      ...extra,
    });
    const orbit = (m * (p.sun + p.planet)) / 2;
    const pin = m * p.planet * 0.14;
    const sub = (parent: Group) => {
      const group = new Group();
      parent.add(group);
      return group;
    };
    const at = (group: Group, build: () => void) => {
      const own = piece.group;
      Object.assign(piece, { group });
      build();
      Object.assign(piece, { group: own });
    };
    const sun = sub(piece.group);
    at(sun, () => buildGear(piece, gear(p.sun), bore));
    const ring = sub(piece.group);
    at(ring, () => buildGear(piece, gear(ringOfPlanetary(p), { type: 'internal', material: 'nickel' }), 0));
    const carrier = sub(piece.group);
    const planets = Array.from({ length: p.planets }, (_, i) => {
      const a = (i * TAU) / p.planets;
      const planet = sub(carrier);
      planet.position.set(orbit * Math.cos(a), orbit * Math.sin(a), 0);
      at(planet, () => buildGear(piece, gear(p.planet, { material: 'brass', width: width * 0.94 }), pin));
      const axle = piece.add(rod(pin, -width / 2, width * 0.9, 32), STEEL, 0.32, 1, carrier);
      axle.position.copy(planet.position);
      return planet;
    });
    const plate = extrude(
      circle(orbit + pin * 2.4),
      spokeWindows(orbit * 0.45, orbit + pin, p.planets, pin * 4.4, 0),
      width * 0.6,
      width * 0.85,
      0.5,
    );
    piece.add(plate, '#a4968a', 0.36, 1, carrier).rotation.z = Math.PI / p.planets;
    const ringTeeth = ringOfPlanetary(p);
    // A planet on the right of the sun: one of its teeth meets a gap of the ring, and a gap a tooth of the sun.
    const planetPhase = Math.PI - Math.PI / p.planet;
    ring.rotation.z = p.planet % 2 === 0 ? Math.PI / ringTeeth : 0;
    const outId = p.outId;
    this.ticks.push(() => {
      const turn = simulation.angle(p.arborId);
      const out = simulation.angle(outId);
      sun.rotation.z = turn;
      carrier.rotation.z = out;
      for (const [i, planet] of planets.entries()) {
        const a = (i * TAU) / p.planets;
        planet.rotation.z = planetPhase + a - ((turn - out - a) * p.sun) / p.planet;
      }
    });
  }

  private buildSpring(piece: Piece, p: SpringPart) {
    const { k } = this;
    const [wall, high] = [p.radius * k, p.height * k];
    const bore = high * 0.5;
    piece.add(extrude(circle(wall), [circle(wall * 0.94)], -high / 2, high / 2, 0.4), GOLD);
    piece.add(extrude(circle(wall * 0.95), [circle(bore)], -high / 2, -high / 2 + 1.2, 0.3), GOLD);
    piece.add(rod(wall * 0.17, -high / 2, high * 0.46, 48), STEEL);
    const ribbon = new Ribbon(900, wall * 0.016, high * 0.78);
    piece.add(ribbon.geometry, '#8d98a0', 0.3);
    let drawn = -1;
    this.ticks.push(() => {
      const left = (simulation.regulator?.wound ?? p.turns) / p.turns;
      if (Math.abs(left - drawn) < 0.002) return;
      drawn = left;
      // Wound up it lies around the middle, run down against the wall.
      const coils = 9 + 4 * left;
      const inner = wall * (0.19 + 0.26 * (1 - left) ** 1.4);
      const outer = wall * (0.92 - 0.24 * left);
      ribbon.spiral(
        (t) =>
          t > 0.985 ? outer + ((t - 0.985) / 0.015) * (wall * 0.93 - outer) : inner + (outer - inner) * t,
        (t) => t * coils * TAU,
      );
    });
  }

  private buildWeight(piece: Piece, p: WeightPart, arbor: Arbor) {
    const { k } = this;
    const drum = new Group();
    const [r, high] = [p.drum * k, p.height * k];
    for (const z of [-high / 2, high / 2 - 2])
      piece.add(extrude(circle(r + 3), [circle(1)], z, z + 2, 0.4), GOLD, 0.32, 1, drum);
    piece.add(rod(r - 1, -high / 2, high / 2), GOLD, 0.32, 1, drum);
    for (let z = -high / 2 + 3; z < high / 2 - 2; z += 2)
      piece.add(new TorusGeometry(r - 0.4, 1, 10, 72), '#6f5a45', 0.8, 0, drum).position.z = z;
    drum.userData.partId = p.id;
    this.spinOf(arbor.id).add(drum);
    this.lift(drum, p.at);
    if (this.design.pose !== 'upright') return;
    const hang = new Group();
    const shell: Vec2[] = [
      [0, 0],
      [10.4, 0],
      [11, 0.8],
      [11, 49],
      [10.2, 50],
      [3, 52],
      [0, 52],
    ];
    const body = new LatheGeometry(
      shell.map(([x, y]) => new Vector2(x, y)),
      64,
    );
    piece.add(body, GOLD, 0.3, 1, hang).position.y = -52;
    const cord = piece.add(rod(0.8, 0, 1, 12).rotateX(Math.PI / 2), '#6f5a45', 0.8, 0);
    piece.group.add(hang);
    piece.group.position.set(arbor.x * k - r, arbor.y * k, 0);
    this.lift(piece.group, p.at);
    this.model.add(piece.group);
    const turns = p.drop / (TAU * p.drum);
    this.ticks.push(() => {
      const left = (simulation.regulator?.wound ?? turns) / turns;
      // Only part of the drop is shown, so that the clock still fits its stand.
      const down = 50 + (1 - left) * Math.min(p.drop, 170);
      cord.scale.y = down;
      hang.position.y = -down;
    });
  }

  private buildEscapement(piece: Piece, p: EscapementPart, arbor: Arbor) {
    const { k } = this;
    const spec = escapementSpec({ ...p, radius: p.radius * k });
    const { lever: leverAt, balance: balanceAt } = escapementPoints({ ...p, radius: p.radius * k });
    const lever = p.type === 'lever';
    const half = (p.width / 2) * k;
    const bore = (arbor.diameter / 2) * k;
    const home = new Group();
    home.position.set(arbor.x * k, arbor.y * k, 0);
    this.model.add(home);
    this.lift(home, p.at);
    home.userData.partId = p.id;
    let turning: 1 | -1 | 0 = 0;
    const wheel = new Group();
    const pallets = new Group();
    pallets.position.set(leverAt.x, leverAt.y, 0);
    home.add(wheel, pallets);
    const thin = spec.radius / 15;
    const root = spec.radius * (lever ? 0.62 : 0.68);
    // The teeth and pallets are cut for one direction, which is known once the train runs.
    const cut = (way: 1 | -1) => {
      wheel.clear();
      pallets.clear();
      const shape = palletShapes(spec, way);
      const spokes = spokeWindows(Math.max(bore * 2, root * 0.25), root, lever ? 4 : 5, thin * 1.4, 0);
      piece.add(
        extrude(escapeWheelOutline(spec, way), spokes, -half, half, 0.2),
        lever ? STEEL : GOLD,
        0.32,
        1,
        wheel,
      );
      for (const [outline, [rx, ry]] of [
        [shape.entry, shape.entryRoot],
        [shape.exit, shape.exitRoot],
      ] as const) {
        piece.add(
          extrude(outline, [], -half - 0.5, half + 0.5, 0.1),
          lever ? GARNET : STEEL,
          0.3,
          lever ? 0.1 : 1,
          pallets,
        );
        piece.add(extrude(capsule(0, 0, rx, ry, thin), [], -half, half, 0.25), STEEL, 0.32, 1, pallets);
      }
      if (!lever) return;
      const [dx, dy] = [balanceAt.x - leverAt.x, balanceAt.y - leverAt.y];
      const tip = (Math.hypot(dx, dy) * 5) / 6;
      const fork = new Group();
      fork.rotation.z = Math.atan2(dy, dx);
      piece.add(extrude(capsule(0, 0, tip - 6, 0, thin * 0.8), [], -half, half, 0.25), STEEL, 0.32, 1, fork);
      for (const side of [1, -1])
        piece.add(
          extrude(
            [
              [tip - 8, side * 0.4],
              [tip - 4, side * 3.4],
              [tip + 1.4, side * 3.1],
              [tip + 1, side * 1.3],
              [tip - 3, side * 1.3],
            ],
            [],
            -half,
            half,
            0.2,
          ),
          STEEL,
          0.32,
          1,
          fork,
        );
      pallets.add(fork);
    };
    const swing = new Group();
    swing.userData.partId = p.id;
    if (lever) this.buildBalance(piece, p, swing, home, balanceAt);
    else {
      const l = p.pendulum * k;
      swing.position.set(leverAt.x, leverAt.y, 0);
      home.add(swing);
      const behind = -half - 6;
      piece.add(
        extrude(capsule(0, 4, 0, -l + 8, 1.5), [], behind - 1, behind + 1, 0.3),
        STEEL,
        0.32,
        1,
        swing,
      );
      const bob: Vec2[] = Array.from({ length: 33 }, (_, i) => {
        const a = (i / 32) * Math.PI;
        return [p.bob * k * Math.sin(a) ** 0.8, p.bob * k * 0.27 * Math.cos(a)];
      });
      const lens = piece.add(
        new LatheGeometry(
          bob.map(([x, y]) => new Vector2(Math.max(0, x), y)),
          96,
        ),
        GOLD,
        0.34,
        1,
        swing,
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, -l, behind);
      piece.add(rod(2, behind, half + 3, 24), STEEL, 0.32, 1, swing);
    }
    this.ticks.push(() => {
      const { action } = simulation;
      if (action.turning !== turning) {
        turning = action.turning;
        cut(turning);
      }
      wheel.rotation.z = action.wheel;
      pallets.rotation.z = action.lever;
      swing.rotation.z = action.balance;
    });
  }

  private buildBalance(piece: Piece, p: EscapementPart, swing: Group, home: Group, at: Point) {
    const { k } = this;
    const r = p.balanceRadius * k;
    const rim = balanceRim(p.balanceRadius);
    const half = (rim.height / 2) * k;
    const inner = r - rim.width * k;
    piece.add(extrude(circle(r, 160), [circle(inner, 160)], -half, half, 0.4), GOLD, 0.32, 1, swing);
    piece.add(
      extrude(
        circle(inner + 0.5, 160),
        spokeWindows(5, inner - 0.2, 3, r * 0.07, 0),
        -half * 0.45,
        half * 0.45,
        0.25,
      ),
      GOLD,
      0.32,
      1,
      swing,
    );
    for (let i = 0; i < 14; i++) {
      const a = ((i + 0.5) / 14) * TAU;
      const screw = piece.add(
        rod(1.5, 0, 2.2, 20).rotateY(Math.PI / 2),
        i % 7 === 3 ? BLUED : GOLD,
        0.3,
        1,
        swing,
      );
      screw.position.set(r * Math.cos(a), r * Math.sin(a), 0);
      screw.rotation.z = a;
    }
    const down = (p.at - p.balanceAt) * k;
    piece.add(rod(1.3, down - 4, half + 6, 24), STEEL, 0.32, 1, swing);
    piece.add(rod(4, half * 0.5, half + 2.4, 40), STEEL, 0.32, 1, swing);
    const reachTo = Math.hypot(at.x, at.y);
    piece.add(rod(reachTo / 14 + 1.6, down + 1.6, down + 3, 40), STEEL, 0.32, 1, swing);
    swing.position.set(at.x, at.y, 0);
    const level = new Group();
    level.add(swing);
    // The balance is on a level of its own, above the wheel it belongs to.
    level.position.set(home.position.x, home.position.y, 0);
    level.userData.partId = p.id;
    this.model.add(level);
    this.lift(level, p.balanceAt);
    const spring = new Ribbon(600, 0.36, 1.7);
    const strip = piece.add(spring.geometry, BLUED, 0.35, 1, level);
    strip.position.set(at.x, at.y, half + 3.4);
    const turns = 11;
    this.ticks.push(() => {
      const a = simulation.action.balance;
      const breathe = 1 - 0.035 * Math.sin(a);
      spring.spiral(
        (t) => 3.6 + (r * 0.5 - 3.6) * t * (1 - (1 - breathe) * 4 * t * (1 - t)),
        (t) => a * (1 - t) + t * turns * TAU,
      );
    });
  }

  private buildHand(piece: Piece, p: HandPart, arbor: Arbor) {
    const { k } = this;
    const l = p.length * k;
    const w = l * (p.shows === 'hour' ? 0.045 : p.shows === 'minute' ? 0.026 : 0.009);
    const outline: Vec2[] = [
      [w * 0.7, -l * 0.16],
      [w, l * 0.72],
      [0, l],
      [-w, l * 0.72],
      [-w * 0.7, -l * 0.16],
    ];
    const hex = p.shows === 'second' ? '#a8472d' : BLUED;
    const needle = new Group();
    const thick = Math.min(0.7, w * 0.5);
    piece.add(extrude(outline, [], -thick, thick, thick * 0.3), hex, 0.34, 0.85, needle);
    piece.add(
      rod(Math.max((arbor.diameter / 2) * k * 1.5, w * 1.5), -thick * 1.6, thick * 1.6, 40),
      hex,
      0.34,
      0.85,
      needle,
    );
    piece.group.add(needle);
    if (p.faces === 'down') piece.group.rotation.y = Math.PI;
    piece.group.position.set(arbor.x * k, arbor.y * k, 0);
    this.lift(piece.group, p.at);
    this.model.add(piece.group);
    this.ticks.push(() => {
      needle.rotation.z = -simulation.hand(p.shows, arbor.id, p.faces);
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
    for (const { arborId, group } of this.spins) group.rotation.z = simulation.angle(arborId);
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

import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  LatheGeometry,
  type Material,
  Matrix4,
  Mesh,
  type Raycaster,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';
import type { Clockwork } from '../engine/clockwork';
import type { Drivetrain, ShaftNode } from '../engine/drivetrain';
import { escapeWheelOutline, palletDistance, palletShapes } from '../engine/escapement';
import { pitchRadius, rootRadius, tipRadius, type Vec2 } from '../engine/gear';
import { discsOf, shaftRadius, shaftSpan, topLayer } from '../engine/layout';
import {
  BRAKE,
  type ClockSpec,
  ESCAPE,
  type GearSpec,
  HANDS,
  MOTOR,
  type OscillatorSpec,
  PALLETS,
} from '../engine/machine';
import type { Look } from '../state/store';
import { hourRing, secondsRing } from './dial';
import { energyColor, energyLevel } from './energyColor';
import type { GearModel } from './GearModel';
import { framePlate, jewel, rod, solid } from './hardware';
import type { PartsBin } from './MachineView';
import { frameFade, frameMetal, stripedMetal, xray } from './materials';
import { Piece } from './Piece';
import { Ribbon } from './Ribbon';
import { capsule, circle, extrude, spokeWindows } from './solids';
import { FLOOR_Y } from './studio';
import { type Frame, MM, recede, type View } from './View';

const TAU = Math.PI * 2;
const EXPLODED_GAP = 46;
/** Air between the lowest part and the plinth, mm. */
const GROUND_GAP = 46;
/** Past this turn per frame a spoke or screw is seen as a smear. */
const BLUR = 0.35;

const STEEL = '#c2beb8';
const BLUED = '#3d5a70';
const GOLD = '#d2a777';
const GARNET = '#8a3a33';

/** Neither makes sense without the other, so they are shown together. */
const ACTION = new Set<string>([ESCAPE, PALLETS]);

type Point = { x: number; y: number };
type Balance = Extract<OscillatorSpec, { type: 'balance' }>;
type Pendulum = Extract<OscillatorSpec, { type: 'pendulum' }>;

const frameGhost = xray(new Color('#6a5b4d'));
const at = ({ x, y }: Point, points: Vec2[]): Vec2[] => points.map(([px, py]) => [px + x, py + y]);
const polar = (r: number, a: number): Point => ({ x: r * Math.cos(a), y: r * Math.sin(a) });

interface Spot {
  radius: number;
  mesh: Mesh;
}

/** Draws a watch or clock. All motion comes from the clockwork; this only poses the parts. */
export class ClockView implements View {
  readonly root = new Group();
  readonly home: Point;
  readonly size: { width: number; height: number };
  readonly round = true;

  private readonly spec: ClockSpec;
  private readonly turning: 1 | -1;
  private readonly wheels: { spec: GearSpec; node: ShaftNode; model: GearModel }[] = [];
  private readonly spins: { node: ShaftNode; group: Group; bar: Mesh; from: number; to: number }[] = [];
  private readonly pieces = new Map<string, Piece>();
  private readonly spots = new Map<string, Spot>();
  private readonly fixed = new Group();
  private readonly fixedParts: { mesh: Mesh; metal: Material }[] = [];
  /** Fixed parts that follow a layer as the clock comes apart. */
  private readonly layered: { group: Group; depth: (layer: (n: number) => number) => number }[] = [];
  /** Posts between the plate and something in front of it. */
  private readonly posts: { mesh: Mesh; to: number }[] = [];
  private readonly bridges: { group: Group; a: Point; b: Point }[] = [];
  private look: Look = 'solid';
  private cleared: string | null = null;
  private readonly outer = new Group();
  /** The case, or the board of a wall clock. */
  private readonly shell = new Group();
  private readonly dial = new Group();
  private readonly dialRing: Mesh;

  private readonly mainspring: Ribbon | null = null;
  private lastWind = -1;
  private readonly weight: { hang: Group; cord: Mesh; x: number; top: number } | null = null;
  private readonly palletPivot: Point;
  private readonly palletGroup = new Group();
  private readonly swinging = new Group();
  private readonly spokes: Mesh[] = [];
  private smear: Mesh | null = null;
  private springHolder: Group | null = null;
  private readonly hairspring: Ribbon | null = null;
  private readonly hands: { which: 'hour' | 'minute' | 'second'; group: Group; lift: number }[] = [];
  private readonly rotor: Group | null = null;
  private rotorTurn = 0.6;
  private lastSwing = 0;

  constructor(
    private readonly train: Drivetrain,
    private readonly clockwork: Clockwork,
    bin: PartsBin,
    look: Look,
  ) {
    const { machine } = train;
    const spec = machine.clock as ClockSpec;
    this.spec = spec;
    this.turning = clockwork.turning;
    bin.keepOnly(new Set(machine.gears.map((g) => g.id)));
    this.root.scale.setScalar(MM);

    const escapeAt = train.shaft(machine.brake.shaftId).spec;
    const pivot = polar(palletDistance(spec.escapement), spec.escapement.axis);
    this.palletPivot = { x: escapeAt.x + pivot.x, y: escapeAt.y + pivot.y };

    for (const node of train.shafts) this.buildShaft(node, bin);
    const barrel = this.piece(MOTOR, '#a98544');
    if (spec.source.type === 'spring') this.mainspring = this.buildBarrel(barrel);
    else this.weight = this.buildWeight(barrel, spec.source);
    this.buildEscapement();
    const o = spec.oscillator;
    if (o.type === 'balance') this.hairspring = this.buildBalance(o);
    else this.buildPendulum(o);
    this.buildFrame();
    this.dialRing = hourRing(spec);
    this.buildDial();
    this.buildHands();
    const box = this.buildCase();
    if (spec.rotor) this.rotor = this.buildRotor();

    this.home = { x: 0, y: FLOOR_Y + (GROUND_GAP - box.bottom) * MM };
    this.size = { width: box.width, height: box.top - box.bottom };
    this.outer.add(this.shell);
    this.root.add(this.fixed, this.outer, this.dial, this.palletGroup, this.swinging);
    for (const g of [this.fixed, this.outer, this.dial])
      g.traverse((mesh) => {
        if (mesh instanceof Mesh && mesh !== this.dialRing && !this.isPiece(mesh))
          this.fixedParts.push({ mesh, metal: mesh.material as Material });
      });
    this.setLook(look);
  }

  private isPiece(mesh: Mesh) {
    for (const p of this.pieces.values()) {
      let found = false;
      p.group.traverse((o) => {
        found ||= o === mesh;
      });
      if (found) return true;
    }
    return false;
  }

  private piece(id: string, tint: string): Piece {
    const piece = this.pieces.get(id) ?? new Piece(tint);
    this.pieces.set(id, piece);
    return piece;
  }

  private spot(id: string, radius: number, depth: number, x: number, y: number) {
    const mesh = new Mesh(rod(radius, -depth / 2, depth / 2, 32));
    mesh.visible = false;
    mesh.userData.partId = id;
    mesh.position.set(x, y, 0);
    this.spots.set(id, { mesh, radius });
    this.root.add(mesh);
  }

  private buildShaft(node: ShaftNode, bin: PartsBin) {
    const { machine } = this.train;
    const { x, y, id } = node.spec;
    const radius = shaftRadius(machine, id);
    const group = new Group();
    group.position.set(x, y, 0);
    const bar = solid(rod(radius, 0, 1, 40), frameMetal('#b8b2aa', 0.28));
    bar.position.set(x, y, 0);
    this.fixed.add(bar);
    const span = shaftSpan(machine, id);
    const hand = Object.values(this.spec.hands).includes(id);
    this.spins.push({
      node,
      group,
      bar,
      from: Math.max(-0.7, span.from - 0.6),
      to: Math.min(topLayer(machine) + 2, span.to + (hand ? 0.5 : 0.62)),
    });
    for (const spec of node.gears) {
      const tint = energyColor(energyLevel(this.train, id));
      const model = bin.gear(spec, radius, tint);
      this.wheels.push({ spec, node, model });
      group.add(model.group);
      this.spot(spec.id, tipRadius(spec), spec.width, x, y);
    }
    this.root.add(group);
  }

  /** Open drum on the first wheel, with the spring coiled inside. */
  private buildBarrel(piece: Piece): Ribbon {
    const { shaftId } = this.train.machine.motor;
    const wheel = this.train.machine.gears.find((g) => g.shaftId === shaftId);
    const wall = Math.max(26, wheel ? rootRadius(wheel) * 0.86 : 40);
    piece.add(extrude(circle(wall + 2.2), [circle(wall)], 3, 15, 0.5), GOLD);
    piece.add(rod(8, 2, 16), STEEL);
    const spring = new Ribbon(900, 0.8, 9);
    piece.add(spring.geometry, '#8d98a0', 0.3).position.z = 9;
    this.spin(shaftId).add(piece.group);
    const { x, y } = this.train.shaft(shaftId).spec;
    this.spot(MOTOR, wall, 14, x, y);
    return spring;
  }

  private spin(shaftId: string): Group {
    return this.spins.find((s) => s.node.spec.id === shaftId)?.group as Group;
  }

  private buildWeight(piece: Piece, source: Extract<ClockSpec['source'], { type: 'weight' }>) {
    const { shaftId } = this.train.machine.motor;
    const great = this.train.shaft(shaftId).spec;
    const drum = new Piece('#a98544');
    this.pieces.set('drum', drum);
    const r = source.drumRadius;
    drum.add(extrude(circle(r + 3), [circle(4)], 4, 6, 0.4), GOLD);
    drum.add(extrude(circle(r + 3), [circle(4)], 18, 20, 0.4), GOLD);
    drum.add(rod(r - 1, 5, 19), GOLD);
    for (let i = 0; i < 6; i++)
      drum.add(new TorusGeometry(r - 0.4, 1, 10, 72), '#6f5a45', 0.8, 0).position.z = 7.5 + i * 1.9;
    this.spin(shaftId).add(drum.group);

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
    piece.add(body, GOLD, 0.3, 1, hang).position.y = -72;
    piece.add(extrude(circle(9), [circle(6)], -1.6, 1.6, 0.4), STEEL, 0.32, 1, hang).position.y = -8;
    piece.add(new BoxGeometry(2, 16, 1.4), STEEL, 0.32, 1, hang).position.y = -14;
    const cord = piece.add(new CylinderGeometry(0.8, 0.8, 1, 12).translate(0, -0.5, 0), '#6f5a45', 0.8, 0);
    piece.group.add(hang);
    const x = great.x - r;
    piece.group.position.x = x;
    this.root.add(piece.group);
    this.spot(MOTOR, 20, 20, x, great.y);
    return { hang, cord, x, top: great.y };
  }

  private buildEscapement() {
    const { escapement: e, oscillator } = this.spec;
    const lever = e.type === 'lever';
    const { shaftId } = this.train.machine.brake;
    const wheel = this.piece(ESCAPE, '#b0472a');
    const root = e.radius * (lever ? 0.62 : 0.68);
    const half = lever ? 1.5 : 1.8;
    wheel.add(
      extrude(
        escapeWheelOutline(e, this.turning),
        spokeWindows(6, root, lever ? 4 : 5, 3, 0),
        -half,
        half,
        0.25,
      ),
      lever ? STEEL : GOLD,
    );
    const { x, y } = this.train.shaft(shaftId).spec;
    this.spot(ESCAPE, e.radius, 5, x, y);
    // The wheel follows the pallets, not the shaft, so it hangs beside the turning group.
    wheel.group.position.set(x, y, 0);
    this.root.add(wheel.group);

    const pallets = this.piece(PALLETS, '#0f7a83');
    const shape = palletShapes(e, this.turning);
    const arm = lever ? 2.2 : 2;
    const stones = lever ? GARNET : STEEL;
    for (const [outline, [rx, ry]] of [
      [shape.entry, shape.entryRoot],
      [shape.exit, shape.exitRoot],
    ] as const) {
      pallets.add(extrude(outline, [], -half - 0.6, half + 0.6, 0.12), stones, 0.3, lever ? 0.1 : 1);
      pallets.add(extrude(capsule(0, 0, rx, ry, arm), [], -half, half, 0.3), STEEL);
    }
    pallets.add(rod(2, -8, 8, 24), STEEL);
    if (oscillator.type === 'balance') {
      const dx = oscillator.x - this.palletPivot.x;
      const dy = oscillator.y - this.palletPivot.y;
      const reach = Math.hypot(dx, dy);
      const heading = Math.atan2(dy, dx);
      const fork = new Group();
      fork.rotation.z = heading;
      const tip = (reach * 5) / 6;
      pallets.add(extrude(capsule(0, 0, tip - 7, 0, 1.6), [], -half, half, 0.3), STEEL, 0.32, 1, fork);
      for (const side of [1, -1])
        pallets.add(
          extrude(
            [
              [tip - 9, side * 0.6],
              [tip - 5, side * 4.6],
              [tip + 1.6, side * 4.2],
              [tip + 1.2, side * 1.7],
              [tip - 4, side * 1.7],
            ],
            [],
            -half,
            half,
            0.25,
          ),
          STEEL,
          0.32,
          1,
          fork,
        );
      pallets.group.add(fork);
    }
    this.palletGroup.position.set(this.palletPivot.x, this.palletPivot.y, 0);
    this.palletGroup.add(pallets.group);
    this.spot(PALLETS, e.radius * 0.55, 6, this.palletPivot.x, this.palletPivot.y);
  }

  private buildBalance(o: Balance): Ribbon {
    const piece = this.piece(BRAKE, '#b0472a');
    const r = o.radius;
    const inner = r * 0.86;
    piece.add(extrude(circle(r, 160), [circle(inner, 160)], -2.6, 2.6, 0.5), GOLD);
    const arms = piece.add(
      extrude(circle(inner + 0.6, 160), spokeWindows(6.5, inner - 0.2, 3, 4.6, 0), -1.2, 1.2, 0.3),
      GOLD,
    );
    this.spokes.push(arms);
    // Timing screws around the rim, as on every fine watch before free-sprung balances.
    for (let i = 0; i < 14; i++) {
      const a = ((i + 0.5) / 14) * TAU;
      const screw = piece.add(new CylinderGeometry(2, 2, 5, 20), i % 7 === 3 ? BLUED : GOLD, 0.3);
      screw.position.set((r + 1.8) * Math.cos(a), (r + 1.8) * Math.sin(a), 0);
      screw.rotation.z = a - Math.PI / 2;
      this.spokes.push(screw);
    }
    this.smear = new Mesh(
      extrude(circle(r + 3.4), [circle(7)], -1, 1, 0.3),
      frameMetal('#d2a777', 0.45, 0.6).clone(),
    );
    const blur = this.smear.material as Material;
    blur.transparent = true;
    blur.opacity = 0.2;
    blur.depthWrite = false;
    this.smear.visible = false;
    piece.group.add(this.smear);

    const { layer } = this.spec.escapement;
    const down = (layer - o.layer) * this.spec.pitch;
    piece.add(rod(1.7, down - 6, 12, 24), STEEL);
    piece.add(rod(5, 1, 4.5, 40), STEEL);
    // Roller with the pin that pushes the lever, set a sixth of the way to the pallets.
    const dx = this.palletPivot.x - o.x;
    const dy = this.palletPivot.y - o.y;
    const reach = Math.hypot(dx, dy);
    piece.add(rod(reach / 6 + 2, down + 2.6, down + 4.4, 48), STEEL);
    const pin = piece.add(rod(1.5, down - 2, down + 3, 20), GARNET, 0.3, 0.1);
    pin.position.set((dx / 6) * 1, (dy / 6) * 1, 0);

    this.swinging.position.set(o.x, o.y, 0);
    this.swinging.add(piece.group);
    const spring = new Ribbon(720, 0.42, 2.2);
    const strip = piece.add(spring.geometry, BLUED, 0.35);
    // The strip is bent in fixed space, because its outer end is pinned to the frame.
    strip.removeFromParent();
    const holder = new Group();
    this.springHolder = holder;
    holder.position.set(o.x, o.y, 0);
    holder.add(strip);
    this.layered.push({ group: holder, depth: (z) => z(o.layer) + 6.5 });
    this.root.add(holder);
    this.spot(BRAKE, r + 3, 8, o.x, o.y);
    return spring;
  }

  private buildPendulum(o: Pendulum) {
    const piece = this.piece(BRAKE, '#b0472a');
    const l = o.length;
    piece.add(extrude(capsule(0, 4, 0, -l + 8, 1.5), [], -0.9, 0.9, 0.3), STEEL);
    const bob: Vec2[] = Array.from({ length: 33 }, (_, i) => {
      const a = (i / 32) * Math.PI;
      return [o.bobRadius * Math.sin(a) ** 0.8, 7 * Math.cos(a)];
    });
    const lens = piece.add(
      new LatheGeometry(
        bob.map(([x, y]) => new Vector2(Math.max(0, x), y)),
        96,
      ),
      GOLD,
      0.34,
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.y = -l;
    piece.add(rod(3.4, -2.4, 2.4, 40).rotateX(Math.PI / 2), STEEL).position.y = -l - o.bobRadius - 3;
    piece.add(rod(3.6, -1.6, 1.6, 40), STEEL);
    this.swinging.position.set(this.palletPivot.x, this.palletPivot.y, 0);
    this.swinging.add(piece.group);
    this.spot(BRAKE, o.bobRadius, 14, this.palletPivot.x, this.palletPivot.y - l);
  }

  /** Main plate, and a slender bridge for every arbor, reaching in from the edge. */
  private buildFrame() {
    const { style, dial, pitch, oscillator: o } = this.spec;
    const { machine } = this.train;
    const rim = dial.outer - 4;
    const bright = frameMetal('#cdc6bb', 0.36, 0.75);
    const steel = frameMetal('#b8b2aa', 0.3);
    const coaxial = new Set<string>();
    const arbors: (Point & { id: string; to: number; radius: number })[] = [];
    for (const s of this.spins) {
      const { x, y, id } = s.node.spec;
      const key = `${x.toFixed(1)} ${y.toFixed(1)}`;
      const motion = s.node.gears.length > 0 && s.node.gears.every((g) => g.motion);
      if (coaxial.has(key) || motion) continue;
      coaxial.add(key);
      // The centre is held just in front of the train, under the wheels that drive the hands.
      const hands = Object.values(this.spec.hands).includes(id) && x === 0 && y === 0;
      const to = hands ? Math.min(...this.motionLayers()) - 1 : shaftSpan(machine, id).to;
      arbors.push({ x, y, id, to, radius: shaftRadius(machine, id) });
    }
    arbors.push({ ...this.palletPivot, id: PALLETS, to: this.spec.escapement.layer, radius: 2 });
    if (o.type === 'balance') arbors.push({ x: o.x, y: o.y, id: BRAKE, to: o.layer + 0.35, radius: 1.7 });

    const back = new Group();
    this.fixed.add(back);
    this.layered.push({ group: back, depth: (z) => z(-1) });
    if (style === 'pocket') {
      const wells = o.type === 'balance' ? [at(o, circle(o.radius * 0.62))] : [];
      const plate = solid(extrude(circle(rim, 200), wells, -5, 0, 0.8), stripedMetal('#c6b9a6'));
      back.add(plate);
    } else {
      back.add(solid(extrude(circle(rim, 200), [circle(rim - 13, 200)], -5, 0, 0.8), bright));
      const pillars = [38, 142, 218, 322].map((d) => polar(rim - 7, (d * Math.PI) / 180));
      const web = framePlate({ axes: arbors, pillars, hoops: [] }, 6.5, 9, -4.5, -0.5, bright);
      back.add(web);
    }
    for (const a of arbors) {
      const stone = jewel(a.radius);
      stone.position.set(a.x, a.y, 0.6);
      back.add(stone);
    }

    const taken: { to: number; a: Point; b: Point }[] = [];
    for (const a of arbors) {
      if (a.id === PALLETS && style !== 'wall') continue;
      const foot = this.freeRim(a, arbors, taken, rim - 7);
      a.to = this.clearLayer(a, foot);
      const spin = this.spins.find((s) => s.node.spec.id === a.id);
      if (spin) spin.to = Math.max(spin.to, a.to + 0.62);
      taken.push({ to: a.to, a, b: foot });
      const bridge = new Group();
      const width = a.id === BRAKE ? 5.5 : 4.6;
      const add = (outline: Vec2[], raise = 0) =>
        bridge.add(solid(extrude(outline, [], -1.6 - raise, 1.6 + raise, 0.5), bright));
      add(capsule(a.x, a.y, foot.x, foot.y, width));
      add(at(a, circle(a.radius + 6.5, 64)), 0.5);
      add(at(foot, circle(7.5, 64)), 0.5);
      const stone = jewel(a.radius);
      stone.position.set(a.x, a.y, 2.2);
      const screw = solid(rod(3.2, 2, 3.6, 32), frameMetal(BLUED, 0.34));
      screw.position.set(foot.x, foot.y, 0);
      bridge.add(stone, screw);
      this.fixed.add(bridge);
      this.bridges.push({ group: bridge, a, b: foot });
      const share = a.id === BRAKE ? 1 : 0.62;
      this.layered.push({ group: bridge, depth: (z) => z(a.to) + share * pitch });
      const post = solid(rod(4.2, 0, 1, 40), steel);
      post.position.set(foot.x, foot.y, 0);
      this.fixed.add(post);
      this.posts.push({ mesh: post, to: a.to + share });
    }
  }

  /** Nearest layer in front of an arbor where its bridge passes no wheel. */
  private clearLayer(a: Point & { to: number }, foot: Point): number {
    const discs = discsOf(this.train.machine);
    for (let to = a.to; to < topLayer(this.train.machine); to++) {
      const ahead = discs.filter((d) => d.layer === Math.floor(to) + 1);
      // A wheel over the arbor itself cannot be passed, only a wheel beside it.
      if (ahead.some((d) => Math.hypot(d.x - a.x, d.y - a.y) < d.radius + 4)) return a.to;
      if (!ahead.some((d) => distanceTo(d, a, foot) < d.radius + 4)) return to;
    }
    return a.to;
  }

  private motionLayers(): number[] {
    const { hands } = this.spec;
    const hour = this.train.machine.gears
      .filter((g) => g.motion && g.shaftId === hands.hour)
      .map((g) => g.layer);
    return hour.length > 0 ? hour.map((l) => l - 1) : [topLayer(this.train.machine)];
  }

  /** Point on the rim from which a bridge reaches an arbor without crossing another. */
  private freeRim(
    a: Point & { to: number },
    arbors: (Point & { to: number })[],
    taken: { to: number; a: Point; b: Point }[],
    rim: number,
  ): Point {
    let best = polar(rim, Math.atan2(a.y, a.x));
    let score = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < 90; i++) {
      const p = polar(rim, (i / 90) * TAU);
      let clear = 40;
      for (const o of arbors)
        if (o !== a && Math.hypot(o.x - a.x, o.y - a.y) > 1 && o.to >= a.to - 0.5)
          clear = Math.min(clear, distanceTo(o, a, p) - 11);
      for (const t of taken) clear = Math.min(clear, Math.hypot(t.b.x - p.x, t.b.y - p.y) - 17);
      const length = Math.hypot(p.x - a.x, p.y - a.y);
      const value = Math.min(clear, 6) * 8 - length * 0.5;
      if (value > score) {
        score = value;
        best = p;
      }
    }
    return best;
  }

  private buildDial() {
    const { dial, hands, style } = this.spec;
    const rim = frameMetal('#c3a57e', 0.36);
    const backing = extrude(circle(dial.outer, 200), [circle(dial.inner, 200)], -2.4, 0, 0.4);
    this.dial.add(solid(backing, rim), this.dialRing);
    this.dialRing.position.z = 0.15;
    if (hands.second && style === 'pocket') {
      const { x, y } = this.train.shaft(hands.second).spec;
      const small = secondsRing(19, 34);
      const bed = solid(extrude(circle(34.6), [circle(18.6)], -1.6, 0, 0.3), rim);
      const strut = solid(extrude(capsule(x, y - 34, 0, -(dial.inner + 4), 2.4), [], -1.6, -0.2, 0.3), rim);
      small.position.set(x, y, 0.15);
      bed.position.set(x, y, 0);
      this.dial.add(bed, small, strut);
    }
    this.layered.push({ group: this.dial, depth: (z) => z(topLayer(this.train.machine) + 1) });
  }

  private buildHands() {
    const { dial, hands, style } = this.spec;
    const piece = this.piece(HANDS, '#0f7a83');
    const metal = style === 'wrist' ? '#5a4d42' : BLUED;
    const add = (which: 'hour' | 'minute' | 'second', length: number, outline: Vec2[], lift: number) => {
      const id = hands[which];
      if (!id) return;
      const { x, y } = this.train.shaft(id).spec;
      const group = new Group();
      const thin = which === 'second';
      const hex = thin && style === 'wrist' ? '#a8472d' : metal;
      piece.add(extrude(outline, [], -0.7, 0.7, 0.22), hex, 0.34, 0.85, group);
      piece.add(rod(thin ? 3 : length * 0.045 + 2.5, -1.2, 1.2, 40), hex, 0.34, 0.85, group);
      group.position.set(x, y, 0);
      piece.group.add(group);
      this.hands.push({ which, group, lift });
    };
    const spade = (length: number, w: number): Vec2[] => {
      const side: Vec2[] = [
        [w * 0.55, -length * 0.13],
        [w * 0.5, length * 0.52],
        [w * 1.2, length * 0.57],
        [w * 2.1, length * 0.66],
        [w * 1.9, length * 0.72],
        [w * 0.75, length * 0.81],
        [w * 0.35, length * 0.92],
      ];
      return [...side, [0, length], ...side.map(([x, y]): Vec2 => [-x, y]).reverse()];
    };
    const baton = (length: number, w: number): Vec2[] => [
      [w * 0.7, -length * 0.16],
      [w, length * 0.72],
      [0, length],
      [-w, length * 0.72],
      [-w * 0.7, -length * 0.16],
    ];
    const shape = style === 'wrist' ? baton : spade;
    const size = style === 'wall' ? 2.4 : style === 'wrist' ? 4.6 : 3.6;
    add('hour', dial.inner * 0.7, shape(dial.inner * 0.7, size * 1.15), 1);
    add('minute', dial.outer * 0.93, shape(dial.outer * 0.93, size), 2);
    if (style === 'pocket') add('second', 30, baton(30, 0.9), 0.4);
    else add('second', dial.outer * 0.9, baton(dial.outer * 0.9, 1.1), 3);
    this.root.add(piece.group);
    this.spot(HANDS, dial.inner * 0.16, 8, 0, 0);
  }

  private buildCase() {
    const { style, dial, pitch } = this.spec;
    const front = (topLayer(this.train.machine) + 1) * pitch;
    const r = dial.outer + 1;
    const gold = frameMetal('#c8ab85', 0.34);
    const ring = (from: number, to: number, thick: number, bulge: number) => {
      const mid = (from + to) / 2;
      const profile: Vec2[] = [
        [r, from],
        [r + thick * 0.6, from],
        [r + thick, from + 5],
        [r + thick + bulge, mid],
        [r + thick, to - 5],
        [r + thick * 0.55, to],
        [r, to],
        [r, from],
      ];
      const smooth = profile.flatMap((p, i) => {
        const q = profile[i + 1];
        return q ? [p, p, q] : [p];
      });
      return solid(
        new LatheGeometry(
          smooth.map(([x, y]) => new Vector2(x, y)),
          200,
        ).rotateX(Math.PI / 2),
        gold,
      );
    };
    const turned = (radius: number, height: number) => {
      const ribs = Array.from({ length: 120 }, (_, i): Vec2 => {
        const a = (i / 120) * TAU;
        const q = radius * (1 + 0.035 * Math.sign(Math.sin(a * 30)));
        return [q * Math.cos(a), q * Math.sin(a)];
      });
      return extrude(ribs, [], 0, height, 0.8);
    };
    const middle = (front - pitch) / 2;

    if (style === 'wall') {
      const o = this.spec.oscillator as Pendulum;
      const bottom = this.palletPivot.y - o.length - o.bobRadius - 60;
      const top = dial.outer + 30;
      const half = Math.max(92, dial.outer * 0.84);
      const board = Array.from({ length: 160 }, (_, i): Vec2 => {
        const a = (i / 160) * TAU;
        const soft = (v: number) => Math.sign(v) * Math.abs(v) ** 0.14;
        return [half * soft(Math.cos(a)), (top + bottom) / 2 + ((top - bottom) / 2) * soft(Math.sin(a))];
      });
      const wood = frameMetal('#8f7a68', 0.75, 0);
      const panel = solid(extrude(board, [], -pitch - 52, -pitch - 44, 2), wood);
      this.shell.add(panel);
      for (const [x, y] of [
        [-62, 62],
        [62, 62],
        [-62, -62],
        [62, -62],
      ] as const) {
        const post = solid(rod(4.5, -pitch - 46, -pitch - 3, 40), frameMetal('#b8b2aa', 0.3));
        post.position.set(x, y, 0);
        this.shell.add(post);
      }
      const foot = solid(new BoxGeometry(half * 1.5, 10, 62), wood);
      foot.position.set(0, bottom - 3, -pitch - 40);
      const legs = solid(new BoxGeometry(half * 1.1, GROUND_GAP, 7), wood);
      legs.position.set(0, bottom - GROUND_GAP / 2, -pitch - 48);
      this.shell.add(foot, legs);
      return { width: 2 * dial.outer, top, bottom };
    }

    this.shell.add(ring(-pitch - 12, front + 4, 13, 4));
    if (style === 'pocket') {
      const neck = solid(rod(10, 0, 20).rotateX(-Math.PI / 2), gold);
      neck.position.set(0, r + 10, middle);
      const crown = solid(turned(15, 17).rotateX(-Math.PI / 2), gold);
      crown.position.set(0, r + 29, middle);
      const bow = solid(new TorusGeometry(31, 3.6, 24, 96, Math.PI * 1.62), gold);
      bow.position.set(0, r + 40, middle);
      bow.rotation.z = -Math.PI * 0.31;
      this.shell.add(neck, crown, bow);
      this.addStand(-r - 14, middle);
      return { width: 2 * r + 30, top: r + 74, bottom: -r - 17 };
    }
    const crown = solid(turned(17, 15).rotateY(Math.PI / 2), gold);
    crown.position.set(r + 15, 0, middle);
    this.shell.add(crown);
    const leather = frameMetal('#6d5444', 0.75, 0);
    for (const side of [1, -1]) {
      for (const x of [-82, 82]) {
        const lug = solid(extrude(capsule(0, 0, 0, 44, 11), [], -13, 13, 3), gold);
        lug.position.set(x, side * (r - 16), middle);
        if (side < 0) lug.rotation.z = Math.PI;
        this.shell.add(lug);
      }
      // A short length of strap, falling away to the back in one curve.
      const edge = (offset: number): Vec2[] =>
        Array.from({ length: 25 }, (_, i) => {
          const a = (i / 24) * 1.25;
          const bow = 118;
          return [
            side * (r + 14 + (bow + offset) * Math.sin(a)),
            (bow + offset) * (Math.cos(a) - 1) + offset,
          ];
        });
      const strap = solid(extrude([...edge(4.5), ...edge(-4.5).reverse()], [], -68, 68, 2.5), leather);
      // Drawn from the side: its length becomes height, its thickness depth and its width runs across.
      strap.quaternion.setFromRotationMatrix(
        new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0)),
      );
      strap.position.z = middle;
      this.shell.add(strap);
    }
    this.addStand(-r - 14, middle);
    return { width: 2 * r + 60, top: r + 120, bottom: -r - 130 };
  }

  /** A single post behind the case, so the watch seems to float over the plinth. */
  private addStand(y: number, z: number) {
    const steel = frameMetal('#cdc6bb', 0.4, 0.7);
    const drop = this.spec.style === 'wrist' ? 116 : 3;
    const length = GROUND_GAP + drop + 6;
    const post = solid(rod(6, 0, length).rotateX(-Math.PI / 2), steel);
    post.position.set(0, y - length + 3, z);
    const foot = solid(rod(48, 0, 5, 96).rotateX(-Math.PI / 2), steel);
    foot.position.set(0, y - length + 3, z);
    this.outer.add(post, foot);
  }

  /** Half-disc of heavy metal behind the movement. It swings with every move of the wrist. */
  private buildRotor(): Group {
    const group = new Group();
    const r = this.spec.dial.outer - 12;
    const sector = (inner: number, outer: number, half: number): Vec2[] => {
      const arc = (radius: number) =>
        Array.from({ length: 49 }, (_, i): Vec2 => {
          const a = -Math.PI / 2 - half + (i / 48) * 2 * half;
          return [radius * Math.cos(a), radius * Math.sin(a)];
        });
      return [...arc(outer), ...arc(inner).reverse()];
    };
    group.add(solid(extrude(sector(r - 26, r, 1.5), [], -5, 3, 0.8), frameMetal('#b98f62', 0.34)));
    group.add(solid(extrude(sector(16, r - 25, 1.2), [], -1.5, 1.5, 0.4), stripedMetal('#c6b9a6')));
    group.add(solid(extrude(circle(20), [circle(6)], -3, 3, 0.6), frameMetal('#cdc6bb', 0.36, 0.75)));
    this.fixed.add(group);
    this.layered.push({ group, depth: (z) => z(-1) - 13 });
    return group;
  }

  private depths(explode: number) {
    const step = this.spec.pitch + explode * EXPLODED_GAP;
    return (n: number) => n * step;
  }

  depthOf(id: string): number {
    return (this.spots.get(id)?.mesh.position.z ?? 0) * MM;
  }

  layerDepth(layer: number, explode: number): number {
    return this.depths(explode)(layer) * MM;
  }

  anchor(id: string, out: Vector3): Vector3 {
    const spot = this.spots.get(id);
    if (!spot) return out;
    const { x, y, z } = spot.mesh.position;
    const gear = this.train.machine.gears.find((g) => g.id === id);
    let up = spot.radius * 0.84;
    if (gear) up = pitchRadius(gear) > 24 ? pitchRadius(gear) - 5 : -pitchRadius(gear) * 0.7;
    else if (id === HANDS || id === PALLETS) up = 0;
    else if (id === MOTOR && this.weight) up = -46;
    return out.set(x, y + up, z + 4).applyMatrix4(this.root.matrixWorld);
  }

  focus(id: string, out: Vector3): number {
    const spot = this.spots.get(id);
    if (!spot) return 1;
    out.copy(spot.mesh.position).applyMatrix4(this.root.matrixWorld);
    return (id === HANDS ? this.spec.dial.outer : spot.radius) * MM;
  }

  middle(explode: number): number {
    const { back, front } = this.reach(explode);
    return (back + front) / 2;
  }

  reach(explode: number) {
    const z = this.depths(explode);
    return { back: (z(-1) - 60) * MM, front: (z(topLayer(this.train.machine) + 1) + 10) * MM };
  }

  pick(raycaster: Raycaster): string | null {
    const meshes = [...this.spots.values()].map((s) => s.mesh);
    // The hands lie in front of everything, but only their middle can be picked.
    return (raycaster.intersectObjects(meshes, false)[0]?.object.userData.partId as string) ?? null;
  }

  update(frame: Frame) {
    const { clockwork, spec } = this;
    const layer = this.depths(frame.explode);
    const top = topLayer(this.train.machine);
    const picked = frame.selected;
    frameFade.value += (recede(frame, !picked) - frameFade.value) * 0.18;
    frameGhost.strength.value = picked ? 0.35 : 0.7;
    this.outer.position.z = -frame.explode * EXPLODED_GAP * 1.4;

    const { building, drag } = frame;
    this.shell.visible = !building;
    this.dial.visible = !building;
    for (const b of this.bridges) b.group.visible = !building;
    for (const p of this.posts) p.mesh.visible = !building;

    for (const { group, depth } of this.layered) group.position.z = depth(layer);
    for (const { mesh, to } of this.posts) {
      mesh.position.z = layer(-1) - 1;
      mesh.scale.z = layer(Math.floor(to)) + (to % 1) * spec.pitch - mesh.position.z;
    }

    const turned = clockwork.turned;
    for (const s of this.spins) {
      const angle = (s.node.phase + turned * s.node.ratio) % TAU;
      s.group.rotation.z = angle;
      const { id, x, y } = s.node.spec;
      const moved = drag?.shafts.has(id) ? drag : { dx: 0, dy: 0 };
      s.group.position.set(x + moved.dx, y + moved.dy, 0);
      s.bar.position.set(x + moved.dx, y + moved.dy, 0);
      const z0 = layer(s.from);
      s.bar.position.z = z0;
      s.bar.scale.z = Math.max(0.1, layer(s.to) - z0);
    }
    for (const { spec: gear, node, model } of this.wheels) {
      const z = layer(gear.layer);
      model.group.position.z = z;
      this.place(gear.id, z);
      const held = this.spots.get(gear.id)?.mesh;
      const moved = drag?.shafts.has(gear.shaftId) ? drag : { dx: 0, dy: 0 };
      held?.position.setX(node.spec.x + moved.dx).setY(node.spec.y + moved.dy);
      model.update({
        moved: Math.abs(frame.delta * node.ratio),
        selected: gear.id === picked,
        background: recede(frame, gear.id === picked),
        annotated: false,
        fault: frame.faults.has(gear.id),
      });
    }
    for (const [id, piece] of this.pieces) {
      const owner = id === 'drum' ? MOTOR : id;
      const shown = owner === picked || (ACTION.has(owner) && ACTION.has(picked ?? ''));
      piece.update(shown, recede(frame, shown), frame.faults.has(owner));
    }

    this.poseSource(layer);
    this.poseEscapement(layer);
    // Until the drop shows where they belong, the escapement and hands would only hang in the air.
    const loose = (id: string | undefined) => drag !== null && id !== undefined && drag.shafts.has(id);
    const { brake, motor } = this.train.machine;
    this.palletGroup.visible = this.swinging.visible = !loose(brake.shaftId);
    for (const id of [ESCAPE, HANDS]) {
      const piece = this.pieces.get(id);
      if (piece) piece.group.visible = !loose(id === ESCAPE ? brake.shaftId : spec.hands.minute);
    }
    if (this.weight) this.weight.hang.visible = this.weight.cord.visible = !loose(motor.shaftId);
    if (this.springHolder) this.springHolder.visible = this.swinging.visible;
    const front = layer(top + 1);
    for (const h of this.hands) {
      h.group.rotation.z = clockwork.hand(h.which) % TAU;
      h.group.position.z = front + 1 + h.lift * 3;
    }
    this.place(HANDS, front + 6);
    if (picked !== this.cleared) this.clearView(picked);

    if (this.rotor) {
      const t = performance.now() / 1000;
      // An idle wrist: slow turns, now and then a longer one.
      const wish = 0.9 * Math.sin(t * 0.43) + 0.6 * Math.sin(t * 0.17 + 1);
      this.rotorTurn += (wish - this.rotorTurn) * 0.03;
      this.rotor.rotation.z = this.rotorTurn;
    }
  }

  private place(id: string, z: number) {
    const spot = this.spots.get(id);
    if (spot) spot.mesh.position.z = z;
  }

  private poseSource(layer: (n: number) => number) {
    const { source } = this.spec;
    const { reserve } = this.clockwork.read();
    const wheel = this.train.machine.gears.find((g) => g.shaftId === this.train.machine.motor.shaftId);
    const z = layer(wheel?.layer ?? 0);
    if (source.type === 'spring') {
      const barrel = this.pieces.get(MOTOR)?.group;
      if (barrel) barrel.position.z = z;
      this.place(MOTOR, z + 9);
      if (this.mainspring && Math.abs(reserve - this.lastWind) > 0.002) {
        this.lastWind = reserve;
        const wall = (this.spots.get(MOTOR)?.radius ?? 40) - 1;
        // Wound up, the coils lie around the middle; run down, they rest against the wall.
        const bend = 0.42 + 1.9 * reserve;
        this.mainspring.spiral(
          (u) => 9 + (wall - 9) * u ** bend,
          (u) => u * TAU * (6 + source.turns * reserve),
        );
      }
      return;
    }
    if (!this.weight) return;
    const drum = this.pieces.get('drum')?.group;
    if (drum) drum.position.z = z;
    const piece = this.pieces.get(MOTOR)?.group;
    if (piece) piece.position.z = z + 12;
    const sunk = 24 + source.drop * (1 - reserve);
    this.weight.hang.position.y = this.weight.top - sunk;
    this.weight.cord.position.y = this.weight.top;
    this.weight.cord.scale.y = sunk + 8;
    const spot = this.spots.get(MOTOR);
    if (spot) spot.mesh.position.set(this.weight.x, this.weight.top - sunk - 46, z + 12);
  }

  private poseEscapement(layer: (n: number) => number) {
    const { clockwork, spec } = this;
    const z = layer(spec.escapement.layer);
    const wheel = this.pieces.get(ESCAPE)?.group;
    if (wheel) {
      wheel.position.z = z;
      wheel.rotation.z = clockwork.escapeWheel % TAU;
    }
    this.place(ESCAPE, z);
    this.palletGroup.position.z = z;
    this.palletGroup.rotation.z = clockwork.pallets;
    this.place(PALLETS, z);

    const o = spec.oscillator;
    if (o.type === 'pendulum') {
      const depth = layer(-1) - 24;
      this.swinging.rotation.z = clockwork.pendulum;
      this.swinging.position.z = depth;
      const spot = this.spots.get(BRAKE);
      const a = clockwork.pendulum;
      spot?.mesh.position.set(
        this.palletPivot.x + o.length * Math.sin(a),
        this.palletPivot.y - o.length * Math.cos(a),
        depth,
      );
      return;
    }
    const angle = clockwork.oscillator;
    const moved = Math.abs(angle - this.lastSwing);
    this.lastSwing = angle;
    const depth = layer(o.layer);
    this.swinging.rotation.z = angle;
    this.swinging.position.z = depth;
    this.place(BRAKE, depth);
    const fast = moved > BLUR;
    for (const s of this.spokes) s.visible = !fast;
    if (this.smear) this.smear.visible = fast;
    // The coil winds and unwinds between the staff and its pinned outer end.
    this.hairspring?.spiral(
      (u) => 5 + (o.radius * 0.56 - 5) * u - angle * 0.35 * Math.sin(Math.PI * u),
      (u) => u * TAU * 11 + angle * (1 - u),
    );
  }

  setLook(look: Look) {
    this.look = look;
    this.clearView(this.cleared);
  }

  /** Turns whatever lies in front of the selected part to glass, so that the part can be seen. */
  private clearView(picked: string | null) {
    this.cleared = picked;
    const target = picked ? this.spots.get(picked) : undefined;
    const hides = (at: Point, radius: number, z: number) => {
      if (!target || picked === HANDS) return false;
      const { x, y, z: own } = target.mesh.position;
      return z > own + 0.5 && Math.hypot(at.x - x, at.y - y) < radius + target.radius;
    };
    const styled = (hidden: boolean): Look => (hidden ? 'xray' : this.look);

    const ghosts = new Set<Mesh>();
    for (const { group, a, b } of this.bridges) {
      const near = target && distanceTo(target.mesh.position, a, b) < target.radius + 5;
      if (near && hides(target.mesh.position, 0, group.position.z))
        group.traverse((o) => o instanceof Mesh && ghosts.add(o));
    }
    for (const { mesh, metal } of this.fixedParts)
      mesh.material = this.look === 'xray' || ghosts.has(mesh) ? frameGhost.material : metal;
    for (const { spec, node, model } of this.wheels)
      model.setLook(styled(hides(node.spec, tipRadius(spec), model.group.position.z)));
    for (const [id, piece] of this.pieces) {
      const spot = this.spots.get(id);
      const pair = ACTION.has(id) && ACTION.has(picked ?? '');
      // The hands sweep over everything, so they always step aside.
      const hidden =
        id === HANDS
          ? target !== undefined && picked !== HANDS
          : !pair && spot !== undefined && hides(spot.mesh.position, spot.radius, spot.mesh.position.z);
      piece.setLook(styled(hidden));
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const w of this.wheels) w.model.group.removeFromParent();
    for (const p of this.pieces.values()) p.dispose();
    for (const { mesh } of this.fixedParts) mesh.geometry.dispose();
    for (const { mesh } of this.spots.values()) mesh.geometry.dispose();
    this.dialRing.geometry.dispose();
  }
}

/** Distance from a point to the line between two others. */
function distanceTo(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

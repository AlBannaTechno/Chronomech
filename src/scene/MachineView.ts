import {
  CircleGeometry,
  Color,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  type Object3D,
  PlaneGeometry,
  type Raycaster,
  RingGeometry,
  type Vector3,
} from 'three/webgpu';
import type { Drivetrain, Mesh as GearMesh, ShaftNode } from '../engine/drivetrain';
import { gearOutline, pitchRadius, rootRadius, tipRadius } from '../engine/gear';
import { BRAKE, type GearSpec, MOTOR } from '../engine/machine';
import { contactPoints } from '../engine/meshing';
import type { Look } from '../state/store';
import { energyColor, energyLevel } from './energyColor';
import { brakeUnit, framePlate, jewel, motorBody, rod, solid } from './hardware';
import { frameFade, frameMetal, gearMetal, ink, motionSmear, xray } from './materials';
import { circle, extrude, spokeWindows } from './solids';
import { FLOOR_Y } from './studio';

const TAU = Math.PI * 2;
export const MM = 0.01;
const LAYER_PITCH = 26;
const EXPLODED_GAP = 58;
const BORE = 5;
const MAX_CONTACTS = 3;
/** Past this many teeth or spokes per frame the eye sees them run backwards, so draw a smear. */
const ALIASING_LIMIT = 0.48;
const INK = new Color('#3a2c22');

interface GearView {
  spec: GearSpec;
  group: Group;
  teeth: Mesh;
  body: Mesh | null;
  teethSmear: Group;
  bodySmear: Mesh | null;
  windows: number;
  metal: ReturnType<typeof gearMetal>;
  xray: ReturnType<typeof xray>;
  pitchLine: ReturnType<typeof ink>;
}

interface ShaftView {
  node: ShaftNode;
  spin: Group;
  bar: Mesh;
  gears: GearView[];
}

interface ContactView {
  mesh: GearMesh;
  group: Group;
  dots: Mesh[];
}

export interface Frame {
  /** Total rotation of the motor shaft as drawn, radians. */
  angle: number;
  /** How far it turned since the last frame. */
  delta: number;
  explode: number;
  look: Look;
  annotations: boolean;
  selected: string | null;
}

/** Everything that is drawn for one machine. It reads the drivetrain and never changes it. */
export class MachineView {
  readonly root = new Group();
  private readonly shafts: ShaftView[];
  private readonly contacts: ContactView[];
  private readonly motor;
  private readonly brake;
  private readonly back: Group;
  private readonly front: Group;
  private readonly jewels: { group: Group; front: boolean }[] = [];
  private readonly pillars: Mesh[];
  private readonly layers: number;
  private look: Look = 'solid';
  /** Every frame part with its own metal, to put back after the x-ray look. */
  private readonly frameParts: { mesh: Mesh; metal: Material }[] = [];
  private readonly frameXray = xray(new Color('#6a5b4d'));
  private readonly hitboxes: Mesh[] = [];

  constructor(private readonly train: Drivetrain) {
    const { machine } = train;
    this.layers = Math.max(...machine.gears.map((g) => g.layer));
    this.root.scale.setScalar(MM);

    this.shafts = train.shafts.map((node) => this.buildShaft(node));
    this.contacts = train.meshes.map((mesh) => this.buildContact(mesh));

    this.motor = motorBody();
    const m = train.shaft(machine.motor.shaftId).spec;
    this.motor.group.position.set(m.x, m.y, 0);

    this.brake = brakeUnit();
    const b = train.shaft(machine.brake.shaftId).spec;
    this.brake.calipers.position.set(b.x, b.y, 0);
    this.shafts.find((s) => s.node.spec === b)?.spin.add(this.brake.disc);

    const plate = frameMetal('#d3cdc4', 0.42, 0.7);
    this.back = framePlate(machine, 6.5, 13, -4, 4, plate);
    this.front = framePlate(machine, 3.6, 10.5, -2.4, 2.4, plate);
    this.addFeet(plate);
    this.pillars = machine.pillars.map((p) => {
      const pillar = solid(rod(3, 0, 1), frameMetal('#b8b2aa', 0.3));
      pillar.position.set(p.x, p.y, 0);
      return pillar;
    });
    for (const s of machine.shafts) {
      for (const front of [true, false]) {
        const group = jewel(BORE);
        group.position.set(s.x, s.y, 0);
        this.jewels.push({ group, front });
      }
    }

    this.addHitbox(MOTOR, 33, 0, 62, this.motor.group);
    this.addHitbox(BRAKE, 52, -6, 10, this.brake.calipers);

    this.root.add(
      this.motor.group,
      this.brake.calipers,
      this.back,
      this.front,
      ...this.pillars,
      ...this.jewels.map((j) => j.group),
      ...this.shafts.map((s) => s.spin),
      ...this.contacts.map((c) => c.group),
    );
    const own = new Set<Object3D>(
      this.shafts.flatMap((s) => s.gears.flatMap((g) => [g.teeth, g.body ?? g.teeth])),
    );
    this.root.traverse((o) => {
      if (o instanceof Mesh && o.castShadow && !own.has(o)) {
        this.frameParts.push({ mesh: o, metal: o.material as Material });
      }
    });
  }

  private addFeet(material: Material) {
    const floor = FLOOR_Y / MM;
    const xs = this.train.shafts.map((s) => s.spec.x);
    const stand = [Math.min(...xs) + 45, Math.max(...xs)];
    for (const x of stand) {
      const above = this.train.shafts.reduce((a, b) =>
        Math.abs(a.spec.x - x) < Math.abs(b.spec.x - x) ? a : b,
      ).spec;
      const height = above.y - floor;
      const leg = solid(rod(6, 0, height).rotateX(-Math.PI / 2), material);
      leg.position.set(above.x, floor, 0);
      const foot = solid(rod(30, 0, 5).rotateX(-Math.PI / 2), material);
      foot.position.set(above.x, floor, 0);
      this.back.add(leg, foot);
    }
  }

  private buildShaft(node: ShaftNode): ShaftView {
    const spin = new Group();
    spin.position.set(node.spec.x, node.spec.y, 0);
    const bar = solid(rod(BORE, 0, 1, 40), frameMetal('#b8b2aa', 0.28));
    spin.add(bar);
    const gears = node.gears.map((g) => this.buildGear(g));
    spin.add(...gears.map((g) => g.group));
    return { node, spin, bar, gears };
  }

  private buildGear(spec: GearSpec): GearView {
    const tint = energyColor(energyLevel(this.train, spec.shaftId));
    const metal = gearMetal(spec.finish);
    const ghost = xray(tint);
    const half = spec.width / 2;
    const root = rootRadius(spec);
    const chamfer = 0.16 * spec.module;
    // A whisper of backlash, as any real pair needs, so flanks never flicker through each other.
    const outline = gearOutline(spec, 0.04 * spec.module);
    const isWheel = root > 45;
    const rimInner = root - 5;
    const hub = BORE + 8;

    const group = new Group();
    const teeth = solid(
      extrude(outline, isWheel ? [circle(rimInner)] : [], -half, half, chamfer),
      metal.material,
    );
    group.add(teeth);

    let body: Mesh | null = null;
    let bodySmear: Mesh | null = null;
    const windows = root > 90 ? 8 : 6;
    const smear = motionSmear(spec.finish);
    if (isWheel) {
      const web = half * 0.42;
      const cut = spokeWindows(hub + 5, rimInner - 3.5, windows, root > 90 ? 8 : 6.5, 0);
      body = solid(extrude(circle(rimInner + 0.5), cut, -web, web, 0.6), metal.material);
      const boss = solid(extrude(circle(hub), [], -half * 1.02, half * 1.02, 1), metal.material);
      body.add(boss);
      bodySmear = new Mesh(extrude(circle(rimInner), [circle(hub)], -web, web, 0.4), smear);
      bodySmear.visible = false;
      group.add(body, bodySmear);
    }

    const teethSmear = new Group();
    teethSmear.add(
      solid(extrude(circle(root), isWheel ? [circle(rimInner)] : [], -half, half, chamfer), metal.material),
    );
    teethSmear.add(new Mesh(extrude(circle(tipRadius(spec)), [circle(root)], -half, half, chamfer), smear));
    teethSmear.visible = false;
    group.add(teethSmear);

    const pitchLine = ink(tint);
    const rp = pitchRadius(spec);
    const line = new Mesh(new RingGeometry(rp - 0.32, rp + 0.32, 192), pitchLine.material);
    line.position.z = half + 0.3;
    // One mark on each wheel, so its rotation is easy to follow.
    const index = new Mesh(new PlaneGeometry(isWheel ? 7 : 4, 1), pitchLine.material);
    index.position.set((isWheel ? rimInner : rp * 0.72) + (isWheel ? 1 : 0), 0, half + 0.3);
    group.add(line, index);

    const pick = new Mesh(
      new CylinderGeometry(tipRadius(spec), tipRadius(spec), spec.width, 48).rotateX(Math.PI / 2),
    );
    pick.visible = false;
    pick.userData.partId = spec.id;
    this.hitboxes.push(pick);
    group.add(pick);
    return { spec, group, teeth, body, teethSmear, bodySmear, windows, metal, xray: ghost, pitchLine };
  }

  private buildContact(mesh: GearMesh): ContactView {
    const from = this.train.shaft(mesh.driver.shaftId).spec;
    const tint = energyColor(energyLevel(this.train, mesh.driven.shaftId));
    const group = new Group();
    group.position.set(from.x, from.y, 0);
    const contact = ink(INK, true).material;
    const dots = Array.from({ length: MAX_CONTACTS }, () => {
      const dot = new Mesh(new CircleGeometry(1.5, 32), contact);
      dot.renderOrder = 11;
      return dot;
    });

    // The line of action: every contact between these two gears happens somewhere along it.
    const sense = this.train.shaft(from.id).ratio > 0 ? 1 : -1;
    const rp = pitchRadius(mesh.driver);
    const line = new Mesh(new PlaneGeometry(34, 0.5), ink(tint, true).material);
    line.renderOrder = 10;
    line.position.set(rp * Math.cos(mesh.direction), rp * Math.sin(mesh.direction), 0);
    line.rotation.z = mesh.direction + sense * (Math.PI / 2 - mesh.driver.pressureAngle);
    group.add(line, ...dots);
    return { mesh, group, dots };
  }

  private addHitbox(id: string, radius: number, z0: number, z1: number, parent: Group) {
    const box = new Mesh(rod(radius, z0, z1, 32));
    box.visible = false;
    box.userData.partId = id;
    this.hitboxes.push(box);
    parent.add(box);
  }

  /** Where the number of a part sits, in world space. */
  anchor(id: string, out: Vector3): Vector3 {
    if (id === MOTOR) out.set(0, 25, 63).applyMatrix4(this.motor.group.matrixWorld);
    else if (id === BRAKE) out.set(-26, -26, 5).applyMatrix4(this.brake.calipers.matrixWorld);
    else {
      const gear = this.shafts.flatMap((s) => s.gears).find((g) => g.spec.id === id);
      const spec = gear?.spec;
      if (!gear || !spec) return out;
      const { x, y } = this.train.shaft(spec.shaftId).spec;
      // Wheels carry their number near the top of the rim, pinions on the lower half of the face.
      const drop = rootRadius(spec) > 45 ? pitchRadius(spec) - 12 : -pitchRadius(spec) + 6;
      out.set(x, y + drop, gear.group.position.z + spec.width / 2).applyMatrix4(this.root.matrixWorld);
    }
    return out;
  }

  pick(raycaster: Raycaster): string | null {
    return (raycaster.intersectObjects(this.hitboxes, false)[0]?.object.userData.partId as string) ?? null;
  }

  /** Middle of the machine from back plate to brake, in world units. */
  middle(explode: number): number {
    const spread = explode * EXPLODED_GAP;
    return (this.layers * (LAYER_PITCH + spread) + 14 + spread * 0.3) * 0.5 * MM;
  }

  update(frame: Frame) {
    if (frame.look !== this.look) this.applyLook(frame.look);
    const spread = frame.explode * EXPLODED_GAP;
    const layerZ = (layer: number) => layer * (LAYER_PITCH + spread);
    const backZ = -21 - spread;
    const frontZ = layerZ(this.layers) + 20 + spread * 0.8;
    const brakeZ = frontZ + 15 + spread * 0.5;
    const motorZ = 13 + spread;
    const { machine } = this.train;

    this.back.position.z = backZ;
    this.front.position.z = frontZ;
    this.motor.group.position.z = motorZ;
    this.brake.calipers.position.z = brakeZ;
    this.brake.disc.position.z = brakeZ;
    for (const j of this.jewels) j.group.position.z = j.front ? frontZ + 2.8 : backZ + 4.4;
    for (const p of this.pillars) {
      p.position.z = backZ;
      p.scale.z = frontZ - backZ;
    }

    const isGear = frame.selected !== null && frame.selected !== MOTOR && frame.selected !== BRAKE;
    frameFade.value += ((isGear ? 1 : 0) - frameFade.value) * 0.18;
    this.frameXray.strength.value = isGear ? 0.35 : 0.7;

    for (const s of this.shafts) {
      const { ratio, phase } = s.node;
      const angle = (phase + frame.angle * ratio) % TAU;
      const moved = Math.abs(frame.delta * ratio);
      s.spin.rotation.z = angle;
      if (s.node.spec.id === machine.motor.shaftId) this.motor.rotor.rotation.z = angle;
      s.bar.position.z = backZ;
      const end = s.node.spec.id === machine.brake.shaftId ? brakeZ + 9 : frontZ + 5;
      s.bar.scale.z = end - backZ;

      for (const g of s.gears) {
        const selected = g.spec.id === frame.selected;
        const background = frame.selected !== null && !selected;
        g.group.position.z = layerZ(g.spec.layer);
        g.metal.fade.value += ((background ? 1 : 0) - g.metal.fade.value) * 0.18;
        g.xray.strength.value = selected ? 1.5 : background ? 0.35 : 1;
        g.pitchLine.opacity.value = selected ? 1 : !frame.annotations ? 0 : background ? 0.25 : 0.9;

        const smearTeeth = (moved * g.spec.teeth) / TAU > ALIASING_LIMIT;
        const smearBody = (moved * g.windows) / TAU > ALIASING_LIMIT;
        g.teeth.visible = !smearTeeth;
        g.teethSmear.visible = smearTeeth;
        if (g.body && g.bodySmear) {
          g.body.visible = !smearBody;
          g.bodySmear.visible = smearBody;
        }
      }
    }

    for (const c of this.contacts) {
      const { driver, driven, direction } = c.mesh;
      const node = this.train.shaft(driver.shaftId);
      c.group.visible = frame.annotations;
      c.group.position.z = layerZ(driver.layer) + Math.min(driver.width, driven.width) / 2 + 0.6;
      const angle = node.phase + frame.angle * node.ratio;
      const points = contactPoints(driver, angle, driven, direction, node.ratio > 0 ? 1 : -1);
      c.dots.forEach((dot, i) => {
        const p = points[i];
        dot.visible = p !== undefined;
        if (p) dot.position.set(p[0], p[1], 0);
      });
    }
  }

  private applyLook(look: Look) {
    this.look = look;
    const ghosted = look === 'xray';
    for (const p of this.frameParts) p.mesh.material = ghosted ? this.frameXray.material : p.metal;
    for (const { gears } of this.shafts) {
      for (const g of gears) {
        const material = ghosted ? g.xray.material : g.metal.material;
        g.teeth.material = material;
        g.body?.traverse((o) => {
          (o as Mesh).material = material;
        });
      }
    }
  }
}

import {
  CircleGeometry,
  Color,
  Group,
  type Material,
  Mesh,
  PlaneGeometry,
  type Raycaster,
  type Vector3,
} from 'three/webgpu';
import type { Drivetrain, Mesh as GearMesh, ShaftNode } from '../engine/drivetrain';
import { pitchRadius, rootRadius, tipRadius } from '../engine/gear';
import {
  BRAKE_RADIUS,
  boundsOf,
  MOTOR_RADIUS,
  mountingSides,
  pillarsOf,
  ringOuterRadius,
  shaftRadius,
  shaftSpan,
  topLayer,
} from '../engine/layout';
import { BRAKE, type GearSpec, hasBrake, MOTOR, type PlanetarySpec, type Side } from '../engine/machine';
import { contactPoints } from '../engine/meshing';
import type { Look } from '../state/store';
import { energyColor, energyLevel } from './energyColor';
import { GearModel } from './GearModel';
import { brakeUnit, framePlate, jewel, motorBody, rod, solid } from './hardware';
import { frameFade, frameMetal, ink, xray } from './materials';
import { PlanetaryModel } from './PlanetaryModel';
import { FLOOR_Y } from './studio';
import { type Frame, MM, recede, type View } from './View';

const TAU = Math.PI * 2;
const LAYER_PITCH = 26;
const EXPLODED_GAP = 58;
/** Air between the lowest part and the plinth, mm. */
const GROUND_GAP = 40;
const MAX_CONTACTS = 3;
const INK = new Color('#3a2c22');

interface Depths {
  back: number;
  front: number;
  layer: (n: number) => number;
}

interface ShaftView {
  node: ShaftNode;
  spin: Group;
  bar: Mesh;
  gears: { spec: GearSpec; model: GearModel }[];
}

interface ContactView {
  mesh: GearMesh;
  group: Group;
  dots: Mesh[];
}

/** Parts that outlive a change to the machine, so an edit rebuilds only what it touched. */
export class PartsBin {
  readonly motor = motorBody();
  readonly brake = brakeUnit();
  private gears = new Map<string, { key: string; model: GearModel }>();

  gear(spec: GearSpec, bore: number, tint: Color): GearModel {
    const key = [spec.teeth, spec.module, spec.width, spec.finish, bore.toFixed(2)].join(' ');
    const known = this.gears.get(spec.id);
    if (known?.key === key) {
      known.model.setTint(tint);
      return known.model;
    }
    const model = new GearModel({ ...spec, bore }, spec.finish, tint);
    this.gears.set(spec.id, { key, model });
    return model;
  }

  keepOnly(ids: Set<string>) {
    for (const id of this.gears.keys()) if (!ids.has(id)) this.gears.delete(id);
  }
}

const frameXray = xray(new Color('#6a5b4d'));

/** Everything that is drawn for one machine. It reads the drivetrain and never changes it. */
export class MachineView implements View {
  readonly round = false;
  readonly root = new Group();
  /** Where the root belongs, so that the machine stands centred on the plinth. */
  readonly home: { x: number; y: number };
  /** Overall size, mm. */
  readonly size: { width: number; height: number };

  private readonly shafts: ShaftView[];
  private readonly contacts: ContactView[];
  private readonly planetaries: { spec: PlanetarySpec; model: PlanetaryModel }[];
  private readonly sides: { motor: Side; brake: Side };
  private readonly frame = new Group();
  private readonly back: Group;
  private readonly front: Group;
  private readonly jewels: { group: Group; front: boolean }[] = [];
  private readonly posts: { mesh: Mesh; to: number | 'front' }[] = [];
  private readonly brakeDisc = new Group();
  private readonly hitboxes: Mesh[] = [];
  /** Every frame part with its own metal, to put back after the x-ray look. */
  private readonly frameParts: { mesh: Mesh; metal: Material }[] = [];

  constructor(
    private readonly train: Drivetrain,
    private readonly bin: PartsBin,
    look: Look,
  ) {
    const { machine } = train;
    const box = boundsOf(machine);
    this.size = { width: box.right - box.left, height: box.top - box.bottom };
    this.home = { x: (-(box.left + box.right) / 2) * MM, y: FLOOR_Y + (GROUND_GAP - box.bottom) * MM };
    this.root.scale.setScalar(MM);
    this.sides = mountingSides(machine);
    bin.keepOnly(new Set(machine.gears.map((g) => g.id)));

    this.shafts = train.shafts.map((node) => this.buildShaft(node));
    this.contacts = train.meshes.map((mesh) => this.buildContact(mesh));
    this.planetaries = machine.planetaries.map((p) => this.buildPlanetary(p));

    const plate = frameMetal('#d3cdc4', 0.42, 0.7);
    const steel = frameMetal('#b8b2aa', 0.3);
    const axes = machine.shafts.filter(
      (s, i) => machine.shafts.findIndex((o) => Math.hypot(o.x - s.x, o.y - s.y) < 0.01) === i,
    );
    const pillars = pillarsOf(machine);
    const hoops = machine.planetaries.map((p) => ({
      ...train.shaft(p.sunShaftId).spec,
      radius: ringOuterRadius(p),
    }));
    this.back = framePlate({ axes, pillars, hoops }, 6.5, 13, -4, 4, plate);
    this.front = framePlate({ axes, pillars, hoops: [] }, 3.6, 10.5, -2.4, 2.4, plate);
    this.addFeet(axes, plate);

    for (const p of pillars) {
      const mesh = solid(rod(3, 0, 1), steel);
      mesh.position.set(p.x, p.y, 0);
      this.posts.push({ mesh, to: 'front' });
    }
    machine.planetaries.forEach((p, i) => {
      const hoop = hoops[i];
      if (!hoop) return;
      for (let k = 0; k < 3; k++) {
        const a = Math.PI / 2 + (k * TAU) / 3;
        const mesh = solid(rod(2.4, 0, 1), steel);
        mesh.position.set(
          hoop.x + (hoop.radius - 3.2) * Math.cos(a),
          hoop.y + (hoop.radius - 3.2) * Math.sin(a),
          0,
        );
        this.posts.push({ mesh, to: p.layer });
      }
    });
    for (const s of machine.shafts) {
      const span = shaftSpan(machine, s.id);
      for (const front of [true, false]) {
        if (front ? span.to !== Number.POSITIVE_INFINITY : span.from !== Number.NEGATIVE_INFINITY) continue;
        const group = jewel(shaftRadius(machine, s.id));
        group.position.set(s.x, s.y, 0);
        this.jewels.push({ group, front });
      }
    }

    const { motor, brake } = bin;
    const m = train.shaft(machine.motor.shaftId).spec;
    const b = train.shaft(machine.brake.shaftId).spec;
    motor.group.position.set(m.x, m.y, 0);
    motor.group.rotation.y = this.sides.motor === 'front' ? 0 : Math.PI;
    brake.calipers.position.set(b.x, b.y, 0);
    brake.calipers.rotation.y = this.sides.brake === 'front' ? 0 : Math.PI;
    this.brakeDisc.add(brake.disc);
    this.brakeDisc.position.set(b.x, b.y, 0);
    this.brakeDisc.rotation.y = brake.calipers.rotation.y;
    this.addHitbox(MOTOR, MOTOR_RADIUS, 62, m.x, m.y);
    brake.calipers.visible = this.brakeDisc.visible = hasBrake(machine);
    if (hasBrake(machine)) this.addHitbox(BRAKE, BRAKE_RADIUS - 4, 16, b.x, b.y);

    this.frame.add(
      this.back,
      this.front,
      motor.group,
      brake.calipers,
      this.brakeDisc,
      ...this.posts.map((p) => p.mesh),
      ...this.jewels.map((j) => j.group),
      ...this.shafts.map((s) => s.bar),
    );
    this.root.add(
      this.frame,
      ...this.shafts.map((s) => s.spin),
      ...this.contacts.map((c) => c.group),
      ...this.planetaries.map((p) => p.model.group),
      ...this.hitboxes,
    );
    this.frame.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      // Motor and brake come from the bin and may still wear the look of the previous view.
      o.userData.metal ??= o.material;
      this.frameParts.push({ mesh: o, metal: o.userData.metal as Material });
    });
    this.setLook(look);
  }

  private addFeet(axes: { x: number; y: number }[], material: Material) {
    const floor = (FLOOR_Y - this.home.y) / MM;
    const byX = [...axes].sort((a, b) => a.x - b.x);
    const ends = [byX[Math.min(1, byX.length - 2)] ?? byX[0], byX.at(-1)];
    // A single post under a small machine, two under a wide one.
    const wide = ends[0] && ends[1] && ends[1].x - ends[0].x > 60;
    for (const p of wide ? ends : [byX[Math.floor(byX.length / 2)]]) {
      if (!p) continue;
      const leg = solid(rod(6, 0, p.y - floor).rotateX(-Math.PI / 2), material);
      const foot = solid(rod(30, 0, 5).rotateX(-Math.PI / 2), material);
      leg.position.set(p.x, floor, 0);
      foot.position.set(p.x, floor, 0);
      this.back.add(leg, foot);
    }
  }

  private addHitbox(id: string, radius: number, depth: number, x: number, y: number) {
    const box = new Mesh(rod(radius, -depth / 2, depth / 2, 32));
    box.visible = false;
    box.userData.partId = id;
    box.position.set(x, y, 0);
    this.hitboxes.push(box);
  }

  private tint(shaftId: string) {
    return energyColor(energyLevel(this.train, shaftId));
  }

  private buildShaft(node: ShaftNode): ShaftView {
    const { machine } = this.train;
    const { x, y, id } = node.spec;
    const radius = shaftRadius(machine, id);
    const spin = new Group();
    spin.position.set(x, y, 0);
    const bar = solid(rod(radius, 0, 1, 40), frameMetal('#b8b2aa', 0.28));
    bar.position.set(x, y, 0);
    const gears = node.gears.map((spec) => {
      this.addHitbox(spec.id, tipRadius(spec), spec.width, x, y);
      return { spec, model: this.bin.gear(spec, radius, this.tint(id)) };
    });
    for (const g of gears) spin.add(g.model.group);
    return { node, spin, bar, gears };
  }

  private buildPlanetary(spec: PlanetarySpec) {
    const input = this.train.shaft(spec.sunShaftId);
    const output = this.train.shaft(spec.carrierShaftId);
    const bore = shaftRadius(this.train.machine, spec.sunShaftId);
    const model = new PlanetaryModel(
      spec,
      input,
      output,
      bore,
      this.tint(spec.sunShaftId),
      this.tint(spec.carrierShaftId),
    );
    const { x, y } = input.spec;
    model.group.position.set(x, y, 0);
    this.addHitbox(spec.id, ringOuterRadius(spec), spec.width, x, y);
    return { spec, model };
  }

  private buildContact(mesh: GearMesh): ContactView {
    const from = this.train.shaft(mesh.driver.shaftId);
    const group = new Group();
    group.position.set(from.spec.x, from.spec.y, 0);
    const contact = ink(INK, true).material;
    const size = Math.min(1.5, mesh.driver.module);
    const dots = Array.from({ length: MAX_CONTACTS }, () => {
      const dot = new Mesh(new CircleGeometry(size, 32), contact);
      dot.renderOrder = 11;
      return dot;
    });

    // The line of action: every contact between these two gears happens somewhere along it.
    const sense = from.ratio > 0 ? 1 : -1;
    const rp = pitchRadius(mesh.driver);
    const line = new Mesh(
      new PlaneGeometry(22 * size, 0.33 * size),
      ink(this.tint(mesh.driven.shaftId), true).material,
    );
    line.renderOrder = 10;
    line.position.set(rp * Math.cos(mesh.direction), rp * Math.sin(mesh.direction), 0);
    line.rotation.z = mesh.direction + sense * (Math.PI / 2 - mesh.driver.pressureAngle);
    group.add(line, ...dots);
    return { mesh, group, dots };
  }

  pick(raycaster: Raycaster): string | null {
    return (raycaster.intersectObjects(this.hitboxes, false)[0]?.object.userData.partId as string) ?? null;
  }

  private hitbox(id: string) {
    return this.hitboxes.find((h) => h.userData.partId === id);
  }

  /** Depth of a part along the axes, in world space. */
  depthOf(id: string): number {
    return (this.hitbox(id)?.position.z ?? 0) * MM;
  }

  layerDepth(layer: number, explode: number): number {
    return this.depths(explode).layer(layer) * MM;
  }

  /** Where the number of a part sits, in world space. */
  anchor(id: string, out: Vector3): Vector3 {
    const box = this.hitbox(id);
    if (!box) return out;
    const { x, y, z } = box.position;
    const { machine } = this.train;
    const gear = machine.gears.find((g) => g.id === id);
    const planetary = machine.planetaries.find((p) => p.id === id);
    if (id === MOTOR) out.set(x, y + 25, z + 31);
    else if (id === BRAKE) out.set(x - 26, y - 26, z + 8);
    else if (planetary) out.set(x, y + ringOuterRadius(planetary) - 5, z + planetary.width / 2);
    else if (gear) {
      // Wheels carry their number near the top of the rim, pinions on the lower half of the face.
      const rp = pitchRadius(gear);
      const drop = rootRadius(gear) > 30 ? rp - Math.min(12, rp * 0.2) : -rp * 0.72;
      out.set(x, y + drop, z + gear.width / 2);
    }
    return out.applyMatrix4(this.root.matrixWorld);
  }

  private depths(explode: number): Depths {
    const spread = explode * EXPLODED_GAP;
    const layer = (n: number) => n * (LAYER_PITCH + spread);
    return { back: -21 - spread, front: layer(topLayer(this.train.machine)) + 20 + spread * 0.8, layer };
  }

  focus(id: string, out: Vector3): number {
    const box = this.hitbox(id);
    if (!box) return 1;
    out.copy(box.position).applyMatrix4(this.root.matrixWorld);
    const { machine } = this.train;
    const gear = machine.gears.find((g) => g.id === id);
    const planetary = machine.planetaries.find((p) => p.id === id);
    const radius = gear
      ? tipRadius(gear)
      : planetary
        ? ringOuterRadius(planetary)
        : id === MOTOR
          ? MOTOR_RADIUS
          : BRAKE_RADIUS;
    return radius * MM;
  }

  middle(explode: number): number {
    const { back, front } = this.depths(explode);
    return ((back + front) / 2 + (this.sides.brake === 'front' ? 10 : 0)) * MM;
  }

  reach(explode: number) {
    const { back, front } = this.depths(explode);
    const spread = explode * EXPLODED_GAP * 0.5;
    const outside = (side: Side) => {
      const motor = this.sides.motor === side ? 72 : 0;
      const brake = hasBrake(this.train.machine) && this.sides.brake === side ? 28 : 0;
      return Math.max(motor, brake, 4) + spread;
    };
    return { back: (back - outside('back')) * MM, front: (front + outside('front')) * MM };
  }

  update(frame: Frame) {
    const { machine } = this.train;
    const depths = this.depths(frame.explode);
    const { back, front } = depths;
    const spread = frame.explode * EXPLODED_GAP;
    const { motor, brake } = this.bin;

    const selectedInside = frame.selected !== null && frame.selected !== MOTOR && frame.selected !== BRAKE;
    frameFade.value += ((selectedInside ? recede(frame, false) : 0) - frameFade.value) * 0.18;
    frameXray.strength.value = selectedInside ? 0.35 : 0.7;
    // The frame is cut to fit once a drag ends; until then it would only be in the way.
    const dragging = frame.drag !== null;
    for (const o of [this.back, this.front, ...this.posts.map((p) => p.mesh)]) o.visible = !dragging;

    this.back.position.z = back;
    this.front.position.z = front;
    for (const j of this.jewels) {
      j.group.visible = !dragging;
      j.group.position.z = j.front ? front + 2.8 : back + 4.4;
    }
    for (const p of this.posts) {
      p.mesh.position.z = back;
      p.mesh.scale.z = (p.to === 'front' ? front : depths.layer(p.to)) - back;
    }

    const outside = (side: Side, gap: number) =>
      side === 'front' ? front + gap + spread * 0.5 : back - gap - spread * 0.5;
    const motorZ = outside(this.sides.motor, 4);
    const brakeZ = outside(this.sides.brake, 14);
    motor.group.position.z = motorZ;
    brake.calipers.position.z = brakeZ;
    this.brakeDisc.position.z = brakeZ;
    const outward = (side: Side) => (side === 'front' ? 1 : -1);

    const shift = (id: string) => (frame.drag?.shafts.has(id) ? frame.drag : { dx: 0, dy: 0 });
    for (const s of this.shafts) {
      const { ratio, phase, spec } = s.node;
      const { dx, dy } = shift(spec.id);
      const x = spec.x + dx;
      const y = spec.y + dy;
      const angle = (phase + frame.angle * ratio) % TAU;
      s.spin.position.set(x, y, 0);
      s.spin.rotation.z = angle;

      const span = shaftSpan(machine, spec.id);
      let z0 = span.from === Number.NEGATIVE_INFINITY ? back - 4 : depths.layer(span.from) + 9;
      let z1 = span.to === Number.POSITIVE_INFINITY ? front + 5 : depths.layer(span.to) + 8;
      if (spec.id === machine.motor.shaftId) {
        motor.group.position.set(x, y, motorZ);
        motor.rotor.rotation.z = angle * outward(this.sides.motor);
        if (this.sides.motor === 'front') z1 = motorZ + 58;
        else z0 = motorZ - 58;
      }
      if (spec.id === machine.brake.shaftId) {
        brake.calipers.position.set(x, y, brakeZ);
        this.brakeDisc.position.set(x, y, brakeZ);
        brake.disc.rotation.z = angle * outward(this.sides.brake);
        if (this.sides.brake === 'front') z1 = Math.max(z1, brakeZ + 8);
        else z0 = Math.min(z0, brakeZ - 8);
      }
      s.bar.position.set(x, y, z0);
      s.bar.scale.z = z1 - z0;

      for (const { spec: gear, model } of s.gears) {
        const z = depths.layer(gear.layer);
        model.group.position.z = z;
        this.hitbox(gear.id)?.position.set(x, y, z);
        model.update({
          moved: Math.abs(frame.delta * ratio),
          selected: gear.id === frame.selected,
          background: recede(frame, gear.id === frame.selected),
          annotated: frame.annotations,
          fault: frame.faults.has(gear.id),
        });
      }
    }
    this.hitbox(MOTOR)
      ?.position.copy(motor.group.position)
      .setZ(motorZ + 31 * outward(this.sides.motor));
    this.hitbox(BRAKE)?.position.copy(brake.calipers.position);

    for (const { spec, model } of this.planetaries) {
      const { x, y } = this.train.shaft(spec.sunShaftId).spec;
      const { dx, dy } = shift(spec.sunShaftId);
      const z = depths.layer(spec.layer);
      model.group.position.set(x + dx, y + dy, z);
      this.hitbox(spec.id)?.position.set(x + dx, y + dy, z);
      model.update(frame.angle, {
        moved: Math.abs(frame.delta),
        selected: spec.id === frame.selected,
        background: recede(frame, spec.id === frame.selected),
        annotated: frame.annotations,
        fault: frame.faults.has(spec.id),
      });
    }

    for (const c of this.contacts) {
      const { driver, driven, direction } = c.mesh;
      const node = this.train.shaft(driver.shaftId);
      c.group.visible = frame.annotations && !dragging;
      if (!c.group.visible) continue;
      c.group.position.z = depths.layer(driver.layer) + Math.min(driver.width, driven.width) / 2 + 0.6;
      const angle = node.phase + frame.angle * node.ratio;
      const points = contactPoints(driver, angle, driven, direction, node.ratio > 0 ? 1 : -1);
      c.dots.forEach((dot, i) => {
        const p = points[i];
        dot.visible = p !== undefined;
        if (p) dot.position.set(p[0], p[1], 0);
      });
    }
  }

  setLook(look: Look) {
    for (const p of this.frameParts) p.mesh.material = look === 'xray' ? frameXray.material : p.metal;
    for (const { gears } of this.shafts) for (const g of gears) g.model.setLook(look);
    for (const p of this.planetaries) p.model.setLook(look);
  }

  /** Frees what only this view used. Gears, motor and brake go back to the parts bin. */
  dispose() {
    this.root.removeFromParent();
    const { motor, brake } = this.bin;
    motor.group.removeFromParent();
    brake.calipers.removeFromParent();
    brake.disc.removeFromParent();
    for (const s of this.shafts) for (const g of s.gears) g.model.group.removeFromParent();
    for (const p of this.planetaries) p.model.dispose();
    for (const part of [this.frame, ...this.contacts.map((c) => c.group), ...this.hitboxes]) {
      part.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
    }
  }
}

import {
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  type Object3D,
  PlaneGeometry,
  type Raycaster,
  RingGeometry,
  Sprite,
} from 'three/webgpu';
import type { Drivetrain, Mesh as GearMesh, ShaftNode } from '../engine/drivetrain';
import { gearOutline, pitchRadius, rootRadius, tipRadius } from '../engine/gear';
import type { GearSpec } from '../engine/machine';
import { contactPoints } from '../engine/meshing';
import type { Look } from '../state/store';
import { energyColor, energyLevel } from './energyColor';
import { brakeUnit, framePlate, jewel, motorBody, rod, solid } from './hardware';
import {
  beamLine,
  glow,
  hologram,
  motionSmear,
  pitchRing,
  plainMetal,
  sapphire,
  turnedMetal,
} from './materials';
import { circle, extrude, spokeWindows } from './solids';
import { FLOOR_Y } from './studio';

const TAU = Math.PI * 2;
export const MM = 0.01;
const LAYER_PITCH = 26;
const EXPLODED_GAP = 58;
const BORE = 5;
const GLOWS_PER_MESH = 3;
/** Past this many teeth or spokes per frame the eye sees them run backwards, so draw a smear. */
const ALIASING_LIMIT = 0.42;

interface GearView {
  spec: GearSpec;
  group: Group;
  teeth: Mesh;
  body: Mesh | null;
  teethSmear: Group;
  bodySmear: Mesh | null;
  windows: number;
  pick: Mesh;
  metal: ReturnType<typeof turnedMetal>;
  holo: ReturnType<typeof hologram>;
  ring: ReturnType<typeof pitchRing>;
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
  sprites: Sprite[];
  glow: ReturnType<typeof glow>;
}

export interface Frame {
  /** Total rotation of the motor shaft as drawn, radians. */
  angle: number;
  /** How far it turned since the last frame. */
  delta: number;
  explode: number;
  look: Look;
  overlay: boolean;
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
  private readonly glass = sapphire();
  private look: Look = 'metal';
  /** Metal of every frame part, with the hologram that stands in for it. */
  private readonly swaps: { mesh: Mesh; metal: Material; holo: Material }[] = [];

  constructor(private readonly train: Drivetrain) {
    const { machine } = train;
    this.layers = Math.max(...machine.gears.map((g) => g.layer));
    this.root.scale.setScalar(MM);

    this.shafts = train.shafts.map((node) => this.buildShaft(node));
    this.contacts = train.meshes.map((mesh) => this.buildContact(mesh));

    this.motor = motorBody(energyColor(0));
    const m = train.shaft(machine.motor.shaftId).spec;
    this.motor.group.position.set(m.x, m.y, 0);

    this.brake = brakeUnit(energyColor(1));
    const b = train.shaft(machine.brake.shaftId).spec;
    this.brake.calipers.position.set(b.x, b.y, 0);
    this.shafts.find((s) => s.node.spec === b)?.spin.add(this.brake.disc);

    const dark = plainMetal('#525c64', 0.3);
    this.back = framePlate(machine, 9, 15, -5, 5, dark);
    this.front = framePlate(machine, 8, 14, -3, 3, this.glass);
    this.front.traverse((o) => {
      o.castShadow = false;
    });
    this.addFeet(dark);
    this.pillars = machine.pillars.map((p) => {
      const pillar = solid(rod(4, 0, 1), plainMetal('#d9dfe3', 0.18));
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
    const ghost = hologram(energyColor(0));
    // The motor alone stacks dozens of surfaces, so each one has to stay faint.
    ghost.strength.value = 0.32;
    const frameHolo = ghost.material;
    this.root.traverse((o) => {
      if (o instanceof Mesh && o.castShadow && !own.has(o)) {
        this.swaps.push({ mesh: o, metal: o.material as Material, holo: frameHolo });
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
    const bar = solid(rod(BORE, 0, 1, 40), plainMetal('#e3e8eb', 0.14));
    spin.add(bar);
    const gears = node.gears.map((g) => this.buildGear(g));
    spin.add(...gears.map((g) => g.group));
    return { node, spin, bar, gears };
  }

  private buildGear(spec: GearSpec): GearView {
    const tint = energyColor(energyLevel(this.train, spec.shaftId));
    const metal = turnedMetal(spec.finish);
    metal.tint.value.copy(tint);
    const holo = hologram(tint);
    const half = spec.width / 2;
    const root = rootRadius(spec);
    const chamfer = 0.16 * spec.module;
    // A whisper of backlash, as any real pair needs, so flanks never flicker through each other.
    const outline = gearOutline(spec, 0.04 * spec.module);
    const isWheel = root > 45;
    const rimInner = root - 2.4 * spec.module;
    const hub = BORE + 9;

    const group = new Group();
    const teeth = solid(
      extrude(outline, isWheel ? [circle(rimInner)] : [], -half, half, chamfer),
      metal.material,
    );
    group.add(teeth);

    let body: Mesh | null = null;
    let bodySmear: Mesh | null = null;
    const windows = root > 90 ? 7 : 5;
    const smear = motionSmear(spec.finish);
    if (isWheel) {
      const web = half * 0.42;
      const cut = spokeWindows(hub + 5, rimInner - 5, windows, spec.module * 4, root > 90 ? 0.34 : 0.26);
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

    const ring = pitchRing(spec.teeth, tint);
    const rp = pitchRadius(spec);
    const band = 0.13 * spec.module;
    const pitchLine = new Mesh(new RingGeometry(rp - band, rp + band, spec.teeth * 6), ring.material);
    pitchLine.position.z = half + 0.25;
    group.add(pitchLine);

    const pick = new Mesh(
      new CylinderGeometry(tipRadius(spec), tipRadius(spec), spec.width, 48).rotateX(Math.PI / 2),
    );
    pick.visible = false;
    pick.userData.gearId = spec.id;
    group.add(pick);
    return { spec, group, teeth, body, teethSmear, bodySmear, windows, pick, metal, holo, ring };
  }

  private buildContact(mesh: GearMesh): ContactView {
    const from = this.train.shaft(mesh.driver.shaftId).spec;
    const tint = energyColor(energyLevel(this.train, mesh.driven.shaftId));
    const group = new Group();
    group.position.set(from.x, from.y, 0);
    const spark = glow(tint);
    const sprites = Array.from({ length: GLOWS_PER_MESH }, () => {
      const sprite = new Sprite(spark.material);
      sprite.scale.setScalar(7 * mesh.driver.module);
      sprite.renderOrder = 10;
      return sprite;
    });
    group.add(...sprites);

    // The line of action: every contact between these two gears happens somewhere along it.
    const sense = this.train.shaft(from.id).ratio > 0 ? 1 : -1;
    const along = mesh.direction + sense * (Math.PI / 2 - mesh.driver.pressureAngle);
    const rp = pitchRadius(mesh.driver);
    const beam = beamLine(tint);
    const line = new Mesh(
      new PlaneGeometry(26 * mesh.driver.module, 0.18 * mesh.driver.module),
      beam.material,
    );
    line.position.set(rp * Math.cos(mesh.direction), rp * Math.sin(mesh.direction), 0);
    line.rotation.z = along;
    group.add(line);
    return { mesh, group, sprites, glow: spark };
  }

  pick(raycaster: Raycaster): string | null {
    const targets = this.shafts.flatMap((s) => s.gears.map((g) => g.pick));
    return (raycaster.intersectObjects(targets, false)[0]?.object.userData.gearId as string) ?? null;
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
    const { machine, readings } = this.train;

    this.back.position.z = backZ;
    this.front.position.z = frontZ;
    this.motor.group.position.z = motorZ;
    this.brake.calipers.position.z = brakeZ;
    this.brake.disc.position.z = brakeZ;
    for (const j of this.jewels) j.group.position.z = j.front ? frontZ + 3.4 : backZ + 5.4;
    for (const p of this.pillars) {
      p.position.z = backZ;
      p.scale.z = frontZ - backZ;
    }

    const peak = (machine.motor.stallTorque * machine.motor.noLoadRpm * Math.PI) / 30 / 4;
    const powerOf = (id: string) => Math.min(1, Math.max(0, (readings.get(id)?.power ?? 0) / peak));
    this.motor.coils.value = 0.08 + 1.1 * powerOf(machine.motor.shaftId);
    this.brake.heat.value = 0.75 * powerOf(machine.brake.shaftId) ** 1.4;

    for (const s of this.shafts) {
      const { ratio, phase } = s.node;
      const angle = (phase + frame.angle * ratio) % TAU;
      const moved = Math.abs(frame.delta * ratio);
      s.spin.rotation.z = angle;
      if (s.node.spec.id === machine.motor.shaftId) this.motor.rotor.rotation.z = angle;
      s.bar.position.z = backZ;
      const end = s.node.spec.id === machine.brake.shaftId ? brakeZ + 9 : frontZ + 5;
      s.bar.scale.z = end - backZ;

      const power = powerOf(s.node.spec.id);
      for (const g of s.gears) {
        const selected = g.spec.id === frame.selected;
        const dimmed = frame.selected !== null && !selected;
        g.group.position.z = layerZ(g.spec.layer);
        g.metal.highlight.value = selected ? 1.5 : 0;
        g.holo.strength.value = selected ? 2.2 : dimmed ? 0.6 : 1;
        const show = frame.overlay || selected;
        g.ring.strength.value = show ? (selected ? 2.4 : dimmed ? 0.25 : 0.35 + 0.9 * power) : 0;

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
      c.group.visible = frame.overlay;
      c.group.position.z = layerZ(driver.layer) + Math.min(driver.width, driven.width) / 2 + 0.6;
      c.glow.strength.value = 0.15 + 1.1 * powerOf(driven.shaftId);
      const angle = node.phase + frame.angle * node.ratio;
      const points = contactPoints(driver, angle, driven, direction, node.ratio > 0 ? 1 : -1);
      c.sprites.forEach((sprite, i) => {
        const p = points[i];
        sprite.visible = p !== undefined;
        if (p) sprite.position.set(p[0], p[1], 0);
      });
    }
  }

  private applyLook(look: Look) {
    this.look = look;
    const holo = look === 'hologram';
    for (const s of this.swaps) s.mesh.material = holo ? s.holo : s.metal;
    for (const { gears } of this.shafts) {
      for (const g of gears) {
        const material = holo ? g.holo.material : g.metal.material;
        g.teeth.material = material;
        g.body?.traverse((o) => {
          (o as Mesh).material = material;
        });
      }
    }
  }
}

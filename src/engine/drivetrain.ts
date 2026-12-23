import { pitchRadius } from './gear';
import type { GearSpec, Machine, ShaftSpec } from './machine';
import { centreDistance, contactRatio, meshPhase } from './meshing';

const STEEL_DENSITY = 7850;
/** Share of a solid disc left after the spokes are cut out. */
const DISC_FILL = 0.6;
/** Power kept by one well-lubricated spur mesh, bearings included. */
export const MESH_EFFICIENCY = 0.98;
/** How far, in modules, two gears may sit from the ideal distance and still mesh. */
const MESH_TOLERANCE = 0.02;
const RAD_PER_RPM = Math.PI / 30;

export interface Mesh {
  id: string;
  driver: GearSpec;
  driven: GearSpec;
  /** Angle from the driver's centre to the driven gear's centre. */
  direction: number;
  contactRatio: number;
}

export interface ShaftNode {
  spec: ShaftSpec;
  gears: GearSpec[];
  /** Signed speed relative to the motor shaft. Zero when nothing drives it. */
  ratio: number;
  /** Mesh that drives this shaft, or null for the motor shaft. */
  drivenBy: Mesh | null;
  /** Rotation when the motor shaft is at angle zero, so that every tooth meets a gap. */
  phase: number;
  inertia: number;
}

export interface Controls {
  /** Share of full motor voltage, 0 to 1. */
  throttle: number;
  /** Brake torque on the load shaft, N·m. */
  loadTorque: number;
}

export interface ShaftReading {
  rpm: number;
  /** Torque carried by the shaft, N·m. */
  torque: number;
  power: number;
}

const gearInertia = (g: GearSpec) => {
  const r = pitchRadius(g) / 1000;
  const mass = Math.PI * r * r * (g.width / 1000) * STEEL_DENSITY * DISC_FILL;
  return 0.5 * mass * r * r;
};

/**
 * Turns a machine description into a solvable drivetrain. Every gear is rigidly linked to the
 * motor, so the whole train has one degree of freedom: the speed of the motor shaft.
 */
export class Drivetrain {
  readonly shafts: ShaftNode[];
  readonly meshes: Mesh[] = [];
  /** Meshes that demand two different speeds of one shaft. Any entry means the train is jammed. */
  readonly conflicts: Mesh[] = [];
  /** Motor shaft speed, rad/s. */
  speed = 0;
  readonly readings = new Map<string, ShaftReading>();

  private readonly byId = new Map<string, ShaftNode>();
  private readonly source: ShaftNode;
  /** Driven shafts, nearest the motor first. */
  private readonly order: ShaftNode[] = [];
  private readonly torque = new Map<ShaftNode, number>();

  constructor(readonly machine: Machine) {
    this.shafts = machine.shafts.map((spec) => ({
      spec,
      gears: machine.gears.filter((g) => g.shaftId === spec.id),
      ratio: 0,
      drivenBy: null,
      phase: 0,
      inertia: 0,
    }));
    for (const node of this.shafts) {
      this.byId.set(node.spec.id, node);
      node.inertia = node.gears.reduce((sum, g) => sum + gearInertia(g), 0);
      this.readings.set(node.spec.id, { rpm: 0, torque: 0, power: 0 });
    }
    this.source = this.shaft(machine.motor.shaftId);
    this.source.inertia += machine.motor.rotorInertia;
    this.shaft(machine.brake.shaftId).inertia += machine.brake.inertia;
    this.link();
  }

  shaft(id: string): ShaftNode {
    const node = this.byId.get(id);
    if (!node) throw new Error(`Unknown shaft "${id}"`);
    return node;
  }

  /** Motor turns per turn of the load shaft. */
  get reduction(): number {
    return 1 / Math.abs(this.shaft(this.machine.brake.shaftId).ratio);
  }

  get stalled(): boolean {
    return this.speed === 0;
  }

  /** Motor torque needed to hold a given brake torque at steady speed, mesh losses included. */
  reflectedLoad(loadTorque: number): number {
    return this.demand(loadTorque, 0);
  }

  /** Walks outwards from the motor and works out which gear drives which. */
  private link() {
    this.source.ratio = 1;
    const queue = [this.source];
    const seen = new Set<string>();
    for (let from = queue.shift(); from; from = queue.shift()) {
      for (const driver of from.gears) {
        for (const driven of this.machine.gears) {
          if (driven.shaftId === driver.shaftId || !this.touches(driver, driven)) continue;
          const key = [driver.id, driven.id].sort().join('+');
          if (seen.has(key)) continue;
          seen.add(key);

          const to = this.shaft(driven.shaftId);
          const direction = Math.atan2(to.spec.y - from.spec.y, to.spec.x - from.spec.x);
          const mesh: Mesh = {
            id: key,
            driver,
            driven,
            direction,
            contactRatio: contactRatio(driver, driven),
          };
          const ratio = (-from.ratio * driver.teeth) / driven.teeth;
          this.meshes.push(mesh);
          if (to.ratio === 0) {
            to.ratio = ratio;
            to.drivenBy = mesh;
            to.phase = meshPhase(driver, from.phase, driven, direction);
            this.order.push(to);
            queue.push(to);
          } else if (Math.abs(to.ratio - ratio) > 1e-9) {
            this.conflicts.push(mesh);
          }
        }
      }
    }
  }

  private touches(a: GearSpec, b: GearSpec): boolean {
    if (a.layer !== b.layer || a.module !== b.module || a.pressureAngle !== b.pressureAngle) return false;
    const sa = this.shaft(a.shaftId).spec;
    const sb = this.shaft(b.shaftId).spec;
    const gap = Math.hypot(sa.x - sb.x, sa.y - sb.y) - centreDistance(a, b);
    return Math.abs(gap) <= MESH_TOLERANCE * a.module;
  }

  /**
   * Torque the motor shaft must supply to hold `load` and accelerate at `accel`.
   * Also records the torque in every shaft along the way.
   */
  private demand(load: number, accel: number): number {
    this.torque.clear();
    for (const node of [this.source, ...this.order]) {
      const own = node.spec.id === this.machine.brake.shaftId ? load : 0;
      this.torque.set(node, own + node.inertia * accel * Math.abs(node.ratio));
    }
    for (let i = this.order.length - 1; i >= 0; i--) {
      const node = this.order[i] as ShaftNode;
      const parent = this.shaft((node.drivenBy as Mesh).driver.shaftId);
      const carried = this.torque.get(node) as number;
      // Friction always costs power, so its sign follows the direction power flows.
      const efficiency = carried >= 0 ? 1 / MESH_EFFICIENCY : MESH_EFFICIENCY;
      const reflected = carried * Math.abs(node.ratio / parent.ratio) * efficiency;
      this.torque.set(parent, (this.torque.get(parent) as number) + reflected);
    }
    return this.torque.get(this.source) as number;
  }

  /** Advances time by `dt` seconds and returns how far the motor shaft turned, in radians. */
  step(dt: number, controls: Controls): number {
    const { stallTorque, noLoadRpm } = this.machine.motor;
    const slope = stallTorque / (noLoadRpm * RAD_PER_RPM);
    const drive = stallTorque * controls.throttle - slope * this.speed;
    const friction = this.demand(controls.loadTorque, 0);

    let accel = 0;
    let load = controls.loadTorque;
    if (this.conflicts.length > 0 || (this.speed === 0 && drive <= friction)) {
      // Held still: the brake only pushes back as hard as the motor pushes.
      this.speed = 0;
      load *= friction > 0 ? Math.min(1, drive / friction) : 0;
    } else {
      // Demand is linear in acceleration on each side of zero power flow, so a few secant steps
      // converge. Damping from the motor is taken implicitly, which stays stable for any `dt`.
      for (let i = 0; i < 4; i++) {
        const base = this.demand(load, accel);
        const inertia = this.demand(load, accel + 1) - base;
        accel += (drive - slope * accel * dt - base) / (inertia + slope * dt);
      }
      if (this.speed + accel * dt <= 0) accel = -this.speed / dt;
      this.speed = Math.max(0, this.speed + accel * dt);
    }

    this.demand(load, accel);
    for (const node of this.shafts) {
      const reading = this.readings.get(node.spec.id) as ShaftReading;
      const omega = this.speed * node.ratio;
      reading.rpm = omega / RAD_PER_RPM;
      reading.torque = this.torque.get(node) ?? 0;
      reading.power = Math.abs(omega) * reading.torque;
    }
    return this.speed * dt;
  }
}

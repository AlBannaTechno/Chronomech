import { pitchRadius } from './gear';
import { type GearSpec, type Machine, type PlanetarySpec, ringTeeth, type ShaftSpec } from './machine';
import { centreDistance, contactRatio, meshPhase } from './meshing';

const STEEL_DENSITY = 7850;
/** Share of a solid disc left after the spokes are cut out. */
const DISC_FILL = 0.6;
/** Power kept by one well-lubricated spur mesh, bearings included. */
export const MESH_EFFICIENCY = 0.98;
/** Power kept by a planetary stage with a fixed ring. */
export const PLANETARY_EFFICIENCY = 0.97;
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

/** What makes one shaft turn another. */
export interface Link {
  from: ShaftNode;
  /** Speed of the driven shaft per turn of the driving one. Negative when it reverses. */
  ratio: number;
  efficiency: number;
  via: { mesh: Mesh } | { planetary: PlanetarySpec };
}

export interface ShaftNode {
  spec: ShaftSpec;
  gears: GearSpec[];
  /** Signed speed relative to the motor shaft. Zero when nothing drives it. */
  ratio: number;
  /** Null for the motor shaft and for shafts that nothing drives. */
  drivenBy: Link | null;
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

/** Whether two gears sit at the right distance, on the same layer, with the same tooth size. */
export function gearsMesh(a: GearSpec, sa: ShaftSpec, b: GearSpec, sb: ShaftSpec): boolean {
  if (a.shaftId === b.shaftId || a.layer !== b.layer) return false;
  if (a.module !== b.module || a.pressureAngle !== b.pressureAngle) return false;
  const gap = Math.hypot(sa.x - sb.x, sa.y - sb.y) - centreDistance(a, b);
  return Math.abs(gap) <= MESH_TOLERANCE * a.module;
}

const discInertia = (radiusMm: number, widthMm: number) => {
  const r = radiusMm / 1000;
  const mass = Math.PI * r * r * (widthMm / 1000) * STEEL_DENSITY * DISC_FILL;
  return 0.5 * mass * r * r;
};

/**
 * Turns a machine description into a solvable drivetrain. Every gear is rigidly linked to the
 * motor, so the whole train has one degree of freedom: the speed of the motor shaft.
 */
export class Drivetrain {
  readonly shafts: ShaftNode[];
  readonly meshes: Mesh[] = [];
  /** Links that demand two different speeds of one shaft. Any entry means the train is jammed. */
  readonly conflicts: Link[] = [];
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
      node.inertia = node.gears.reduce((sum, g) => sum + discInertia(pitchRadius(g), g.width), 0);
      this.readings.set(node.spec.id, { rpm: 0, torque: 0, power: 0 });
    }
    for (const p of machine.planetaries) {
      this.shaft(p.sunShaftId).inertia += discInertia((p.module * p.sunTeeth) / 2, p.width);
      this.shaft(p.carrierShaftId).inertia += discInertia(
        (p.module * (p.sunTeeth + p.planetTeeth)) / 2,
        p.width,
      );
    }
    this.source = this.shaft(machine.motor.shaftId);
    this.source.inertia += machine.motor.rotorInertia;
    this.shaft(machine.brake.shaftId).inertia += machine.brake.inertia;
    this.connect();
  }

  shaft(id: string): ShaftNode {
    const node = this.byId.get(id);
    if (!node) throw new Error(`Unknown shaft "${id}"`);
    return node;
  }

  /** Motor turns per turn of the load shaft, or null when the motor does not reach it. */
  get reduction(): number | null {
    const { ratio } = this.shaft(this.machine.brake.shaftId);
    return ratio === 0 ? null : 1 / Math.abs(ratio);
  }

  get stalled(): boolean {
    return this.speed === 0;
  }

  /** Shafts that carry power from the motor to the load, in order. */
  get path(): ShaftNode[] {
    const path: ShaftNode[] = [];
    let node: ShaftNode | undefined = this.shaft(this.machine.brake.shaftId);
    if (node.ratio === 0) return [this.source];
    while (node) {
      path.unshift(node);
      node = node.drivenBy?.from;
    }
    return path;
  }

  /** The shaft and everything it drives, directly or through others. */
  downstream(id: string): Set<string> {
    const found = new Set([id]);
    for (const node of this.order) {
      if (node.drivenBy && found.has(node.drivenBy.from.spec.id)) found.add(node.spec.id);
    }
    return found;
  }

  /** Motor torque needed to hold a given brake torque at steady speed, mesh losses included. */
  reflectedLoad(loadTorque: number): number {
    return this.demand(loadTorque, 0);
  }

  /** Largest brake torque the motor can turn at full throttle. Infinite when they are not connected. */
  get capacity(): number {
    return this.reduction === null
      ? Number.POSITIVE_INFINITY
      : this.machine.motor.stallTorque / this.demand(1, 0);
  }

  /** Walks outwards from the motor and works out which shaft drives which. */
  private connect() {
    this.source.ratio = 1;
    const queue = [this.source];
    const seen = new Set<string>();
    const join = (to: ShaftNode, link: Link, phase: () => number) => {
      const ratio = link.from.ratio * link.ratio;
      if (to.ratio === 0) {
        to.ratio = ratio;
        to.drivenBy = link;
        to.phase = phase();
        this.order.push(to);
        queue.push(to);
      } else if (Math.abs(to.ratio - ratio) > 1e-9) {
        this.conflicts.push(link);
      }
    };

    for (let from = queue.shift(); from; from = queue.shift()) {
      const node = from;
      for (const driver of node.gears) {
        for (const driven of this.machine.gears) {
          const to = this.shaft(driven.shaftId);
          const key = [driver.id, driven.id].sort().join('+');
          if (seen.has(key) || !gearsMesh(driver, node.spec, driven, to.spec)) continue;
          seen.add(key);
          const direction = Math.atan2(to.spec.y - node.spec.y, to.spec.x - node.spec.x);
          const mesh: Mesh = {
            id: key,
            driver,
            driven,
            direction,
            contactRatio: contactRatio(driver, driven),
          };
          this.meshes.push(mesh);
          const ratio = -driver.teeth / driven.teeth;
          join(to, { from: node, ratio, efficiency: MESH_EFFICIENCY, via: { mesh } }, () =>
            meshPhase(driver, node.phase, driven, direction),
          );
        }
      }
      for (const planetary of this.machine.planetaries) {
        const forward = planetary.sunShaftId === node.spec.id;
        if (seen.has(planetary.id) || !(forward || planetary.carrierShaftId === node.spec.id)) continue;
        seen.add(planetary.id);
        const step = planetary.sunTeeth / (planetary.sunTeeth + ringTeeth(planetary));
        const to = this.shaft(forward ? planetary.carrierShaftId : planetary.sunShaftId);
        const ratio = forward ? step : 1 / step;
        join(to, { from: node, ratio, efficiency: PLANETARY_EFFICIENCY, via: { planetary } }, () => 0);
      }
    }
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
      const link = node.drivenBy as Link;
      const carried = this.torque.get(node) as number;
      // Friction always costs power, so its sign follows the direction power flows.
      const efficiency = carried >= 0 ? 1 / link.efficiency : link.efficiency;
      const reflected = carried * Math.abs(link.ratio) * efficiency;
      this.torque.set(link.from, (this.torque.get(link.from) as number) + reflected);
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

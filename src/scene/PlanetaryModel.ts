import { type Color, Group, Mesh } from 'three/webgpu';
import type { ShaftNode } from '../engine/drivetrain';
import { ringOutline, type ToothSpec } from '../engine/gear';
import { ringOuterRadius } from '../engine/layout';
import { type PlanetarySpec, ringTeeth } from '../engine/machine';
import { meshPhase, ringPhase } from '../engine/meshing';
import type { Look } from '../state/store';
import { GearModel, type GearState } from './GearModel';
import { rod, solid } from './hardware';
import { gearMetal, xray } from './materials';
import { circle, extrude, spokeWindows } from './solids';

const TAU = Math.PI * 2;

/** Sun, planets, fixed ring and carrier of one stage. Its origin is the common axis. */
export class PlanetaryModel {
  readonly group = new Group();
  private readonly sun: GearModel;
  private readonly planets: { model: GearModel; phase: number }[];
  private readonly carrier = new Group();
  private readonly ring: Mesh;
  private readonly metal;
  private readonly ghost;
  private readonly orbit: number;

  constructor(
    private readonly spec: PlanetarySpec,
    private readonly input: ShaftNode,
    private readonly output: ShaftNode,
    bore: number,
    tintIn: Color,
    tintOut: Color,
  ) {
    const { module, pressureAngle, width, planets } = spec;
    const tooth = (teeth: number): ToothSpec => ({ teeth, module, pressureAngle });
    const [sun, planet, ring] = [tooth(spec.sunTeeth), tooth(spec.planetTeeth), tooth(ringTeeth(spec))];
    const half = width / 2;
    this.orbit = (module * (spec.sunTeeth + spec.planetTeeth)) / 2;
    this.metal = gearMetal(spec.finish);
    this.ghost = xray(tintOut);

    this.sun = new GearModel({ ...sun, width, bore }, 'steel', tintIn);
    const planetRoot = (module * spec.planetTeeth) / 2 - 1.25 * module;
    const pin = Math.min(4, Math.max(0.8, planetRoot * 0.35));
    this.planets = Array.from({ length: planets }, (_, k) => ({
      model: new GearModel({ ...planet, width: width * 0.94, bore: pin }, 'bronze', tintOut),
      phase: meshPhase(sun, input.phase, planet, output.phase + (k * TAU) / planets),
    }));

    const outer = ringOuterRadius(spec);
    this.ring = solid(
      extrude(
        circle(outer, 160),
        [ringOutline(ring, 0.04 * module)],
        -half,
        half,
        Math.min(0.4, module * 0.16),
      ),
      this.metal.material,
    );
    this.ring.rotation.z = ringPhase(planet, this.planets[0]?.phase ?? 0, ring.teeth, output.phase);

    const reach = this.orbit + pin + 3.5;
    const hub = Math.min(this.orbit * 0.45, 13);
    const windows = this.orbit - hub > 12 ? spokeWindows(hub, reach - 4, planets, (pin + 3.5) * 2, 0) : [];
    // Turn the plate half a window, so that its arms and not its openings carry the pins.
    const plate = solid(extrude(circle(reach), windows, half + 0.8, half + 4.4, 0.5), this.metal.material);
    plate.rotation.z = Math.PI / planets;
    this.carrier.add(plate);
    for (let k = 0; k < planets; k++) {
      const axle = solid(rod(pin, -half, half + 5.2, 32), this.metal.material);
      const a = (k * TAU) / planets;
      axle.position.set(this.orbit * Math.cos(a), this.orbit * Math.sin(a), 0);
      this.carrier.add(axle);
    }
    this.group.add(this.ring, this.sun.group, this.carrier, ...this.planets.map((p) => p.model.group));
  }

  setLook(look: Look) {
    this.sun.setLook(look);
    for (const p of this.planets) p.model.setLook(look);
    const material = look === 'xray' ? this.ghost.material : this.metal.material;
    this.ring.material = material;
    this.carrier.traverse((o) => {
      if (o instanceof Mesh) o.material = material;
    });
  }

  /** `turn` is the motor angle as drawn, `state.moved` how far the motor turned this frame. */
  update(turn: number, state: GearState) {
    const { sunTeeth, planetTeeth, planets } = this.spec;
    const sunTurn = turn * this.input.ratio;
    const carrierTurn = turn * this.output.ratio;
    const gearing = sunTeeth / planetTeeth;
    this.sun.group.rotation.z = (this.input.phase + sunTurn) % TAU;
    this.sun.update({ ...state, moved: state.moved * Math.abs(this.input.ratio) });
    this.carrier.rotation.z = (this.output.phase + carrierTurn) % TAU;
    this.planets.forEach(({ model, phase }, k) => {
      const at = this.output.phase + carrierTurn + (k * TAU) / planets;
      model.group.position.set(this.orbit * Math.cos(at), this.orbit * Math.sin(at), 0);
      model.group.rotation.z = (phase + carrierTurn * (1 + gearing) - sunTurn * gearing) % TAU;
      const spin = this.output.ratio * (1 + gearing) - this.input.ratio * gearing;
      model.update({ ...state, moved: state.moved * Math.abs(spin) });
    });
    this.metal.fade.value += ((state.background ? 1 : 0) - this.metal.fade.value) * 0.18;
    this.metal.fault.value += ((state.fault ? 1 : 0) - this.metal.fault.value) * 0.18;
    this.ghost.strength.value = state.selected ? 1.4 : state.background ? 0.35 : 0.8;
  }

  dispose() {
    this.ring.geometry.dispose();
    this.carrier.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
  }
}

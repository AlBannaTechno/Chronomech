import { Group } from 'three/webgpu';
import { type GearPart, type PlanetaryPart, ringOfPlanetary } from '../../engine/design';
import { STANDARD_PRESSURE_ANGLE } from '../../engine/gear';
import { circle, spokeWindows } from '../../engine/outline';
import { ringFor } from '../../engine/parts/planetary';
import { metalsOf } from '../../engine/strong/sets';
import { simulation } from '../../state/simulation';
import { buildGear } from '../gears';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { STEEL, TAU } from './tones';

export const planetary: Builder<PlanetaryPart> = (p, { k, piece, bore, turning, arbor, lift, tick }) => {
  const m = p.module * k;
  const width = p.width * k;
  const whole = piece.group;
  /** Builds a gear in a group of its own. */
  const cog = (parent: Group, teeth: number, hole: number, extra: Partial<GearPart> = {}) => {
    const group = new Group();
    parent.add(group);
    const drawn: GearPart = {
      ...{ kind: 'gear', type: 'spur', id: '', name: '', arborId: '', at: 0, teeth, module: m, width },
      ...{ pressureAngle: STANDARD_PRESSURE_ANGLE, material: 'steel', spokes: 0 },
      ...extra,
    };
    Object.assign(piece, { group });
    buildGear(piece, drawn, hole);
    Object.assign(piece, { group: whole });
    return group;
  };
  const metals = metalsOf(p);
  const orbit = (m * (p.sun + p.planet)) / 2;
  const pin = m * Math.min(p.planet, p.step ?? p.planet) * 0.14;
  // Stepped planets have one gear below, for the sun, and another one above, for the ring.
  const stepped = p.step !== undefined;
  const flat = stepped ? { width: width * 0.47 } : {};
  const sun = cog(whole, p.sun, bore, { ...flat, material: metals.sun });
  const teeth = ringOfPlanetary(p);
  const ring = cog(whole, teeth, 0, { ...flat, type: 'internal', material: metals.ring });
  if (stepped) {
    sun.position.z = -width / 4;
    ring.position.z = width / 4;
  }
  const carrier = new Group();
  whole.add(carrier);
  // A planet on the right of the sun: one of its teeth meets a gap of the ring, and a gap a tooth of the sun.
  const planetPhase = Math.PI - Math.PI / p.planet;
  const planets = Array.from({ length: p.planets }, (_, i) => {
    const a = (i * TAU) / p.planets;
    const planet = new Group();
    planet.position.set(orbit * Math.cos(a), orbit * Math.sin(a), 0);
    carrier.add(planet);
    const first = cog(planet, p.planet, pin, {
      ...flat,
      material: metals.planet,
      width: width * (stepped ? 0.47 : 0.94),
    });
    if (p.step !== undefined) {
      first.position.z = -width / 4;
      const second = cog(planet, p.step, pin, { ...flat, material: metals.planet });
      second.position.z = width / 4;
      // Turned on its axle so that a tooth meets the gap of the ring that is nearest here.
      const past = a % (TAU / teeth);
      second.rotation.z = -planetPhase - (a * p.sun) / p.planet - (past * teeth) / p.step;
    }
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
  const ringPhase = p.planet % 2 === 0 && !stepped ? Math.PI / teeth : 0;
  const [s, r] = [p.sun, ringFor(p)];
  tick(() => {
    const turn = simulation.position(p.arborId);
    const out = simulation.position(p.outId);
    sun.rotation.z = turn;
    carrier.rotation.z = out;
    ring.rotation.z = ringPhase + (p.ringId ? ((s + r) * out - s * turn) / r : 0);
    for (const [i, planet] of planets.entries()) {
      const a = (i * TAU) / p.planets;
      planet.rotation.z = planetPhase + a - ((turn - out - a) * p.sun) / p.planet;
    }
  });
  turning(arbor.id).parent?.add(whole);
  if (arbor.lying) whole.position.z = p.at * k;
  else lift(whole, p.at);
};

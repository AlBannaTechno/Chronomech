import type { Contact } from '../contact';
import { coneAngle, type GearPart, type MaterialId, wormRadius } from '../design';
import type { Flow } from '../dynamics';
import { pitchRadius, STANDARD_PRESSURE_ANGLE } from '../gear';
import { type PlanetaryPart, ringFor, ringOfPlanetary } from '../parts/planetary';
import type { Duty, MeshLoad, Toothed } from './teeth';
import { perHour } from './teeth';
import type { WormSet } from './worm';

/** What the drawing says about a gear, as the rules of strength want it. */
export function toothedOf(g: GearPart): { gear: Toothed; force: number } {
  const plain: Toothed = {
    ...{ teeth: g.teeth, module: g.module, pressureAngle: g.pressureAngle, width: g.width },
    ...{ helix: g.type === 'helical' || g.type === 'internal' ? (g.helix ?? 0) : 0, material: g.material },
    ...{ profile: g.type === 'spur' ? g.profile : 'involute', ring: g.type === 'internal' },
  };
  if (g.type !== 'bevel') return { gear: plain, force: 1 };
  // A bevel gear counts as the plain gear with the same teeth in the middle of its face (Tredgold).
  const cone = coneAngle(g);
  const inner = 1 - (g.width * Math.sin(cone)) / (2 * pitchRadius(g));
  const middle = Math.max(0.5, inner);
  return {
    gear: { ...plain, teeth: g.teeth / Math.cos(cone), module: g.module * middle },
    force: 1 / middle,
  };
}

export const wormSetOf = ({ a, b }: Contact): WormSet => ({
  ...{ starts: a.teeth, teeth: b.teeth, module: a.module, thick: (2 * wormRadius(a)) / a.module },
  ...{ width: b.width, worm: a.material, wheel: b.material },
});

/** What sun, planets and ring are made of. */
export const metalsOf = (p: PlanetaryPart): { sun: MaterialId; planet: MaterialId; ring: MaterialId } =>
  p.material
    ? { sun: p.material, planet: p.material, ring: p.material }
    : { sun: 'steel', planet: 'brass', ring: 'nickel' };

/** More planets share the load less evenly, IEC 61400-4. */
const UNEVEN: Record<number, number> = { 1: 1, 2: 1, 3: 1.1, 4: 1.25, 5: 1.35, 6: 1.44 };

export interface Pairing {
  names: [string, string];
  gears: [Toothed, Toothed];
  load: MeshLoad;
  duty: [Duty, Duty];
}

/** The two kinds of meshes in a planetary stage, for the torque that goes through it. */
export function planetaryPairs(
  p: PlanetaryPart,
  flow: Flow,
  { faster, stronger, shocks }: { faster: number; stronger: number; shocks: number },
): Pairing[] {
  const terms: [string | undefined, number][] = [
    [p.arborId, p.sun],
    [p.ringId, ringFor(p)],
    [p.outId, -(p.sun + ringFor(p))],
  ];
  const held = { sun: 0, ring: 1, carrier: 2, none: 3 }[p.held ?? 'ring'];
  const torques = flow.joints.get(p.id) ?? [];
  const shares = terms.filter((_, i) => i !== held).map(([, k], i) => Math.abs((torques[i] ?? 0) / k));
  const share = Math.max(0, ...shares) * stronger;
  const speed = (i: number) => (i === held ? 0 : (flow.speeds.get(terms[i]?.[0] ?? '') ?? 0) * faster);
  const past = speed(0) - speed(2);
  const ringPast = speed(1) - speed(2);
  const own = (past * p.sun) / p.planet;
  const metals = metalsOf(p);
  const base = { module: p.module, pressureAngle: STANDARD_PRESSURE_ANGLE, width: p.width };
  const sun: Toothed = { ...base, teeth: p.sun, material: metals.sun };
  const planet: Toothed = { ...base, teeth: p.planet, material: metals.planet };
  const inner: Toothed = p.step ? { ...planet, teeth: p.step } : planet;
  const ring: Toothed = { ...base, teeth: ringOfPlanetary(p), material: metals.ring, ring: true };
  // The torque on the sun is its teeth times the share, over a radius of half its teeth in modules.
  const force = ((share * 2000) / p.module / p.planets) * (UNEVEN[p.planets] ?? 1.5);
  const rolls = (Math.abs(past) * p.sun * p.module) / 2000;
  const turn = { each: perHour(own), both: p.step === undefined };
  const load = { shocks, dry: false };
  return [
    {
      ...{ names: ['sun', 'planets'], gears: [sun, planet] },
      load: { ...load, force, speed: rolls },
      duty: [{ each: perHour(past, p.planets), both: false }, turn],
    },
    {
      ...{ names: ['planets', 'ring'], gears: [inner, ring] },
      load: {
        ...load,
        force: p.step ? (force * p.planet) / p.step : force,
        speed: p.step ? (rolls * p.step) / p.planet : rolls,
      },
      duty: [turn, { each: perHour(ringPast, p.planets), both: false }],
    },
  ];
}

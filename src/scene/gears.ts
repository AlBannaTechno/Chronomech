import type { BufferGeometry } from 'three/webgpu';
import {
  coneAngle,
  type GearPart,
  MATERIALS,
  type Material,
  outerRadius,
  wormRadius,
} from '../engine/design';
import { faceOf } from '../engine/face';
import { pitchRadius, type Vec2 } from '../engine/gear';
import { circle } from '../engine/outline';
import { hand } from '../engine/train';
import type { Piece } from './Piece';
import { shared } from './shared';
import { extrude, type Level, loft, merged, thread } from './solids';

const TONES: Record<Material['tone'], [hex: string, roughness: number]> = {
  steel: ['#c2beb8', 0.3],
  titanium: ['#aaa59d', 0.36],
  bronze: ['#d6ae88', 0.32],
  umber: ['#a4968a', 0.36],
};
/** Cast iron is rougher than what is machined, and oak is no metal. */
const ROUGH: Partial<Record<GearPart['material'], Tone>> = {
  iron: ['#99928a', 0.5, 0.75],
  oak: ['#a88d6d', 0.82, 0],
};
type Tone = [hex: string, roughness: number, metalness: number];
export const toneOf = (material: GearPart['material']): Tone =>
  ROUGH[material] ?? [...TONES[MATERIALS[material].tone], 1];

/** Adds a gear to a piece. The gear already has the size it is drawn at. */
export function buildGear(piece: Piece, gear: GearPart, bore: number) {
  piece.add(gearBody(gear, bore), ...toneOf(gear.material));
}

/** How far slanted teeth turn from one level to the next. */
function slanted(gear: GearPart): Level[] {
  const turn = (gear.width * Math.tan(((gear.helix ?? 0) * Math.PI) / 180)) / pitchRadius(gear);
  const steps = Math.max(4, Math.ceil(Math.abs(turn) / 0.05));
  return Array.from({ length: steps + 1 }, (_, i): Level => {
    const t = i / steps - 0.5;
    return [t * gear.width, t * turn, 1];
  });
}

function gearBody(gear: GearPart, bore: number): BufferGeometry {
  const half = gear.width / 2;
  const m = gear.module;
  if (gear.type === 'worm') return thread(wormRadius(gear), m, gear.width, gear.teeth, hand(gear));
  const face = faceOf(gear, bore);
  const chamfer = Math.min(0.16 * m, half * 0.2);
  if (gear.type === 'internal') {
    const [teeth] = face.windows;
    if (gear.helix && teeth) return loft(face.teeth, teeth, slanted(gear), true);
    return extrude(face.teeth, face.windows, -half, half, chamfer);
  }
  const hole = circle(bore, 48);
  if (gear.type === 'bevel') {
    const cone = coneAngle(gear);
    const long = pitchRadius(gear) / Math.sin(cone);
    const facing = gear.facing ?? 1;
    const levels = [0, 1].map(
      (t): Level => [facing * t * gear.width * Math.cos(cone), 0, 1 - (t * gear.width) / long],
    );
    if (facing < 0) levels.reverse();
    const back = circle(outerRadius(gear) * 0.62, 64);
    const [low, high] = facing > 0 ? [-half * 0.7, 0] : [0, half * 0.7];
    return merged([loft(face.teeth, hole, levels), extrude(back, [hole], low, high, 0)]);
  }
  const opening = face.rim > 0 ? circle(face.rim, 96) : hole;
  const teeth =
    gear.type === 'helical'
      ? loft(face.teeth, opening, slanted(gear))
      : extrude(face.teeth, [opening], -half, half, chamfer);
  if (face.rim === 0) return teeth;
  const web = Math.min(half * 0.55, 2.2 * m);
  const within: Vec2[] = circle(face.rim + 0.2 * m, 96);
  return shared(
    [
      ...['wheel', gear.type, gear.profile ?? '', gear.teeth, m, gear.width, gear.helix ?? 0],
      ...[gear.spokes, bore, gear.pressureAngle],
    ],
    () =>
      merged([
        teeth,
        extrude(within, [hole, ...face.windows], -web, web, Math.min(chamfer, web * 0.3)),
        extrude(circle(face.hub, 64), [hole], -half * 1.04, half * 1.04, chamfer),
      ]),
  );
}

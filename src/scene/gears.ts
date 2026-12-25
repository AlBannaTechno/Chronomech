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
import { rod } from './hardware';
import type { Piece } from './Piece';
import { extrude, type Level, loft, thread } from './solids';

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
  const tone = toneOf(gear.material);
  const add = (geometry: BufferGeometry) => piece.add(geometry, ...tone);
  const half = gear.width / 2;
  const m = gear.module;
  if (gear.type === 'worm') {
    add(thread(wormRadius(gear), m, gear.width, gear.teeth, hand(gear)));
    return;
  }
  const face = faceOf(gear, bore);
  const chamfer = Math.min(0.16 * m, half * 0.2);
  if (gear.type === 'internal') {
    add(extrude(face.teeth, face.windows, -half, half, chamfer));
    return;
  }
  const hole = circle(bore, 48);
  if (gear.type === 'helical') {
    const turn = (gear.width * Math.tan(((gear.helix ?? 0) * Math.PI) / 180)) / pitchRadius(gear);
    const steps = Math.max(4, Math.ceil(Math.abs(turn) / 0.05));
    const levels = Array.from({ length: steps + 1 }, (_, i): Level => {
      const t = i / steps - 0.5;
      return [t * gear.width, t * turn, 1];
    });
    add(loft(face.teeth, circle(face.rim || bore, 96), levels));
  } else if (gear.type === 'bevel') {
    const cone = coneAngle(gear);
    const long = pitchRadius(gear) / Math.sin(cone);
    const facing = gear.facing ?? 1;
    const levels = [0, 1].map(
      (t): Level => [facing * t * gear.width * Math.cos(cone), 0, 1 - (t * gear.width) / long],
    );
    if (facing < 0) levels.reverse();
    add(loft(face.teeth, hole, levels));
    const back = outerRadius(gear) * 0.62;
    add(rod(back, facing > 0 ? -half * 0.7 : 0, facing > 0 ? 0 : half * 0.7));
    return;
  } else {
    add(extrude(face.teeth, [face.rim > 0 ? circle(face.rim, 128) : hole], -half, half, chamfer));
  }
  if (face.rim === 0) return;
  const web = Math.min(half * 0.55, 2.2 * m);
  const within: Vec2[] = circle(face.rim + 0.2 * m, 128);
  add(extrude(within, [hole, ...face.windows], -web, web, Math.min(chamfer, web * 0.3)));
  add(extrude(circle(face.hub, 64), [hole], -half * 1.04, half * 1.04, chamfer));
}

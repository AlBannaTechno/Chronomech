import { Group } from 'three/webgpu';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { beside, type ShifterPart, slideOf } from '../../engine/parts/shifter';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { slide } from './slide';
import { LINING, STEEL, TAU } from './tones';

const DOGS = 6;
/** One block of the crown that catches the other side. */
const dog = (inner: number, outer: number, middle: number): Vec2[] => {
  const half = TAU / DOGS / 4.6;
  const arc = (r: number, from: number, to: number) =>
    Array.from({ length: 7 }, (_, i): Vec2 => {
      const a = middle + from + ((to - from) * i) / 6;
      return [r * Math.cos(a), r * Math.sin(a)];
    });
  return [...arc(outer, -half, half), ...arc(inner, half, -half)];
};

export const shifter: Builder<ShifterPart> = (p, { design, k, piece, bore, mount, turning, tick }) => {
  const [r, half] = [p.radius * k, (p.width / 2) * k];
  const found = beside(design, p);
  const inner = Math.max(bore * 1.25, r * 0.6);
  const sleeve = new Group();
  const hole = [circle(bore * 1.02, 48)];
  // A groove around the middle, where the fork of the lever holds it.
  piece.add(extrude(circle(r), hole, -half * 0.7, -half * 0.24, half * 0.06), STEEL, 0.3, 1, sleeve);
  piece.add(extrude(circle(r), hole, half * 0.24, half * 0.7, half * 0.06), STEEL, 0.3, 1, sleeve);
  piece.add(rod(r * 0.8, -half * 0.3, half * 0.3), LINING, 0.45, 0.6, sleeve);
  const crown = (into: Group, from: number, to: number, turn: number) => {
    for (let i = 0; i < DOGS; i++)
      piece.add(
        extrude(
          dog(inner, r * 0.94, ((i + turn) * TAU) / DOGS),
          [],
          Math.min(from, to),
          Math.max(from, to),
          0.2,
        ),
        STEEL,
        0.32,
        1,
        into,
      );
  };
  for (const side of [-1, 1] as const) {
    const gear = found[side];
    if (!gear) continue;
    crown(sleeve, side * half * 0.66, side * half, 0);
    // The other half of the crown is fixed to the loose gear.
    const face = (gear.at - p.at) * k - side * (gear.width / 2) * k;
    const own = new Group();
    piece.group.add(own);
    crown(own, face, face - side * half * 0.34, 0.5);
    turning(gear.id).add(own);
    mount(own, gear.id);
  }
  const holder = new Group();
  holder.userData.partId = p.id;
  holder.add(sleeve);
  mount(holder);
  // It stops where its crown fills the gaps of the other one.
  tick(
    slide(p.id, slideOf(design, p) * k, (z) => {
      sleeve.position.z = z;
    }),
  );
};

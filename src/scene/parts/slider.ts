import { BoxGeometry, Group } from 'three/webgpu';
import type { SliderPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { blockAt, blockOf, discOf, rodOutline } from '../../engine/parts/slider';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, STEEL } from './tones';

export const slider: Builder<SliderPart> = (p, { k, piece, bore, mount, fix, tick }) => {
  const r = p.radius * k;
  const half = (p.width / 2) * k;
  const { disc, ring } = discOf(p);
  // The disc sits off its middle, with two thin cheeks that keep the ring on it.
  const hole = (dx: number) => circle(bore, 48).map(([x, y]): Vec2 => [x - dx, y]);
  const wheel = piece.add(extrude(circle(disc * k, 96), [hole(r)], -half * 0.62, half * 0.62, 0.4), STEEL);
  wheel.position.x = r;
  for (const z of [-1, 1]) {
    const cheek = piece.add(
      extrude(circle(disc * k * 1.06, 96), [hole(r)], half * 0.62, half * 0.78, 0.3),
      ...([CAST, 0.36, 0.9] as const),
    );
    if (z < 0) cheek.position.z = -half * 1.4;
    cheek.position.x = r;
  }
  mount();

  const fixed = new Group();
  fixed.userData.partId = p.id;
  const arm = new Group();
  const outline = rodOutline(p).map(([x, y]): Vec2 => [x * k, y * k]);
  const pin = ring * 0.24 * k;
  const eye = circle(pin * 0.6, 40).map(([x, y]): Vec2 => [x + p.rod * k, y]);
  piece.add(
    extrude(outline, [circle(disc * k * 1.01, 96), eye], -half * 0.5, half * 0.5, half * 0.12),
    ...(['#b79a78', 0.36, 0.95, arm] as const),
  );
  piece.add(rod(pin * 0.6, -half * 0.95, half * 0.95, 32), STEEL, 0.3, 1, arm).position.x = p.rod * k;
  const { long, wide } = blockOf(p);
  const block = new Group();
  // Two cheeks with the end of the rod between them.
  for (const z of [-1, 1])
    piece
      .add(new BoxGeometry(long * 2 * k, wide * 2 * k, half * 0.4), STEEL, 0.34, 1, block)
      .position.set(0, 0, z * half * 0.76);
  piece
    .add(new BoxGeometry(long * 0.7 * k, wide * 2 * k, half * 1.2), STEEL, 0.34, 1, block)
    .position.set(long * 0.65 * k, 0, 0);
  // The guide: two rails along the way of the block.
  const length = (2 * p.radius + 2.6 * long) * k;
  for (const side of [-1, 1]) {
    const rail = piece.add(
      new BoxGeometry(length, wide * 0.3 * k, half * 2.1),
      ...([CAST, 0.5, 0.6, fixed] as const),
    );
    rail.position.set(p.rod * k, side * wide * 1.17 * k, 0);
  }
  fixed.rotation.z = (p.angle * Math.PI) / 180;
  fixed.add(arm, block);
  fix(fixed);
  tick(() => {
    const angle = simulation.position(p.arborId);
    const { x } = blockAt(p, angle);
    const a = angle - (p.angle * Math.PI) / 180;
    const [px, py] = [p.radius * Math.cos(a), p.radius * Math.sin(a)];
    arm.position.set(px * k, py * k, 0);
    arm.rotation.z = Math.atan2(-py, x - px);
    block.position.x = x * k;
  });
};

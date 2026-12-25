import { Group } from 'three/webgpu';
import type { FreewheelPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, GOLD, STEEL, TAU } from './tones';

const ROLLERS = 6;

export const freewheel: Builder<FreewheelPart> = (p, { k, piece, bore, mount }) => {
  const [r, half] = [p.radius * k, (p.width / 2) * k];
  const race = r * 0.8;
  const size = r * 0.13;
  // Ramps that let the rollers go one way, and wedge them against the outer ring the other way.
  const star: Vec2[] = Array.from({ length: 144 }, (_, i) => {
    const t = ((i / 144) * ROLLERS) % 1;
    const a = (i / 144) * TAU * p.way;
    const radius = race - 2.3 * size + 1.7 * size * t;
    return [radius * Math.cos(a), radius * Math.sin(a)];
  });
  const inner = new Group();
  piece.add(extrude(star, [circle(bore, 40)], -half * 0.6, half * 0.45, half * 0.04), STEEL, 0.32, 1, inner);
  piece.add(rod(bore * 1.7, -half, -half * 0.4, 48), STEEL, 0.32, 1, inner);
  for (let i = 0; i < ROLLERS; i++) {
    const a = ((i + 0.42) / ROLLERS) * TAU * p.way;
    const roller = piece.add(rod(size, -half * 0.5, half * 0.44, 28), GOLD, 0.26, 1, inner);
    roller.position.set((race - size) * Math.cos(a), (race - size) * Math.sin(a), 0);
  }
  const outer = new Group();
  piece.add(
    extrude(circle(r, 96), [circle(race, 96)], -half * 0.6, half * 0.7, half * 0.05),
    CAST,
    0.34,
    0.9,
    outer,
  );
  piece.add(
    extrude(circle(r * 0.98, 96), [circle(bore * 0.6, 32)], half * 0.46, half * 0.7, 0.3),
    CAST,
    0.34,
    0.9,
    outer,
  );
  piece.add(rod(bore * 1.7, half * 0.6, half, 48), STEEL, 0.32, 1, outer);
  for (const group of [inner, outer]) group.userData.partId = p.id;
  mount(inner);
  mount(outer, p.outId);
};

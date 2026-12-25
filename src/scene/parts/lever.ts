import { Group } from 'three/webgpu';
import type { LeverPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { leverAngle, leverOutline, leverSizes } from '../../engine/parts/lever';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, IRON, STEEL } from './tones';

/** Two long openings, that leave the edges and a cross piece. */
const openings = (p: LeverPart, k: number): Vec2[][] => {
  const { hub, weight } = leverSizes(p);
  const [from, to] = [hub * 1.35, p.length - Math.max(weight, hub * 0.62) * 1.1];
  if (to - from < hub) return [];
  const half = (x: number) => hub * (1 - (0.38 * x) / p.length) * 0.58;
  const mid = (from + to) / 2;
  const gap = hub * 0.16;
  return [
    [from, mid - gap],
    [mid + gap, to],
  ].map(([a, b]) => {
    const [x0, x1] = [a as number, b as number];
    const r = Math.min(half(x1) * 0.7, (x1 - x0) / 3);
    const corner = (x: number, y: number, start: number) =>
      Array.from({ length: 7 }, (_, i): Vec2 => {
        const t = start + (i / 6) * (Math.PI / 2);
        return [(x + r * Math.cos(t)) * k, (y + r * Math.sin(t)) * k];
      });
    return [
      ...corner(x1 - r, half(x1) - r, 0),
      ...corner(x0 + r, half(x0) - r, Math.PI / 2),
      ...corner(x0 + r, r - half(x0), Math.PI),
      ...corner(x1 - r, r - half(x1), 1.5 * Math.PI),
    ];
  });
};

export const lever: Builder<LeverPart> = (p, { design, k, piece, bore, fix, tick }) => {
  const { thick, weight, hub } = leverSizes(p);
  const half = (p.width / 2) * k;
  const arm = new Group();
  const outline = leverOutline(p).map(([x, y]): Vec2 => [x * k, y * k]);
  piece.add(
    extrude(outline, [circle(bore, 48), ...openings(p, k)], -half, half, half * 0.25),
    CAST,
    0.45,
    0.7,
    arm,
  );
  piece.add(
    extrude(circle(hub * 0.7 * k, 72), [circle(bore, 48)], (-thick / 2) * k, (thick / 2) * k, half * 0.2),
    STEEL,
    0.32,
    1,
    arm,
  );
  const end = piece.add(
    extrude(
      circle(weight * k, 96),
      [circle(weight * 0.2 * k, 48)],
      (-thick / 2) * k,
      (thick / 2) * k,
      half * 0.25,
    ),
    IRON,
    0.5,
    0.75,
    arm,
  );
  end.position.x = p.length * k;
  const bolt = piece.add(
    rod(weight * 0.2 * k, (-thick / 2) * k * 1.08, (thick / 2) * k * 1.08, 40),
    STEEL,
    0.32,
    1,
    arm,
  );
  bolt.position.x = p.length * k;
  fix(arm);
  const start = leverAngle(p, design);
  tick(() => {
    arm.rotation.z = start + simulation.turned(p.arborId);
  });
};

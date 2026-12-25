import type { FlywheelPart } from '../../engine/design';
import { circle, spokeWindows } from '../../engine/outline';
import { RIM, WEB } from '../../engine/parts/flywheel';
import { toneOf } from '../gears';
import { extrude } from '../solids';
import type { Builder } from './bench';

export const flywheel: Builder<FlywheelPart> = (p, { k, piece, bore, mount }) => {
  const [hex, roughness] = toneOf(p.material);
  const [r, half] = [p.radius * k, (p.width / 2) * k];
  const inner = r * RIM;
  const hub = Math.max(bore * 2, r * 0.2);
  const add = (outer: number, holes: ReturnType<typeof circle>[], h: number, edge: number) =>
    piece.add(extrude(circle(outer, 160), holes, -h, h, edge), hex, roughness);
  add(r, [circle(inner, 160)], half, half * 0.12);
  add(
    inner * 1.01,
    [circle(bore, 48), ...spokeWindows(hub * 1.25, inner * 0.94, 6, r * 0.09, 0.3)],
    half * WEB,
    0.4,
  );
  add(hub, [circle(bore, 48)], half * 0.9, half * 0.08);
  mount();
};

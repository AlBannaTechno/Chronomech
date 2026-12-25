import type { SpringPart } from '../../engine/design';
import { circle } from '../../engine/outline';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { Ribbon } from '../Ribbon';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { GOLD, STEEL, TAU } from './tones';

export const spring: Builder<SpringPart> = (p, { k, piece, mount, tick }) => {
  const [wall, high] = [p.radius * k, p.height * k];
  const bore = high * 0.5;
  piece.add(extrude(circle(wall), [circle(wall * 0.94)], -high / 2, high / 2, 0.4), GOLD);
  piece.add(extrude(circle(wall * 0.95), [circle(bore)], -high / 2, -high / 2 + 1.2, 0.3), GOLD);
  piece.add(rod(wall * 0.17, -high / 2, high * 0.46, 48), STEEL);
  const ribbon = new Ribbon(900, wall * 0.016, high * 0.78);
  piece.add(ribbon.geometry, '#8d98a0', 0.3);
  let drawn = -1;
  tick(() => {
    const left = (simulation.woundOf(p.id) ?? p.turns) / p.turns;
    if (Math.abs(left - drawn) < 0.002) return;
    drawn = left;
    // Wound up it lies around the middle, run down against the wall.
    const coils = 9 + 4 * left;
    const inner = wall * (0.19 + 0.26 * (1 - left) ** 1.4);
    const outer = wall * (0.92 - 0.24 * left);
    ribbon.spiral(
      (t) =>
        t > 0.985 ? outer + ((t - 0.985) / 0.015) * (wall * 0.93 - outer) : inner + (outer - inner) * t,
      (t) => t * coils * TAU,
    );
  });
  mount();
};

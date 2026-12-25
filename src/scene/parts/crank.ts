import type { CrankPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, STEEL, TAU } from './tones';

/** Around two circles of different size, as the arm of a handle. */
const arm = (length: number, wide: number, narrow: number): Vec2[] => {
  const lean = Math.asin((wide - narrow) / length);
  const arc = (x: number, r: number, from: number, to: number) =>
    Array.from({ length: 25 }, (_, i): Vec2 => {
      const a = from + ((to - from) * i) / 24;
      return [x + r * Math.cos(a), r * Math.sin(a)];
    });
  const edge = TAU / 4 - lean;
  return [...arc(length, narrow, -edge, edge), ...arc(0, wide, edge, TAU - edge)];
};

export const crank: Builder<CrankPart> = (p, { k, piece, bore, mount }) => {
  const l = p.length * k;
  const hub = Math.max(bore * 1.7, l * 0.13);
  const [thick, grip] = [l * 0.045, l * 0.075];
  piece.add(extrude(arm(l, hub, l * 0.07), [circle(bore, 40)], -thick, thick, thick * 0.3), CAST, 0.36, 0.9);
  piece.add(extrude(circle(hub * 0.92), [circle(bore, 40)], -thick * 2.2, thick * 2.2, 0.4), STEEL);
  piece.add(rod(l * 0.025, 0, l * 0.62, 28), STEEL).position.x = l;
  piece.add(
    extrude(circle(grip), [circle(l * 0.027)], l * 0.12, l * 0.6, grip * 0.4),
    '#8f7a68',
    0.7,
    0,
  ).position.x = l;
  mount();
};

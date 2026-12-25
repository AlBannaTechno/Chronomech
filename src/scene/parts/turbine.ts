import { Group, LatheGeometry, Vector2 } from 'three/webgpu';
import type { TurbinePart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { analyse } from '../../state/analysis';
import { extrude, type Level, loft } from '../solids';
import type { Builder } from './bench';
import { CAST, TAU } from './tones';

const WHITE = '#e6dfd3';

/** Outline of a wing: round in front, thin behind. One unit long, with its middle a third from the front. */
const wing = (way: number): Vec2[] =>
  Array.from({ length: 56 }, (_, i): Vec2 => {
    const a = (i / 56) * TAU;
    const along = (1 - Math.cos(a)) / 2;
    const thick = 0.24 * Math.sqrt(along) * (1 - along) ** 0.9 * Math.sign(Math.sin(a));
    return [way * (along - 0.33), thick];
  });

export const turbine: Builder<TurbinePart> = (p, { design, k, piece, bore, arbor, mount }) => {
  const r = Math.min(p.shown, p.radius) * k;
  const way = analyse(design).train.way(arbor.id);
  const others = design.parts.filter((o) => o.arborId === p.arborId && o.id !== p.id);
  const front = others.length > 0 && others.every((o) => o.at > p.at) ? -1 : 1;
  const hub = Math.max(r * 0.1, bore * 1.6);
  const deep = r * 0.15;
  piece.add(extrude(circle(hub), [circle(bore, 40)], -deep, deep * 0.4, 0.6), WHITE, 0.6, 0.05);
  const nose = Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * (TAU / 4);
    return new Vector2(hub * Math.cos(a), deep * 0.4 + hub * 1.1 * Math.sin(a));
  });
  const cap = piece.add(new LatheGeometry(nose, 72), WHITE, 0.6, 0.05);
  cap.rotation.x = (front * Math.PI) / 2;
  const shape = wing(-way * front);
  for (let i = 0; i < 3; i++) {
    const blade = new Group();
    blade.rotation.z = (i / 3) * TAU + TAU / 4;
    // Widest at a fifth of its length, and turned less and less toward the tip.
    const levels = Array.from({ length: 30 }, (_, j): Level => {
      const t = j / 29;
      const x = hub * 0.8 + (r - hub * 0.8) * t;
      const chord =
        r *
        (t < 0.2
          ? 0.1 + 0.09 * Math.sin((t / 0.2) * (TAU / 4))
          : 0.19 * (1 - (t - 0.2) / 0.87) ** 0.85 + 0.012);
      return [x, way * front * (0.5 * (1 - t) ** 2.2 + 0.05), chord];
    });
    const body = piece.add(loft(shape, [], levels), WHITE, 0.6, 0.05, blade);
    // From along z to away from the arbor, with the flat side across the wind.
    body.rotation.set(0, TAU / 4, TAU / 4, 'ZYX');
    const root = piece.add(
      extrude(circle(r * 0.052, 48), [], hub * 0.6, hub * 1.45, 0.3),
      CAST,
      0.4,
      0.8,
      blade,
    );
    root.rotation.y = TAU / 4;
    piece.group.add(blade);
  }
  mount();
};

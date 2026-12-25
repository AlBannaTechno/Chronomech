import { BoxGeometry, Group } from 'three/webgpu';
import type { MillstonePart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { STONE } from '../../engine/parts/millstone';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { IRON, STONES, TAU } from './tones';

export const millstone: Builder<MillstonePart> = (p, { k, piece, bore, mount, fix }) => {
  const r = p.radius * k;
  const low = (-r * (STONE.bed + STONE.runner + STONE.slit)) / 2;
  const bed = new Group();
  bed.userData.partId = p.id;
  const top = low + r * STONE.bed;
  piece.add(extrude(circle(r, 160), [circle(bore * 1.3, 40)], low, top, r * 0.02), STONES, 0.95, 0, bed);
  fix(bed);

  const [from, to] = [top + r * STONE.slit, top + r * (STONE.slit + STONE.runner)];
  const eye = Math.max(r * 0.2, bore * 1.8);
  piece.add(extrude(circle(r, 160), [circle(eye, 64)], from, to, r * 0.035), '#c3b7a6', 0.95, 0);
  // Iron bands keep it together, and the cross in its eye carries it.
  for (const z of [0.25, 0.75]) {
    const at = from + (to - from) * z;
    const band = extrude(
      circle(r * 1.012, 160),
      [circle(r * 0.99, 160)],
      at - r * 0.025,
      at + r * 0.025,
      0.2,
    );
    piece.add(band, IRON, 0.55, 0.7);
  }
  const cross = piece.add(new BoxGeometry(eye * 2.3, eye * 0.42, r * 0.07), IRON, 0.55, 0.7);
  cross.position.z = to - r * 0.03;
  piece.add(rod(Math.max(bore * 1.35, eye * 0.42), to - r * 0.1, to + r * 0.06, 40), IRON, 0.5, 0.8);
  // Grooves that lead air and grain outwards, as the miller cuts them.
  const groove: Vec2[] = [
    [eye * 1.25, -r * 0.012],
    [r * 0.94, -r * 0.02],
    [r * 0.94, r * 0.02],
    [eye * 1.25, r * 0.012],
  ];
  for (let i = 0; i < 10; i++) {
    const cut = piece.add(extrude(groove, [], to - 0.2, to + r * 0.004, 0.02), '#a3968a', 1, 0);
    cut.rotation.z = (i / 10) * TAU;
    cut.position.set(-Math.sin(cut.rotation.z) * eye * 0.5, Math.cos(cut.rotation.z) * eye * 0.5, 0);
  }
  mount();
};

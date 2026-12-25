import { BoxGeometry, ConeGeometry, Group } from 'three/webgpu';
import type { SailsPart } from '../../engine/design';
import { circle } from '../../engine/outline';
import { analyse } from '../../state/analysis';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CLOTH, IRON, OAK, OAK_DARK, TAU } from './tones';

/** Four or more long beams with a lattice on the side that follows, and cloth spread over it. */
export const sails: Builder<SailsPart> = (p, { design, k, piece, bore, arbor, mount }) => {
  const r = p.radius * k;
  const way = analyse(design).train.way(arbor.id);
  const beam = r * 0.03;
  // The end that looks away from the machine is the one the wind meets.
  const others = design.parts.filter((o) => o.arborId === p.arborId && o.id !== p.id);
  const front = others.length > 0 && others.every((o) => o.at > p.at) ? -1 : 1;
  const hub = Math.max(r * 0.05, bore * 1.7);
  const box = (x: number, y: number, z: number, hex: string, into: Group, metal = 0) =>
    piece.add(new BoxGeometry(x, y, z), hex, metal > 0 ? 0.55 : 0.8, metal, into);
  piece.add(extrude(circle(hub, 8), [circle(bore, 40)], -r * 0.045, r * 0.045, 0.4), IRON, 0.55, 0.7);
  const nose = piece.add(new ConeGeometry(hub * 0.72, hub * 0.7, 32), IRON, 0.55, 0.7);
  nose.rotation.x = (front * Math.PI) / 2;
  nose.position.z = front * (r * 0.045 + hub * 0.35);

  const [from, to, wide] = [r * 0.2, r * 0.985, r * 0.21];
  const bars = 13;
  for (let i = 0; i < p.sails; i++) {
    const sail = new Group();
    sail.rotation.z = (i / p.sails) * TAU + TAU / 8;
    // The two beams of opposite sails cross each other in the hub.
    sail.position.z = (i % 2 === 0 ? 0.5 : -0.5) * beam * 1.1;
    const whip = box(r * 0.97, beam, beam, OAK_DARK, sail);
    whip.position.x = r * 0.515;
    // The whole lattice stands a little into the wind.
    const frame = new Group();
    frame.rotation.x = way * front * 0.24;
    const side = -way;
    for (let b = 0; b < bars; b++) {
      const bar = box(beam * 0.32, wide * 1.18, beam * 0.32, OAK, frame);
      bar.position.set(from + ((to - from) * b) / (bars - 1), side * wide * 0.41, 0);
    }
    for (const v of [0.34, 0.67, 1]) {
      const lath = box(to - from, beam * 0.3, beam * 0.3, OAK, frame);
      lath.position.set((from + to) / 2, side * wide * v, 0);
    }
    const board = box(to - from, wide * 0.16, beam * 0.2, OAK, frame);
    board.position.set((from + to) / 2, -side * wide * 0.1, front * beam * 0.2);
    if (p.cloth > 0) {
      const long = (to - from) * 0.985;
      const cloth = box(long, wide * 0.94 * p.cloth, beam * 0.07, CLOTH, frame);
      cloth.position.set((from + to) / 2, side * wide * (0.06 + 0.47 * p.cloth), front * beam * 0.24);
    }
    sail.add(frame);
    piece.group.add(sail);
  }
  mount();
};

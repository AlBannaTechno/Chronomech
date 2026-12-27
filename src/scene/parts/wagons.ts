import { BoxGeometry, TorusGeometry } from 'three/webgpu';
import type { WagonsPart } from '../../engine/design';
import { rod } from '../hardware';
import { endBeam } from './beam';
import type { Builder } from './bench';
import { IRON, STEEL, TAU } from './tones';

export const wagons: Builder<WagonsPart> = (p, bench) => {
  const { k, piece, arbor, fix } = bench;
  const { group, x, y, way, s } = endBeam(bench, p.end, p.arborId);
  // The hook in the middle, with the chain that the train hangs on.
  const bar = piece.add(rod(s * 0.05, 0, s * 0.3, 32), STEEL, 0.4, 1, group);
  bar.rotation.y = (way * TAU) / 4;
  const hook = piece.add(new TorusGeometry(s * 0.09, s * 0.035, 16, 40, TAU * 0.72), STEEL, 0.4, 1, group);
  hook.position.x = way * s * 0.38;
  hook.rotation.z = way > 0 ? Math.PI * 0.95 : Math.PI * 0.35;
  for (const i of [0, 1, 2]) {
    const ring = piece.add(new TorusGeometry(s * 0.075, s * 0.02, 14, 36), IRON, 0.45, 0.85, group);
    ring.scale.y = 1.4;
    ring.position.set(way * s * 0.42, -s * (0.11 + i * 0.16), 0);
    ring.rotation.y = i % 2 === 0 ? 0 : TAU / 4;
  }
  piece.add(new BoxGeometry(s * 0.03, s * 0.24, s * 0.24), IRON, 0.5, 0.7, group).position.x = way * s * 0.1;
  group.position.set((x - arbor.x) * k, (y - arbor.y) * k, 0);
  fix(group);
};

import { BoxGeometry, Group } from 'three/webgpu';
import { BUFFER, hookAt } from '../../engine/parts/wagons';
import { rod } from '../hardware';
import type { Bench } from './bench';
import { IRON, RED, STEEL, TAU } from './tones';

/** The beam across one end of the frame, with its two buffers. Its zero is on the frame's end, in the middle. */
export function endBeam(
  { design, k, piece }: Pick<Bench, 'design' | 'k' | 'piece'>,
  end: 'left' | 'right',
  arborId: string,
) {
  const { x, y, way, size } = hookAt(design, { end, arborId });
  const s = size * k;
  const group = new Group();
  const half = s * (BUFFER.apart + 0.32);
  const beam = piece.add(new BoxGeometry(s * 0.09, s * 0.5, half * 2), RED, 0.62, 0.25, group);
  beam.position.x = way * s * 0.045;
  for (const side of [-1, 1]) {
    const round = (radius: number, a: number, b: number, hex: string) => {
      const [from, to] = [way * a * s, way * b * s];
      const mesh = piece.add(
        rod(radius * s, Math.min(from, to), Math.max(from, to), 48),
        hex,
        0.42,
        0.85,
        group,
      );
      mesh.rotation.y = TAU / 4;
      mesh.position.z = side * BUFFER.apart * s;
    };
    round(0.2, 0.09, 0.13, IRON);
    round(0.13, 0.13, BUFFER.long * 0.62, IRON);
    round(0.075, BUFFER.long * 0.6, BUFFER.long * 0.92, STEEL);
    round(BUFFER.wide * 0.92, BUFFER.long * 0.92, BUFFER.long, STEEL);
  }
  return { group, x, y, way, s };
}

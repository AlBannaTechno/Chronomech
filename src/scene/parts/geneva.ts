import { Group } from 'three/webgpu';
import { arborOf, type GenevaPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { capsule, circle } from '../../engine/outline';
import { atOther } from '../../engine/parts/beside';
import { shapeOf, shoulderOutline, wheelOutline } from '../../engine/parts/geneva';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, GOLD, STEEL } from './tones';

export const geneva: Builder<GenevaPart> = (p, { design, k, piece, bore, mount }) => {
  const { arm, pin, shoulder } = shapeOf(p);
  const w = p.width * k;
  const sized = (points: Vec2[]) => points.map(([x, y]): Vec2 => [x * k, y * k]);
  const hole = circle(bore, 48);
  // The arm lies below the wheel, with a heavy end across from the pin.
  const wide = Math.max(pin * 1.6, shoulder * 0.5);
  piece.add(
    extrude(sized(capsule(-shoulder * 0.5, 0, arm, 0, wide)), [hole], -w * 0.95, -w * 0.12, w * 0.08),
    CAST,
    0.36,
    0.9,
  );
  piece.add(extrude(sized(shoulderOutline(p)), [hole], -w * 0.12, w * 0.96, w * 0.06), STEEL, 0.32);
  piece.add(rod(pin * k, -w * 0.6, w * 1.15, 40), GOLD, 0.3).position.x = arm * k;
  mount();
  const wheel = new Group();
  wheel.userData.partId = p.id;
  const seat = new Group();
  const middle = p.at + p.width / 2;
  seat.position.z = (atOther({ ...p, at: middle }) - p.at) * k;
  const own = circle((arborOf(design, p.outId).diameter / 2) * k, 48);
  piece.add(extrude(sized(wheelOutline(p)), [own], -w * 0.4, w * 0.4, w * 0.08), '#c3b096', 0.36, 0.9, seat);
  piece.add(
    extrude(circle((arborOf(design, p.outId).diameter / 2) * 1.9 * k), [own], -w * 0.5, w * 0.7, w * 0.06),
    ...([STEEL, 0.32, 1, seat] as const),
  );
  wheel.add(seat);
  mount(wheel, p.outId);
};

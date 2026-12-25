import { Group } from 'three/webgpu';
import type { ClutchPart } from '../../engine/design';
import { circle } from '../../engine/outline';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { slide } from './slide';
import { CAST, LINING, STEEL } from './tones';

export const clutch: Builder<ClutchPart> = (p, { k, piece, bore, mount, tick }) => {
  const [r, half] = [p.radius * k, (p.width / 2) * k];
  const disc = (from: number, to: number, hex: string, radius = r, into?: Group) =>
    piece.add(
      extrude(circle(radius, 96), [circle(bore * 0.6, 32)], from, to, half * 0.05),
      hex,
      0.34,
      0.9,
      into,
    );
  const drive = new Group();
  disc(-half * 0.52, -half * 0.16, CAST, r, drive);
  disc(-half * 0.17, 0, LINING, r * 0.96, drive);
  piece.add(rod(bore * 1.9, -half, -half * 0.4, 48), STEEL, 0.32, 1, drive);
  const driven = new Group();
  disc(half * 0.01, half * 0.4, CAST, r, driven);
  piece.add(rod(bore * 1.9, half * 0.3, half, 48), STEEL, 0.32, 1, driven);
  for (const group of [drive, driven]) group.userData.partId = p.id;
  const holder = new Group();
  holder.add(drive);
  mount(holder);
  mount(driven, p.outId);
  tick(
    slide(p.id, p.engaged ? 0 : -half * 0.32, (z) => {
      drive.position.z = z;
    }),
  );
};

import { bodyOf, type GearPart } from '../../engine/design';
import { circle } from '../../engine/outline';
import { slipsOn } from '../../engine/setting';
import { buildGear } from '../gears';
import { extrude } from '../solids';
import type { Builder } from './bench';

export const gear: Builder<GearPart> = (p, { design, k, piece, bore, mount }) => {
  buildGear(piece, { ...p, module: p.module * k, width: p.width * k }, p.loose ? bore * 1.22 : bore);
  if (p.loose) {
    // A bronze bush says that it turns on its arbor.
    const half = (p.width / 2) * k;
    const bush = extrude(
      circle(bore * 1.24, 64),
      [circle(bore * 1.03, 64)],
      -half * 1.06,
      half * 1.06,
      half * 0.05,
    );
    piece.add(bush, '#b98f62', 0.34);
  }
  // The cannon pinion slips on its arbor when the hands are set.
  mount(piece.group, slipsOn(design, p.id) ? p.id : bodyOf(p));
};

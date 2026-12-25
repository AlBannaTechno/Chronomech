import { BoxGeometry, Group } from 'three/webgpu';
import type { GearPart, RackPart } from '../../engine/design';
import { pitchRadius } from '../../engine/gear';
import { barOf, pinionOf, rackOutline, rackPlace } from '../../engine/parts/rack';
import { simulation } from '../../state/simulation';
import { buildGear } from '../gears';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, STEEL } from './tones';

export const rack: Builder<RackPart> = (p, { k, piece, bore, mount, fix, tick }) => {
  const m = p.module * k;
  const whole = piece.group;
  const wheel: GearPart = {
    ...{ ...pinionOf(p), kind: 'gear', type: 'spur', id: '', name: '', arborId: '', at: 0 },
    ...{ module: m, width: p.width * k, material: 'steel', spokes: 0 },
  };
  buildGear(piece, wheel, bore);
  mount(whole);
  const side = new Group();
  side.userData.partId = p.id;
  side.rotation.z = (p.angle * Math.PI) / 180;
  const bar = new Group();
  side.add(bar);
  const half = (p.width / 2) * k;
  const outline = rackOutline(p).map(([x, y]): [number, number] => [x * k, y * k]);
  piece.add(extrude(outline, [], -half * 0.98, half * 0.98, m * 0.12), STEEL, 0.32, 1, bar);
  // Two shoes behind the bar keep it against the pinion.
  const { root, back } = barOf(p);
  const [behind, thick] = [(root + back) * k, back * 0.8 * k];
  const away = pitchRadius(pinionOf(p)) * k * 0.8;
  for (const end of [-1, 1]) {
    const shoe = piece.add(new BoxGeometry(thick, m * 7, half * 2.6), CAST, 0.45, 0.7, side);
    shoe.position.set(behind + thick / 2 + m * 0.1, end * away, 0);
    for (const face of [-1, 1]) {
      const lip = piece.add(new BoxGeometry(back * k * 1.4, m * 7, half * 0.28), CAST, 0.45, 0.7, side);
      lip.position.set(behind - back * k * 0.35, end * away, face * half * 1.16);
    }
  }
  fix(side);
  tick(() => {
    bar.position.y = rackPlace(p, simulation.position(p.arborId), simulation.turned(p.arborId)) * k;
  });
};

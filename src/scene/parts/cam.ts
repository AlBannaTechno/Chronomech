import { CatmullRomCurve3, Group, TubeGeometry, Vector3 } from 'three/webgpu';
import type { CamPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { camOutline, liftAt, rollerOf, stemOf } from '../../engine/parts/cam';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, GOLD, STEEL } from './tones';

export const cam: Builder<CamPart> = (p, { k, piece, bore, mount, fix, tick }) => {
  const half = (p.width / 2) * k;
  const edge = camOutline(p).map(([x, y]): Vec2 => [x * k, y * k]);
  piece.add(extrude(edge, [circle(bore, 48)], -half, half, half * 0.12), '#c9a47c', 0.3);
  piece.add(
    extrude(
      circle(Math.max(bore * 1.7, p.base * 0.45 * k)),
      [circle(bore, 48)],
      -half * 1.5,
      half * 1.5,
      0.4,
    ),
    STEEL,
  );
  mount();

  const side = new Group();
  side.userData.partId = p.id;
  side.rotation.z = (p.angle * Math.PI) / 180;
  const rider = new Group();
  const roller = rollerOf(p) * k;
  const stem = stemOf(p) * k;
  const thin = roller * 0.42;
  const wheel = piece.add(
    extrude(circle(roller, 64), [circle(thin * 0.5)], -half * 0.8, half * 0.8, 0.3),
    STEEL,
    0.28,
    1,
    rider,
  );
  piece.add(rod(thin * 0.6, -half * 1.35, half * 1.35, 24), GOLD, 0.34, 1, rider);
  // A fork holds the roller, and the rod goes on from there.
  const fork: Vec2[] = [
    [-thin * 0.9, -thin * 0.9],
    [roller * 1.35, -thin * 0.9],
    [roller * 1.35, thin * 0.9],
    [-thin * 0.9, thin * 0.9],
  ];
  for (const z of [-1, 1])
    piece.add(extrude(fork, [], half * 0.95, half * 1.25, 0.3), CAST, 0.4, 0.8, rider).position.z =
      z < 0 ? -half * 2.2 : 0;
  const along = (r: number, from: number, to: number, into: Group, hex: string) =>
    piece.add(rod(r, from, to, 32).rotateY(Math.PI / 2), hex, 0.32, 1, into);
  const collar = roller * 1.2;
  piece.add(
    extrude(circle(half * 1.25, 40), [], collar, collar + roller * 0.4, 0.3).rotateY(Math.PI / 2),
    ...([CAST, 0.4, 0.8, rider] as const),
  );
  along(thin, collar, stem + p.lift * k, rider, STEEL);
  // The bushing that guides the rod, and the spring between the two.
  const zero = (p.base + p.lift) * k + roller;
  const seat = zero + stem * 0.72;
  piece.add(
    extrude(circle(half * 1.35, 48), [circle(thin * 1.05, 32)], seat, seat + stem * 0.2, 0.4).rotateY(
      Math.PI / 2,
    ),
    ...([CAST, 0.42, 0.75, side] as const),
  );
  const coil = new Group();
  const turns = 6;
  const wire = new CatmullRomCurve3(
    Array.from({ length: turns * 12 + 1 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return new Vector3(i / (turns * 12), half * 0.92 * Math.cos(a), half * 0.92 * Math.sin(a));
    }),
  );
  const tube = new TubeGeometry(wire, turns * 24, half * 0.13, 8);
  piece.add(tube, '#8c8479', 0.35, 1, coil);
  side.add(rider, coil);
  fix(side);
  tick(() => {
    const angle = simulation.position(p.arborId);
    const place = p.base * k + roller + liftAt(p, angle).x * k;
    rider.position.x = place;
    wheel.rotation.z = (-angle * p.base) / rollerOf(p);
    const start = place + collar + roller * 0.4;
    coil.position.x = start;
    coil.scale.x = Math.max(1, seat - start);
  });
};

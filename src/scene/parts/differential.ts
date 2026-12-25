import { BoxGeometry, Group } from 'three/webgpu';
import type { DifferentialPart, GearPart } from '../../engine/design';
import { STANDARD_PRESSURE_ANGLE } from '../../engine/gear';
import { circle, spokeWindows } from '../../engine/outline';
import { cageOf } from '../../engine/parts/differential';
import { simulation } from '../../state/simulation';
import { buildGear } from '../gears';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, STEEL } from './tones';

export const differential: Builder<DifferentialPart> = (p, { k, piece, bore, mount, tick }) => {
  const m = p.module * k;
  const cage = cageOf(p);
  const [half, radius] = [cage.half * k, cage.radius * k];
  const [side, spider] = [(m * p.side) / 2, (m * p.spider) / 2];
  const whole = piece.group;
  const face = Math.hypot(side, spider) * 0.3;
  const bevel = (into: Group, teeth: number, mate: number, facing: 1 | -1, hole: number, bronze: boolean) => {
    const drawn: GearPart = {
      ...{
        kind: 'gear',
        type: 'bevel',
        id: '',
        name: '',
        arborId: '',
        at: 0,
        teeth,
        mateTeeth: mate,
        facing,
      },
      ...{ module: m, width: face, pressureAngle: STANDARD_PRESSURE_ANGLE, spokes: 0 },
      material: bronze ? 'brass' : 'steel',
    };
    Object.assign(piece, { group: into });
    buildGear(piece, drawn, hole);
    Object.assign(piece, { group: whole });
  };
  // Both shafts end in a bevel gear that looks at the middle of the cage.
  for (const [arborId, end] of [
    [p.leftId, -1],
    [p.rightId, 1],
  ] as const) {
    const shaft = new Group();
    const wheel = new Group();
    wheel.position.z = end * spider;
    bevel(wheel, p.side, p.spider, end === 1 ? -1 : 1, bore, false);
    shaft.add(wheel);
    shaft.userData.partId = p.id;
    mount(shaft, arborId);
  }
  // The cage: two ends, four bars, and a pin that carries the gears between them.
  const pin = m * p.spider * 0.13;
  const rib = m * 1.1;
  const reach = radius - rib;
  for (const [from, to] of [
    [-half, -half + rib],
    [half - rib, half],
  ] as const) {
    const holes = [
      circle(bore * 1.1, 40),
      ...spokeWindows(bore * 1.1 + rib, reach - rib * 0.4, 4, rib * 2.2, 0.4),
    ];
    piece.add(extrude(circle(radius, 96), holes, from, to, 0.4), CAST, 0.36, 0.9);
  }
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) * Math.PI) / 2;
    const bar = piece.add(new BoxGeometry(rib, rib * 2.4, 2 * half - rib), CAST, 0.36, 0.9);
    bar.position.set((radius - rib * 0.6) * Math.cos(a), (radius - rib * 0.6) * Math.sin(a), 0);
    bar.rotation.z = a;
  }
  piece.add(rod(pin, -radius * 0.99, radius * 0.99, 28).rotateY(Math.PI / 2), STEEL);
  for (const end of [-1, 1])
    piece.add(
      new BoxGeometry(rib, rib * 3, 2 * half - rib).translate(end * (radius - rib * 0.6), 0, 0),
      ...([CAST, 0.36, 0.9] as const),
    );
  const between = [1, -1].map((end) => {
    const seat = new Group();
    // Its own direction points outwards, along the pin.
    seat.rotation.y = (end * Math.PI) / 2;
    seat.position.x = end * side;
    const gear = new Group();
    bevel(gear, p.spider, p.side, -1, pin, true);
    seat.add(gear);
    whole.add(seat);
    return { gear, end };
  });
  mount();
  tick(() => {
    // Seen from the cage, both shafts turn by the same amount in opposite directions.
    const own = simulation.position(p.leftId) - simulation.position(p.arborId);
    for (const { gear, end } of between)
      gear.rotation.z = Math.PI / p.spider + (end * own * p.side) / p.spider;
  });
};

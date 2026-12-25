import { BoxGeometry, Group, SphereGeometry, Vector3 } from 'three/webgpu';
import { arborOf, type GovernorPart } from '../../engine/design';
import { circle } from '../../engine/outline';
import {
  atRest,
  enginesOf,
  governorSizes,
  heightsAt,
  opening,
  type Swing,
} from '../../engine/parts/governor';
import { upIn } from '../../engine/parts/lever';
import { valveAt } from '../../engine/parts/steam';
import { add, along, axisOf, cross, length, sub, type Vec3 } from '../../engine/space';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude, turned } from '../solids';
import type { Builder } from './bench';
import { CAST, GOLD, IRON, STEEL } from './tones';

export const governor: Builder<GovernorPart> = (
  p,
  { design, arbor, k, piece, bore, model, lift, fix, tick },
) => {
  const s = governorSizes(p);
  const up = upIn(design, arbor);
  const post = new Group();
  // The spindle points up, wherever its arbor points.
  if (up !== null)
    post.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(Math.cos(up), Math.sin(up), 0));
  const [foot, low, top, slim] = [s.foot * k, s.low * k, s.top * k, s.rod * k];
  // The housing of the small gears around the arbor, and the neck in which the spindle turns.
  if (up === null)
    piece.add(extrude(circle(foot, 72), [circle(bore, 48)], -foot, foot, foot * 0.12), IRON, 0.5, 0.75, post);
  else {
    const house = new Group();
    piece.add(
      extrude(circle(foot, 72), [circle(bore, 48)], -foot, foot, foot * 0.12),
      IRON,
      0.5,
      0.75,
      house,
    );
    for (const z of [-1, 1])
      piece.add(
        rod(bore * 1.5, z > 0 ? foot : -foot * 1.12, z > 0 ? foot * 1.12 : -foot, 48),
        GOLD,
        0.34,
        1,
        house,
      );
    fix(house);
  }
  piece.add(
    turned(
      [
        [0, foot * 0.7],
        [foot * 0.74, foot * 0.7],
        [slim * 2.4, low * 0.86],
        [slim * 2.4, low],
        [0, low],
      ],
      64,
    ),
    ...([IRON, 0.5, 0.75, post] as const),
  );

  const spin = new Group();
  piece.add(rod(slim, low, s.whole * k, 40), STEEL, 0.32, 1, spin);
  piece.add(
    turned(
      [
        [0, top + slim * 1.6],
        [slim * 1.5, top + slim * 1.6],
        [slim * 1.9, top],
        [slim * 1.5, top - slim * 1.6],
        [0, top - slim * 1.6],
      ],
      48,
    ),
    GOLD,
    0.32,
    1,
    spin,
  );
  piece.add(new SphereGeometry(slim * 1.5, 28, 20), GOLD, 0.32, 1, spin).position.z = s.whole * k;
  /** A pair of forks, as an arm of the length that all four have. */
  const arm = () => {
    const holder = new Group();
    for (const y of [-1, 1])
      piece.add(rod(slim * 0.36, 0, p.arm * k, 16), STEEL, 0.32, 1, holder).position.y = y * slim * 1.25;
    piece.add(rod(slim * 0.5, -slim * 1.7, slim * 1.7, 20), STEEL, 0.32, 1, holder).rotation.x = Math.PI / 2;
    spin.add(holder);
    return holder;
  };
  const sides = [-1, 1].map((way) => {
    const ball = piece.add(new SphereGeometry(s.ball * k, 48, 32), GOLD, 0.34, 1, spin);
    return { way, ball, upper: arm(), lower: arm() };
  });
  // The weight hangs under the sleeve, and below it is the groove in which the fork of the rocker runs.
  const sleeve = new Group();
  const [wide, high] = [s.wide * k, s.high * k];
  const edge = Math.min(high * 0.2, wide * 0.2);
  piece.add(
    turned(
      [
        [slim * 1.05, -high],
        [wide * 0.86, -high],
        [wide, edge - high],
        [wide, -edge],
        [wide * 0.86, 0],
        [slim * 1.05, 0],
      ],
      72,
    ),
    ...([CAST, 0.5, 0.7, sleeve] as const),
  );
  piece.add(rod(slim * 1.8, 0, slim * 0.9, 40), GOLD, 0.32, 1, sleeve);
  const groove = [
    [1.05, -2.6],
    [2.8, -2.6],
    [2.8, -1.9],
    [1.7, -1.9],
    [1.7, -0.8],
    [2.8, -0.8],
    [2.8, 0],
    [1.05, 0],
  ];
  piece.add(
    turned(
      groove.map(([r, z]): [number, number] => [slim * (r as number), slim * (z as number) - high]),
      56,
    ),
    ...([GOLD, 0.32, 1, sleeve] as const),
  );
  const fork = s.high + s.rod * 1.35;
  spin.add(sleeve);
  post.add(spin);
  fix(post);

  // A rocker beside the neck turns the way of the sleeve around, and a rod takes it to the valve of the engine.
  const away = s.wide * 1.1;
  const pivot = s.low + p.arm * 0.32;
  const rocker = new Group();
  const engines = enginesOf(design, p);
  const home = axisOf(arbor);
  const spot = along(home, p.at);
  /** From the engine side of the neck to the design, for a place beside the spindle and above the arbor. */
  const place = (x: number, z: number): Vec3 => {
    const across = home.d;
    const rise = up === null ? home.d : add(add([0, 0, 0], home.u, Math.cos(up)), home.v, Math.sin(up));
    const aside = up === null ? home.u : cross(rise, across);
    return add(add(spot, aside, x), rise, z);
  };
  const [first] = engines;
  const goal = first && valveAt(first, arborOf(design, first.arborId));
  const near = (x: number) => (goal ? length(sub(goal, place(x, 0))) : 0);
  const side = near(1) <= near(-1) ? 1 : -1;
  const links = engines.map((engine) => {
    const to = valveAt(engine, arborOf(design, engine.arborId));
    const group = new Group();
    group.userData.partId = p.id;
    const bar = piece.add(rod(slim * 0.42, 0, 1, 16), STEEL, 0.32, 1, group);
    const collar = piece.add(
      rod(engine.bore * k * 0.2, -engine.bore * k * 0.07, engine.bore * k * 0.07, 40),
      GOLD,
      0.34,
      1,
      group,
    );
    const arm = piece.add(rod(slim * 0.55, 0, away * k * 0.8, 20), GOLD, 0.34, 1, group);
    // Heights count from the governor, so that the rod stays whole while the levels move apart.
    const from = sub(to, [0, 0, spot[2]]);
    collar.position.set(from[0] * k, from[1] * k, from[2] * k);
    arm.position.copy(collar.position);
    arm.rotation.y = Math.PI / 2;
    model.add(group);
    lift(group, spot[2]);
    return { bar, arm, from: new Vector3(...from).multiplyScalar(k) };
  });
  if (first) {
    piece
      .add(new BoxGeometry(away * 1.25 * k, slim * 1.1, slim * 1.1), IRON, 0.5, 0.75, post)
      .position.set((side * away * 1.25 * k) / 2, 0, low * 0.93);
    piece.add(rod(slim * 0.5, 0, away * 2 * k, 20), STEEL, 0.32, 1, rocker);
    piece.add(rod(slim * 0.45, low * 0.93, pivot * k, 20), IRON, 0.5, 0.75, post).position.x =
      side * away * 1.2 * k;
    post.add(rocker);
  }

  tick(() => {
    const { angle } = simulation.inside<Swing>(p.id) ?? atRest();
    const now = heightsAt(p, angle);
    if (first) {
      // One end follows the sleeve, and it turns about the top of its little post.
      const held = now.sleeve - fork;
      const lean = Math.atan2(held - pivot, away * 1.2);
      rocker.position.set(0, 0, held * k);
      rocker.rotation.y = side * (Math.PI / 2) + side * lean;
      const end = place(side * away * 2 * Math.cos(lean), held - away * 2 * Math.sin(lean));
      const start = new Vector3(end[0] * k, end[1] * k, (end[2] - spot[2]) * k);
      for (const { bar, arm, from } of links) {
        const shut = 1 - opening(p, angle);
        arm.rotation.z = shut * (Math.PI / 4);
        const tip = new Vector3(0, 0, away * k * 0.8).applyEuler(arm.rotation).add(from);
        const way = tip.sub(start);
        bar.position.copy(start);
        bar.scale.set(1, 1, way.length());
        bar.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), way.normalize());
      }
    }
    spin.rotation.z = simulation.position(arbor.id) * p.gear;
    sleeve.position.z = now.sleeve * k;
    for (const { way, ball, upper, lower } of sides) {
      ball.position.set(way * (s.ear + now.out) * k, 0, now.ball * k);
      upper.position.set(way * s.ear * k, 0, s.top * k);
      upper.rotation.y = way * (Math.PI - angle);
      lower.position.set(way * s.ear * k, 0, now.sleeve * k);
      lower.rotation.y = way * angle;
    }
  });
};

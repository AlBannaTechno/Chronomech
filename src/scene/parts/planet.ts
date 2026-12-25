import { Group, SphereGeometry, TorusGeometry } from 'three/webgpu';
import type { PlanetPart } from '../../engine/design';
import { gearOutline, STANDARD_PRESSURE_ANGLE, type Vec2 } from '../../engine/gear';
import { circle, spokeWindows } from '../../engine/outline';
import {
  armOutline,
  armSizes,
  barAt,
  MOON_GEARS,
  MOON_TURNS,
  moonAt,
  moonOf,
  moonTrain,
  RING,
} from '../../engine/parts/planet';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude, turned } from '../solids';
import type { Builder } from './bench';
import { GOLD, SKY, STEEL, TAU } from './tones';

/** Satin paint, so that nothing on a planet shines. */
const PAINT = [0.62, 0] as const;

/** Broad bands around a ball, as a turned body: the profile is a circle that is cut at some heights. */
const zone = (r: number, from: number, to: number) => {
  const outside = Array.from({ length: 13 }, (_, i): Vec2 => {
    const a = Math.asin(from) + ((Math.asin(to) - Math.asin(from)) * i) / 12;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  return turned([[0, outside[0]?.[1] ?? 0], ...outside, [0, outside[12]?.[1] ?? 0]], 72);
};

export const planet: Builder<PlanetPart> = (p, { k, piece, bore, fix, tick }) => {
  const r = p.size * k;
  const sky = SKY[p.body];
  if (p.radius === 0) {
    const sun = new Group();
    piece.add(new SphereGeometry(r, 72, 48), sky, 0.42, 0.55, sun);
    piece.add(
      turned([
        [bore, -r * 1.12],
        [bore * 1.9, -r * 1.12],
        [bore * 1.5, -r * 0.9],
        [bore, -r * 0.9],
      ]),
      GOLD,
      0.34,
      1,
      sun,
    );
    fix(sun);
    return;
  }
  const [bar, level] = [(barAt(p) - p.at) * k, (barAt(p) - p.at + p.rise) * k];
  const half = (p.width / 2) * k;
  const out = p.radius * k;
  const { hub, foot, post } = armSizes(p, bore / k);
  const scaled = (loop: Vec2[]) => loop.map(([x, y]): Vec2 => [x * k, y * k]);
  const arm = new Group();
  piece.add(
    extrude(scaled(armOutline(p, bore / k)), [circle(bore, 64)], bar - half, bar + half, half * 0.3),
    ...([GOLD, 0.34, 1, arm] as const),
  );
  piece.add(
    extrude(circle(hub * k * 0.84, 72), [circle(bore, 64)], bar - half * 1.25, bar + half * 1.25, half * 0.2),
    STEEL,
    0.32,
    1,
    arm,
  );
  // The post stands in a small turned foot.
  const stem = post * k;
  const base = foot * k * 0.8;
  const step = half * 1.3;
  piece
    .add(
      turned(
        [
          [stem * 0.5, bar + half],
          [base, bar + half],
          [base * 0.96, bar + half + step * 0.4],
          [stem * 1.5, bar + half + step],
          [stem * 0.5, bar + half + step],
        ],
        48,
      ),
      ...([GOLD, 0.34, 1, arm] as const),
    )
    .position.set(out, 0, 0);
  piece.add(rod(stem, bar + half, level - r * 0.8, 32), STEEL, 0.3, 1, arm).position.x = out;

  const ball = new Group();
  ball.position.set(out, 0, level);
  arm.add(ball);
  if (p.body === 'jupiter') {
    const cuts = [-1, -0.62, -0.4, -0.16, 0.12, 0.36, 0.6, 1];
    cuts.slice(1).forEach((to, i) => {
      piece.add(zone(r, cuts[i] as number, to), i % 2 ? '#b89271' : sky, ...PAINT, ball);
    });
  } else piece.add(new SphereGeometry(r, 56, 40), sky, ...PAINT, ball);
  if (p.body === 'saturn') {
    const ring = new Group();
    for (const [from, to, hex] of [
      [1.28, 1.55, SKY.ring],
      [1.6, RING, sky],
    ] as const)
      piece.add(
        extrude(circle(r * to, 120), [circle(r * from, 120)], -r * 0.03, r * 0.03, r * 0.01),
        hex,
        0.55,
        0.2,
        ring,
      );
    ring.rotation.x = (26.7 / 360) * TAU;
    ball.add(ring);
    ball.rotation.z = -TAU / 8;
  }

  const wheels: { group: Group; turns: number; start: number }[] = [];
  let moon: Group | null = null;
  if (p.moon) {
    const g = MOON_GEARS;
    const { module, second, third, thick, lower, upper } = moonTrain(p);
    const cog = (
      x: number,
      z: number,
      teeth: number,
      turns: number,
      start: number,
      hole: number,
      hex: string,
    ) => {
      const group = new Group();
      const outline = scaled(gearOutline({ teeth, module, pressureAngle: STANDARD_PRESSURE_ANGLE }));
      const root = module * (teeth / 2 - 1.25) * k;
      const windows =
        teeth > 40 ? spokeWindows(Math.max(hole * 1.7, root * 0.2), root * 0.86, 5, root * 0.12, 0.3) : [];
      const t = (thick / 2) * k;
      piece.add(extrude(outline, [circle(hole, 40), ...windows], -t, t, t * 0.2), hex, 0.34, 1, group);
      group.position.set(x * k, 0, (z - p.at) * k);
      arm.add(group);
      wheels.push({ group, turns, start });
    };
    const small = g.still / g.small;
    const pin = module * 2.4 * k;
    cog(0, lower, g.still, -1, 0, bore * 1.1, GOLD);
    cog(second, lower, g.small, small, 0, pin, STEEL);
    cog(second, upper, g.large, small, 0, pin, GOLD);
    cog(third, upper, g.between, (-small * g.large) / g.between, Math.PI / g.between, pin, STEEL);
    cog(p.radius, upper, g.last, MOON_TURNS, 0, stem, STEEL);
    for (const x of [second, third])
      piece.add(rod(pin, bar + half, (upper + thick - p.at) * k, 24), STEEL, 0.3, 1, arm).position.x = x * k;
    // The Moon rides on a bent wire around the post.
    moon = new Group();
    const { orbit, size } = moonOf(p);
    const collar = extrude(circle(stem * 2, 40), [circle(stem, 40)], -r * 1.32, -r * 1.08, stem * 0.2);
    piece.add(collar, STEEL, 0.32, 1, moon);
    const wire = piece.add(rod(stem * 0.42, 0, 1, 20), STEEL, 0.3, 1, moon);
    const small2 = piece.add(new SphereGeometry(size * k, 36, 24), SKY.moon, 0.7, 0, moon);
    small2.position.set(orbit * k, 0, 0);
    moon.userData = { wire, ball: small2 };
    arm.add(moon);
    moon.position.set(out, 0, level);
    piece.add(new TorusGeometry(orbit * k, stem * 0.1, 8, 96), GOLD, 0.4, 1, moon).name = 'path';
  }
  fix(arm);

  tick(() => {
    const turn = simulation.turned(p.arborId);
    const a = (p.angle / 360) * TAU + turn;
    arm.rotation.z = a;
    for (const w of wheels) w.group.rotation.z = w.start + w.turns * a;
    if (!moon) return;
    // Its place counts from the stars, and the arm that carries it turns.
    const at = moonAt(p, turn);
    const [x, y, z] = [at.x * k, at.y * k, at.z * k];
    moon.rotation.z = -a;
    const { wire, ball: small } = moon.userData as { wire: Group; ball: Group };
    small.position.set(x, y, z);
    const low = -r * 1.2;
    const long = Math.hypot(x, y, z - low);
    wire.position.set(0, 0, low);
    wire.scale.set(1, 1, long);
    wire.rotation.set(0, 0, 0);
    wire.rotation.order = 'ZYX';
    wire.rotation.z = Math.atan2(y, x);
    wire.rotation.y = Math.acos((z - low) / long);
    const path = moon.getObjectByName('path');
    if (path) path.rotation.x = ((p.tilt ?? 5.1) / 360) * TAU;
  });
};

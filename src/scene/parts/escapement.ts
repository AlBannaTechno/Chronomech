import { Group, LatheGeometry, Vector2 } from 'three/webgpu';
import type { EscapementPart, Point } from '../../engine/design';
import { escapeWheelOutline, palletShapes } from '../../engine/escapement';
import { mainPlate } from '../../engine/frame';
import type { Vec2 } from '../../engine/gear';
import { capsule, circle, spokeWindows } from '../../engine/outline';
import { meshed } from '../../engine/parts/calendar';
import { cageShape } from '../../engine/parts/escapement';
import { anchorEnds, bobDepth } from '../../engine/pendulum';
import { balanceRim, cageOf, escapementPoints, escapementSpec } from '../../engine/regulator';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { Ribbon } from '../Ribbon';
import { extrude } from '../solids';
import type { Bench, Builder } from './bench';
import { cog } from './calendar';
import { BLUED, GARNET, GOLD, STEEL, TAU } from './tones';

export const escapement: Builder<EscapementPart> = (p, bench) => {
  const { design, k, piece, arbor, model, lift, tick } = bench;
  const cage = cageOf(p) && buildCage(p, bench);
  const spec = escapementSpec({ ...p, radius: p.radius * k });
  const { lever: leverAt, balance: balanceAt } = escapementPoints({ ...p, radius: p.radius * k });
  const lever = p.type === 'lever';
  const half = (p.width / 2) * k;
  const bore = (arbor.diameter / 2) * k;
  const home = new Group();
  if (cage) cage.add(home);
  else {
    home.position.set(arbor.x * k, arbor.y * k, 0);
    model.add(home);
    lift(home, p.at);
  }
  home.userData.partId = p.id;
  let turning: 1 | -1 | 0 = 0;
  const wheel = new Group();
  const pallets = new Group();
  pallets.position.set(leverAt.x, leverAt.y, 0);
  home.add(wheel, pallets);
  const thin = spec.radius / 15;
  const root = spec.radius * (lever ? 0.62 : 0.68);
  // The teeth and pallets are cut for one direction, which is known once the train runs.
  const cut = (way: 1 | -1) => {
    wheel.clear();
    pallets.clear();
    const shape = palletShapes(spec, way);
    const spokes = spokeWindows(Math.max(bore * 2, root * 0.25), root, lever ? 4 : 5, thin * 1.4, 0);
    piece.add(
      extrude(escapeWheelOutline(spec, way), spokes, -half, half, 0.2),
      lever ? STEEL : GOLD,
      0.32,
      1,
      wheel,
    );
    for (const [outline, [rx, ry]] of [
      [shape.entry, shape.entryRoot],
      [shape.exit, shape.exitRoot],
    ] as const) {
      piece.add(
        extrude(outline, [], -half - 0.5, half + 0.5, 0.1),
        lever ? GARNET : STEEL,
        0.3,
        lever ? 0.1 : 1,
        pallets,
      );
      piece.add(extrude(capsule(0, 0, rx, ry, thin), [], -half, half, 0.25), STEEL, 0.32, 1, pallets);
    }
    if (!lever) return;
    const [dx, dy] = [balanceAt.x - leverAt.x, balanceAt.y - leverAt.y];
    const tip = (Math.hypot(dx, dy) * 5) / 6;
    const fork = new Group();
    fork.rotation.z = Math.atan2(dy, dx);
    piece.add(extrude(capsule(0, 0, tip - 6, 0, thin * 0.8), [], -half, half, 0.25), STEEL, 0.32, 1, fork);
    for (const side of [1, -1])
      piece.add(
        extrude(
          [
            [tip - 8, side * 0.4],
            [tip - 4, side * 3.4],
            [tip + 1.4, side * 3.1],
            [tip + 1, side * 1.3],
            [tip - 3, side * 1.3],
          ],
          [],
          -half,
          half,
          0.2,
        ),
        STEEL,
        0.32,
        1,
        fork,
      );
    pallets.add(fork);
  };
  const swing = new Group();
  swing.userData.partId = p.id;
  if (lever) balance(p, bench, swing, home, balanceAt, cage !== null);
  else {
    const l = p.pendulum * k;
    // Behind the back plate it swings past all wheels and arbors. The arbor of the anchor carries it there.
    const { back, front } = anchorEnds(design, p);
    const behind = back === null ? -half - 6 : (back - p.at) * k;
    if (back === null) {
      swing.position.set(leverAt.x, leverAt.y, 0);
      home.add(swing);
    } else {
      const own = new Group();
      own.userData.partId = p.id;
      own.position.set(arbor.x * k, arbor.y * k, 0);
      swing.position.set(leverAt.x, leverAt.y, -behind);
      own.add(swing);
      model.add(own);
      lift(own, back, mainPlate(design)?.z);
    }
    piece.add(extrude(capsule(0, 4, 0, -l + 8, 1.5), [], behind - 1, behind + 1, 0.3), STEEL, 0.32, 1, swing);
    const bob: Vec2[] = Array.from({ length: 33 }, (_, i) => {
      const a = (i / 32) * Math.PI;
      return [p.bob * k * Math.sin(a) ** 0.8, bobDepth(p) * k * Math.cos(a)];
    });
    const lens = piece.add(
      new LatheGeometry(
        bob.map(([x, y]) => new Vector2(Math.max(0, x), y)),
        96,
      ),
      GOLD,
      0.34,
      1,
      swing,
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, -l, behind);
    const staff = rod(2, behind, front === null ? half + 3 : (front - p.at) * k, 24);
    piece.add(staff, STEEL, 0.32, 1, home).position.set(leverAt.x, leverAt.y, 0);
  }
  tick(() => {
    const action = simulation.action(p);
    if (action.turning !== turning) {
      turning = action.turning;
      cut(turning);
    }
    wheel.rotation.z = action.wheel;
    pallets.rotation.z = action.lever;
    swing.rotation.z = action.balance;
  });
};

/**
 * The cage of a tourbillon and the fixed wheel under it. Returns the group that turns with the cage, with its
 * zero at the escape wheel.
 */
function buildCage(p: EscapementPart, { k, piece, arbor, model, lift, tick }: Bench) {
  const sizes = cageOf(p) as NonNullable<ReturnType<typeof cageOf>>;
  const own = new Group();
  own.position.set(arbor.x * k, arbor.y * k, 0);
  own.userData.partId = p.id;
  model.add(own);
  lift(own, p.at);
  const w = p.width * k;
  const [r, m] = [sizes.radius * k, sizes.module * k];
  const z = (height: number) => (height - p.at) * k;
  const [fixed, floor, high] = [z(sizes.fixed), z(sizes.floor), z(sizes.high)];
  const still = cog(piece, own, p.fixedTeeth ?? 0, m, p.width * k, r * 0.24, 5);
  still.position.z = fixed;

  const cage = new Group();
  own.add(cage);
  const [edge, ...holes] = cageShape(r) as [Vec2[], ...Vec2[][]];
  piece.add(extrude(edge, holes, floor - w, floor, 0.25), STEEL, 0.32, 1, cage);
  // The roof is only three curved arms, so that the balance stays in sight.
  const roof = Array.from({ length: 3 }, (_, i) => (i * TAU) / 3 + Math.PI);
  for (const [i, a] of roof.entries()) {
    const arm = new Group();
    arm.rotation.z = a;
    cage.add(arm);
    piece.add(extrude(bow(r), [], high - w * 0.8, high, 0.3), i === 0 ? BLUED : STEEL, 0.32, 1, arm);
    const post = piece.add(rod(r * 0.035, floor - w, high + w * 0.1, 32), STEEL, 0.32, 1, arm);
    post.position.x = r * 0.95;
    const head = piece.add(rod(r * 0.055, high, high + w * 0.35, 32), BLUED, 0.34, 0.9, arm);
    head.position.x = r * 0.95;
  }
  piece.add(rod(r * 0.13, high - w * 0.8, high + w * 0.2, 48), GOLD, 0.34, 1, cage);
  piece.add(rod(r * 0.05, high, high + w * 0.35, 32), GARNET, 0.3, 0.1, cage);
  // Pinion and staff of the escape wheel go down through the floor to the fixed wheel.
  const roll = new Group();
  roll.position.set(sizes.wheel.x * k, sizes.wheel.y * k, 0);
  cage.add(roll);
  const long = (p.at - sizes.fixed) * k + w;
  const leaves = cog(piece, roll, sizes.roll, m, long, m);
  leaves.position.z = (fixed - w / 2 + w / 2) / 2;
  const teeth = p.fixedTeeth ?? 0;
  const way = Math.atan2(sizes.wheel.y, sizes.wheel.x);
  tick(() => {
    const turned = simulation.angle(arbor.id);
    cage.rotation.z = turned;
    leaves.rotation.z = meshed(0, teeth, sizes.roll, turned + way) - turned;
  });
  const home = new Group();
  home.position.set(sizes.wheel.x * k, sizes.wheel.y * k, 0);
  cage.add(home);
  return home;
}

/** An arm that swings out to the edge of the cage. */
function bow(r: number): Vec2[] {
  const at = (t: number, off: number): Vec2 => {
    const x = r * 0.95 * t;
    const y = r * 0.16 * Math.sin(Math.PI * t);
    return [x, y + off * r * (0.05 - 0.018 * t)];
  };
  const steps = Array.from({ length: 25 }, (_, i) => i / 24);
  return [...steps.map((t) => at(t, -1)), ...steps.reverse().map((t) => at(t, 1))];
}

function balance(
  p: EscapementPart,
  { k, piece, model, lift, tick }: Bench,
  swing: Group,
  home: Group,
  at: Point,
  caged: boolean,
) {
  const r = p.balanceRadius * k;
  const rim = balanceRim(p.balanceRadius);
  const half = (rim.height / 2) * k;
  const inner = r - rim.width * k;
  piece.add(extrude(circle(r, 160), [circle(inner, 160)], -half, half, 0.4), GOLD, 0.32, 1, swing);
  piece.add(
    extrude(
      circle(inner + 0.5, 160),
      spokeWindows(5, inner - 0.2, 3, r * 0.07, 0),
      -half * 0.45,
      half * 0.45,
      0.25,
    ),
    GOLD,
    0.32,
    1,
    swing,
  );
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) / 14) * TAU;
    const screw = piece.add(
      rod(1.5, 0, 2.2, 20).rotateY(Math.PI / 2),
      i % 7 === 3 ? BLUED : GOLD,
      0.3,
      1,
      swing,
    );
    screw.position.set(r * Math.cos(a), r * Math.sin(a), 0);
    screw.rotation.z = a;
  }
  const down = (p.at - p.balanceAt) * k;
  piece.add(rod(1.3, down - 4, half + 6, 24), STEEL, 0.32, 1, swing);
  piece.add(rod(4, half * 0.5, half + 2.4, 40), STEEL, 0.32, 1, swing);
  const reachTo = Math.hypot(at.x, at.y);
  piece.add(rod(reachTo / 14 + 1.6, down + 1.6, down + 3, 40), STEEL, 0.32, 1, swing);
  swing.position.set(at.x, at.y, 0);
  const level = new Group();
  level.add(swing);
  // The balance is on a level of its own, above the wheel it belongs to.
  level.position.set(home.position.x, home.position.y, 0);
  level.userData.partId = p.id;
  if (caged) {
    level.position.z = (p.balanceAt - p.at) * k;
    home.add(level);
  } else {
    model.add(level);
    lift(level, p.balanceAt);
  }
  const spring = new Ribbon(600, 0.36, 1.7);
  const strip = piece.add(spring.geometry, BLUED, 0.35, 1, level);
  strip.position.set(at.x, at.y, half + 3.4);
  const turns = 11;
  tick(() => {
    const a = simulation.action(p).balance;
    const breathe = 1 - 0.035 * Math.sin(a);
    spring.spiral(
      (t) => 3.6 + (r * 0.5 - 3.6) * t * (1 - (1 - breathe) * 4 * t * (1 - t)),
      (t) => a * (1 - t) + t * turns * TAU,
    );
  });
}

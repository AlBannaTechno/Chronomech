import { BoxGeometry, Group, Vector3 } from 'three/webgpu';
import { arborOf, type BoilerPart, type RailWheelPart, type SteamPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { capsule, circle } from '../../engine/outline';
import { faceOf, midOf, outward } from '../../engine/parts/rails';
import { startOf, steamAngle, steamPose, steamSide, steamSizes } from '../../engine/parts/steam';
import { rodsAt, valveGear, valvePose } from '../../engine/parts/valvegear';
import { analyse } from '../../state/analysis';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Bench } from './bench';
import { CAST, GOLD, IRON, STEEL, TAU } from './tones';

/** Around two circles of different size, for a rod. */
export const link = (length: number, wide: number, narrow: number): Vec2[] => {
  const lean = Math.asin((wide - narrow) / length);
  const edge = TAU / 4 - lean;
  const arc = (x: number, r: number, from: number, to: number) =>
    Array.from({ length: 21 }, (_, i): Vec2 => {
      const a = from + ((to - from) * i) / 20;
      return [x + r * Math.cos(a), r * Math.sin(a)];
    });
  return [...arc(length, narrow, -edge, edge), ...arc(0, wide, edge, TAU - edge)];
};

/**
 * An engine that pushes the pin of a rail wheel: the cylinder beside the frame, the rod, and the small rods that
 * move its valve, after Walschaerts. All of these go as they would in iron, from the angle of the wheel alone.
 */
export function onWheel(p: SteamPart, wheel: RailWheelPart, bench: Bench) {
  const { design, k, piece, arbor, fix, tick } = bench;
  const real = { ...p, bore: p.bore * k, stroke: wheel.crank * 2 * k, rod: steamSizes(p).rod * k };
  const { r, rod: long, link: reach, from, to, thick } = steamSizes(real);
  const b = real.bore;
  const turn = steamAngle(p, arbor);
  const up = steamSide(p, arbor);
  const out = outward(p.side ?? 'front');
  const way = analyse(design).train.way(arbor.id);

  const works = valveGear(b, r, long, (way * up) as 1 | -1);
  const { high, low, drop, foot, pivot, spindle, small } = works;

  // Here x runs from the axle to the cylinder, and z along the axle.
  const bed = new Group();
  bed.rotation.z = turn;
  bed.userData.partId = p.id;
  fix(bed);
  const own = () => {
    const group = new Group();
    group.userData.partId = p.id;
    bed.add(group);
    return group;
  };
  /** A box between two places. Heights are counted upwards, and depths away from the frame. */
  const box = (
    [x0, x1]: [number, number],
    [y0, y1]: [number, number],
    [z0, z1]: [number, number],
    hex: string,
    into = bed,
  ) => {
    const mesh = piece.add(
      new BoxGeometry(x1 - x0, y1 - y0, z1 - z0),
      hex,
      0.5,
      hex === STEEL ? 1 : 0.7,
      into,
    );
    mesh.position.set((x0 + x1) / 2, (up * (y0 + y1)) / 2, (out * (z0 + z1)) / 2);
    return mesh;
  };
  /** A round body along the cylinder, at a height. */
  const round = (radius: number, x0: number, x1: number, y: number, hex: string, into = bed) => {
    const mesh = piece.add(
      rod(radius, x0, x1, 72),
      hex,
      hex === GOLD || hex === STEEL ? 0.32 : 0.5,
      hex === GOLD || hex === STEEL ? 1 : 0.7,
      into,
    );
    mesh.rotation.y = TAU / 4;
    mesh.position.y = up * y;
    return mesh;
  };
  /** A pin through moving parts, between two depths. */
  const pin = (radius: number, x: number, y: number, z0: number, z1: number, into = bed, hex = STEEL) => {
    const [a, c] = [out * z0, out * z1];
    const mesh = piece.add(rod(radius, Math.min(a, c), Math.max(a, c), 36), hex, 0.32, 1, into);
    mesh.position.set(x, up * y, 0);
    return mesh;
  };

  // ---------------------------------------------------------------- the cylinder, with its valve on top

  const [near, far] = [from + thick * 0.5, to - thick * 0.5];
  const face = Math.abs(p.at - faceOf(design, p.side ?? 'front')) * k;
  box([near + b * 0.1, far - b * 0.1], [-b * 0.28, high], [-face, 0], CAST);
  box([near + b * 0.06, far - b * 0.06], [0, high], [-b * 0.3, b * 0.3], CAST);
  round(b * 0.6, near, far, 0, CAST);
  round(b * 0.3, near - b * 0.06, far + b * 0.06, high, CAST);
  for (const x of [near + (far - near) * 0.16, near + (far - near) * 0.84]) {
    round(b * 0.615, x - b * 0.03, x + b * 0.03, 0, GOLD);
    round(b * 0.315, x - b * 0.025, x + b * 0.025, high, GOLD);
  }
  for (const [x, way] of [
    [near, -1],
    [far, 1],
  ] as const) {
    round(b * 0.68, Math.min(x, x + way * thick * 0.3), Math.max(x, x + way * thick * 0.3), 0, IRON);
    const cover = x + way * thick * 0.6;
    round(b * 0.4, Math.min(x, cover), Math.max(x, cover), 0, IRON);
    const end = x + way * b * 0.06;
    round(b * 0.36, Math.min(end, end + way * b * 0.08), Math.max(end, end + way * b * 0.08), high, IRON);
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * TAU;
      const nut = round(
        b * 0.032,
        Math.min(x, x + way * thick * 0.48),
        Math.max(x, x + way * thick * 0.48),
        0,
        STEEL,
      );
      nut.position.y = b * 0.55 * Math.cos(a);
      nut.position.z = b * 0.55 * Math.sin(a);
    }
  }
  round(b * 0.15, near - thick * 0.9, near, 0, GOLD);
  round(b * 0.1, near - b * 0.3, near, high, GOLD);
  // The pipe that brings the steam from the boiler.
  const drum = design.parts.find((q): q is BoilerPart => q.kind === 'boiler');
  const middle = (near + far) / 2;
  const start = new Vector3(middle, up * high, 0);
  const end = new Vector3(middle, up * high * 1.6, 0);
  if (drum) {
    const home = arborOf(design, drum.arborId);
    end.y = up * (home.y + drum.y - arbor.y) * k;
    end.z = (midOf(design) - p.at) * k + out * drum.radius * 0.9 * k;
  }
  const pipe = piece.add(rod(b * 0.13, 0, start.distanceTo(end), 40), GOLD, 0.36, 1, bed);
  pipe.position.copy(start);
  pipe.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), end.clone().sub(start).normalize());

  // ---------------------------------------------------------------- the bars that keep the crosshead straight

  const guide = long - r - b * 0.45;
  for (const s of [-1, 1])
    box([guide, near], [s * b * 0.36 - b * 0.05, s * b * 0.36 + b * 0.05], [-b * 0.13, b * 0.13], STEEL);
  for (const s of [-1, 1])
    box(
      [guide - b * 0.05, guide + b * 0.05],
      [-b * 0.44, b * 0.44],
      [s * b * 0.19 - b * 0.035, s * b * 0.19 + b * 0.035],
      IRON,
    );

  // ---------------------------------------------------------------- the small rods of the valve

  const depth = { arm: b * 0.2, link: b * 0.28, rods: b * 0.37, lever: b * 0.45 };

  const beam = pivot.y + b * 0.16;
  box([pivot.x - b * 0.09, near + b * 0.12], [beam - b * 0.05, beam + b * 0.05], [-b * 0.07, b * 0.07], IRON);
  box([near, near + b * 0.12], [high, beam], [-b * 0.07, b * 0.07], IRON);
  box([guide - b * 0.05, guide + b * 0.05], [b * 0.36, beam], [-b * 0.07, b * 0.07], IRON);
  box([pivot.x - b * 0.09, pivot.x + b * 0.09], [pivot.y - b * 0.09, beam], [-b * 0.07, b * 0.07], IRON);
  pin(b * 0.045, pivot.x, pivot.y, 0, depth.link + b * 0.06);

  /** A flat bar between two joints, which are given anew for each frame. */
  const bar = (length: number, wide: number, z: number, half: number) => {
    const group = own();
    const shape = extrude(capsule(0, 0, length, 0, wide), [], -half, half, half * 0.3);
    piece.add(shape, STEEL, 0.34, 1, group);
    for (const x of [0, length]) {
      piece.add(rod(wide * 1.45, -half * 1.4, half * 1.4, 40), STEEL, 0.34, 1, group).position.x = x;
      piece.add(rod(wide * 0.7, -half * 1.9, half * 1.9, 32), GOLD, 0.32, 1, group).position.x = x;
    }
    return (x0: number, y0: number, x1: number, y1: number) => {
      group.position.set(x0, up * y0, out * z);
      group.rotation.z = Math.atan2(up * (y1 - y0), x1 - x0);
    };
  };
  const flat = b * 0.028;
  const put = {
    eccentric: bar(works.eccentric, b * 0.05, depth.rods, flat),
    radius: bar(works.radius, b * 0.045, depth.rods, flat),
    union: bar(works.union, b * 0.04, depth.rods, flat),
    lever: bar(works.lever, b * 0.045, depth.lever, flat),
  };
  const swing = own();
  const slot = capsule(0, up * drop * 1.05, 0, -up * drop * 1.05, b * 0.05);
  const outline = [...capsule(0, up * drop * 1.25, 0, -up * foot, b * 0.11)];
  piece.add(extrude(outline, [slot], -flat * 1.6, flat * 1.6, flat * 0.4), CAST, 0.42, 0.85, swing);
  pin(b * 0.05, 0, -drop, -flat * 2, depth.rods - depth.link, swing, GOLD);
  pin(b * 0.05, 0, -foot, -flat * 2, depth.rods - depth.link, swing);
  swing.position.set(pivot.x, up * pivot.y, out * depth.link);

  // ---------------------------------------------------------------- the rod, the crosshead and the piston

  const arm = own();
  const half = b * 0.1;
  piece.add(
    extrude(link(long, b * 0.17, b * 0.12), [circle(b * 0.12, 40)], -half, half, b * 0.03),
    STEEL,
    0.34,
    1,
    arm,
  );
  // A groove on both faces makes it light.
  const groove = link(long * 0.76, b * 0.095, b * 0.062);
  for (const s of [-1, 1])
    piece.add(
      extrude(groove, [], s * half - b * 0.004, s * half + b * 0.004, 0),
      IRON,
      0.6,
      0.7,
      arm,
    ).position.x = long * 0.12;
  for (const [x, size] of [
    [0, b * 0.25],
    [long, b * 0.18],
  ] as const) {
    piece.add(
      extrude(circle(size, 56), [], -half * 1.3, half * 1.3, b * 0.03),
      STEEL,
      0.34,
      1,
      arm,
    ).position.x = x;
    piece.add(rod(size * 0.62, -half * 1.36, half * 1.36, 48), GOLD, 0.32, 1, arm).position.x = x;
  }
  const cross = own();
  for (const s of [-1, 1])
    box(
      [-b * 0.26, b * 0.26],
      [-b * 0.3, b * 0.3],
      [s * b * 0.185 - b * 0.045, s * b * 0.185 + b * 0.045],
      CAST,
      cross,
    );
  box([b * 0.18, b * 0.28], [-b * 0.2, b * 0.2], [-b * 0.2, b * 0.2], CAST, cross);
  pin(b * 0.09, 0, 0, -b * 0.26, b * 0.27, cross);
  round(b * 0.085, b * 0.2, reach, 0, STEEL, cross);
  // An arm that hangs from it takes the lower end of the lever along.
  box([-b * 0.05, b * 0.05], [-low - b * 0.05, 0], [b * 0.23, b * 0.29], CAST, cross);
  pin(b * 0.045, 0, -low, b * 0.23, depth.rods + b * 0.03, cross);
  const valve = own();
  round(b * 0.05, 0, near - spindle + (far - near) * 0.3, high, STEEL, valve);
  box([-b * 0.09, b * 0.09], [high - b * 0.08, high + b * 0.08], [-b * 0.08, b * 0.08], CAST, valve);
  pin(b * 0.04, 0, high, 0, depth.lever + flat * 2, valve);

  // A small crank on the end of the pin goes round a quarter of a turn from the large one.
  const back = own();
  const tip = { x: r, y: 0 };
  const quarter = up * works.quarter;
  const small0 = { x: small * Math.cos(quarter), y: small * Math.sin(quarter) };
  const crank = capsule(tip.x, tip.y, small0.x, small0.y, b * 0.075);
  const [z0, z1] = [out * b * 0.145, out * b * 0.28];
  piece.add(extrude(crank, [], Math.min(z0, z1), Math.max(z0, z1), b * 0.02), CAST, 0.42, 0.85, back);
  piece.add(
    rod(b * 0.12, Math.min(z0, z1 * 1.08), Math.max(z0, z1 * 1.08), 40),
    STEEL,
    0.34,
    1,
    back,
  ).position.x = r;
  const knob = piece.add(rod(b * 0.045, -b * 0.08, b * 0.08, 32), STEEL, 0.32, 1, back);
  knob.position.set(small0.x, small0.y, out * (depth.rods - b * 0.04));

  const first = startOf(p, design, way);
  tick(() => {
    const angle = first + simulation.turned(arbor.id);
    const pose = steamPose(real, angle);
    arm.position.set(pose.pin.x, pose.pin.y, 0);
    arm.rotation.z = -pose.lean;
    cross.position.x = pose.cross;
    back.rotation.z = angle;

    const now = valvePose(works, up * angle, pose.cross);
    const rods = rodsAt(now);
    for (const name of ['eccentric', 'radius', 'union', 'lever'] as const) {
      const [from, to] = rods[name];
      put[name](from.x, from.y, to.x, to.y);
    }
    swing.rotation.z = up * (now.down + TAU / 4);
    valve.position.x = now.valve;
  });
}

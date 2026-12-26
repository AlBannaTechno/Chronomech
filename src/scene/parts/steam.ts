import { BoxGeometry, Group, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three/webgpu';
import { seatUnder } from '../../engine/compose';
import type { SteamPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { governorOf } from '../../engine/parts/governor';
import { START, steamAngle, steamPose, steamSide, steamSizes } from '../../engine/parts/steam';
import { along, axisOf } from '../../engine/space';
import { analyse } from '../../state/analysis';
import { useReadings } from '../../state/readings';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, GOLD, IRON, OAK, STEEL, TAU } from './tones';
import { upOf } from './up';

/** Crank angle by which the valve runs ahead of the piston. */
const LEAD = (118 / 360) * TAU;

/** Around two circles of different size, for a rod. */
const link = (length: number, wide: number, narrow: number): Vec2[] => {
  const lean = Math.asin((wide - narrow) / length);
  const edge = TAU / 4 - lean;
  const arc = (x: number, r: number, from: number, to: number) =>
    Array.from({ length: 21 }, (_, i): Vec2 => {
      const a = from + ((to - from) * i) / 20;
      return [x + r * Math.cos(a), r * Math.sin(a)];
    });
  return [...arc(length, narrow, -edge, edge), ...arc(0, wide, edge, TAU - edge)];
};

export const steam: Builder<SteamPart> = (p, { design, k, piece, arbor, bore: shaft, fix, tick }) => {
  const sizes = steamSizes({ ...p, bore: p.bore * k, stroke: p.stroke * k });
  const { r, rod: long, link: reach, from, to, wall, thick } = sizes;
  const b = p.bore * k;
  const turn = steamAngle(p, arbor);
  const way = analyse(design).train.way(arbor.id);
  // Here x runs from the arbor to the cylinder, and z along the arbor.
  const bed = new Group();
  bed.rotation.z = turn;
  bed.userData.partId = p.id;
  fix(bed);
  const lying = arbor.lying !== undefined;
  let into: Group = bed;
  const box = (size: [number, number, number], at: [number, number, number], hex: string, metal = 0.7) => {
    const mesh = piece.add(new BoxGeometry(...size), hex, metal > 0 ? 0.5 : 0.8, metal, into);
    mesh.position.set(...at);
    return mesh;
  };
  /** A round body along the cylinder. */
  const round = (
    radius: number,
    x0: number,
    x1: number,
    hex: string,
    rough: number,
    metal: number,
    group = bed,
  ) => {
    const mesh = piece.add(rod(radius, x0, x1, 72), hex, rough, metal, group);
    mesh.rotation.y = TAU / 4;
    return mesh;
  };

  // The cylinder, clad in oak staves with brass bands, between two iron covers.
  const [near, far] = [from + thick * 0.5, to - thick * 0.5];
  round(b * 0.6, near, far, CAST, 0.5, 0.7);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU;
    const stave = piece.add(new BoxGeometry((far - near) * 0.84, b * 0.128, b * 0.05), OAK, 0.75, 0, bed);
    stave.position.set((near + far) / 2, b * 0.6 * Math.cos(a), b * 0.6 * Math.sin(a));
    stave.rotation.x = a + TAU / 4;
  }
  for (const s of [0.18, 0.82]) {
    const x = near + (far - near) * s;
    round(b * 0.632, x - b * 0.045, x + b * 0.045, GOLD, 0.32, 1);
  }
  for (const [x, out] of [
    [near, -1],
    [far, 1],
  ] as const) {
    round(b * 0.7, x - thick * 0.22, x + thick * 0.22, IRON, 0.5, 0.75);
    round(b * 0.42, x, x + out * thick * 0.55, IRON, 0.5, 0.75);
    for (let i = 0; i < 10; i++) {
      const a = ((i + 0.5) / 10) * TAU;
      const nut = round(b * 0.035, 0, out * thick * 0.42, STEEL, 0.34, 1);
      nut.position.set(x, b * 0.61 * Math.cos(a), b * 0.61 * Math.sin(a));
    }
  }
  round(b * 0.17, near - thick * 1.1, near, GOLD, 0.32, 1);

  // The chest beside it, in which the valve slides, and the pipe that brings the steam.
  const side = steamSide(p, arbor);
  const chest = b * 0.86;
  box([(far - near) * 0.6, b * 0.42, b * 0.62], [(near + far) / 2, side * chest, 0], IRON, 0.75);
  box([(far - near) * 0.64, b * 0.07, b * 0.7], [(near + far) / 2, side * (chest + b * 0.2), 0], CAST, 0.75);
  const pipe = piece.add(rod(b * 0.13, 0, b * 0.75, 40), GOLD, 0.34, 1, bed);
  pipe.rotation.x = -side * (TAU / 4);
  pipe.position.set((near + far) / 2, side * chest, 0);
  const collar = piece.add(new TorusGeometry(b * 0.15, b * 0.04, 12, 40), GOLD, 0.34, 1, bed);
  collar.rotation.x = TAU / 4;
  collar.position.set((near + far) / 2, side * (chest + b * 0.72), 0);

  // Two bars that keep the crosshead straight.
  const start = long - r - b * 0.45;
  for (const s of [-1, 1]) {
    box([near - start, b * 0.1, b * 0.26], [(near + start) / 2, s * b * 0.36, 0], STEEL, 1);
    box([b * 0.12, b * 0.16, b * 0.32], [start, s * b * 0.36, 0], IRON);
  }

  // Feet, from the cylinder to what is under it.
  const base = axisOf(arbor);
  const spot = (x: number) => {
    const o = along(base, p.at);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return [0, 1, 2].map(
      (i) => (o[i] as number) + (x / k) * ((base.u[i] as number) * c + (base.v[i] as number) * s),
    );
  };
  for (const [x, wide, body] of [
    [near + (far - near) * 0.2, b * 0.36, b * 0.5],
    [near + (far - near) * 0.8, b * 0.36, b * 0.5],
    [start, b * 0.16, b * 0.3],
  ] as const) {
    const [px = 0, py = 0, pz = 0] = spot(x);
    const seat = seatUnder(design, { x: px, y: py }, pz - (wall / k) * 0.9);
    if (seat === null) continue;
    const drop = (pz - seat) * k;
    const foot = new Group();
    foot.position.x = x;
    if (lying) foot.rotation.z = -turn - TAU / 4;
    else foot.rotation.x = TAU / 4;
    into = foot;
    // Away from the plate is up, along y.
    box([wide, drop - body, b * 0.95], [0, -(drop + body) / 2, 0], IRON);
    box([wide * 1.5, b * 0.12, b * 1.2], [0, -drop + b * 0.06, 0], IRON);
    bed.add(foot);
  }
  into = bed;

  // What moves: crank, rod, crosshead with piston rod, valve rod.
  const [back, front] = [-b * 0.6, -b * 0.3];
  const disc = new Group();
  disc.userData.partId = p.id;
  const heavy = circle(r * 1.24, 128);
  piece.add(
    extrude(heavy, [circle(Math.min(shaft, r * 0.5), 40)], back, front, b * 0.03),
    IRON,
    0.5,
    0.75,
    disc,
  );
  piece.add(extrude(circle(r * 0.42, 64), [], front, front + b * 0.06, b * 0.02), CAST, 0.5, 0.75, disc);
  piece.add(rod(b * 0.13, front, b * 0.24, 40), STEEL, 0.32, 1, disc).position.x = r;
  bed.add(disc);
  const arm = new Group();
  arm.userData.partId = p.id;
  const flat = b * 0.1;
  piece.add(
    extrude(link(long, b * 0.17, b * 0.11), [circle(b * 0.13, 40)], -flat, flat, b * 0.03),
    STEEL,
    0.34,
    1,
    arm,
  );
  for (const [x, size] of [
    [0, b * 0.25],
    [long, b * 0.19],
  ] as const) {
    const end = extrude(circle(size, 56), [circle(b * 0.12, 40)], -flat * 1.35, flat * 1.35, b * 0.03);
    piece.add(end, GOLD, 0.32, 1, arm).position.x = x;
  }
  bed.add(arm);
  const cross = new Group();
  cross.userData.partId = p.id;
  into = cross;
  box([b * 0.52, b * 0.6, b * 0.12], [0, 0, -b * 0.19], CAST);
  box([b * 0.52, b * 0.6, b * 0.12], [0, 0, b * 0.19], CAST);
  piece.add(rod(b * 0.09, -b * 0.28, b * 0.28, 32), STEEL, 0.32, 1, cross);
  round(b * 0.085, b * 0.2, reach, STEEL, 0.28, 1, cross);
  bed.add(cross);
  const valve = new Group();
  valve.userData.partId = p.id;
  round(b * 0.05, r * 0.4, near + (far - near) * 0.25, STEEL, 0.3, 1, valve).position.set(0, side * chest, 0);
  into = valve;
  box([b * 0.16, chest - b * 0.1, b * 0.1], [r * 0.4, (side * (chest + b * 0.1)) / 2, -b * 0.2], CAST);
  bed.add(valve);
  into = bed;

  // The governor: two balls that swing out as it runs faster, and shut the steam.
  const up = upOf(design, arbor);
  const post = new Group();
  const aim = up === null ? new Vector3(0, 0, 1) : new Vector3(Math.cos(up - turn), Math.sin(up - turn), 0);
  post.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), aim));
  const mid = (near + far) / 2 - (far - near) * 0.22;
  const outward = up === null ? 0 : b * 0.62;
  post.position.set(mid, aim.y * outward, up === null ? b * 0.62 : 0);
  if (up !== null && Math.abs(aim.y) > 0.5 && Math.sign(aim.y) === side) post.position.x = near - thick;
  piece.add(rod(b * 0.06, 0, b * 1.25, 32), STEEL, 0.32, 1, post);
  piece.add(rod(b * 0.13, 0, b * 0.18, 40), IRON, 0.5, 0.75, post);
  const spin = new Group();
  piece.add(rod(b * 0.1, b * 1.17, b * 1.27, 32), GOLD, 0.32, 1, spin);
  const arms = [0, TAU / 2].map((a) => {
    const swing = new Group();
    const holder = new Group();
    holder.rotation.z = a;
    holder.position.z = b * 1.22;
    piece.add(rod(b * 0.028, -b * 0.62, 0, 16), STEEL, 0.32, 1, swing);
    piece.add(new SphereGeometry(b * 0.13, 40, 28), GOLD, 0.32, 1, swing).position.z = -b * 0.66;
    holder.add(swing);
    spin.add(holder);
    return swing;
  });
  const sleeve = piece.add(rod(b * 0.095, -b * 0.06, b * 0.06, 32), GOLD, 0.32, 1, post);
  post.add(spin);
  post.userData.partId = p.id;
  // Real balls on an arbor take its place.
  if (!governorOf(design, arbor.id)) bed.add(post);

  let speed = 0;
  tick(() => {
    const angle = simulation.turned(arbor.id) + way * START;
    const pose = steamPose({ ...p, bore: p.bore * k, stroke: p.stroke * k }, angle);
    disc.rotation.z = angle;
    arm.position.set(pose.pin.x, pose.pin.y, 0);
    arm.rotation.z = -pose.lean;
    cross.position.x = pose.cross;
    valve.position.x = r * 0.3 * Math.cos(angle + way * LEAD);
    const rpm = Math.abs(useReadings.getState().arbors[arbor.id]?.rpm ?? 0);
    speed += (Math.min(1.1, rpm / p.rpm) - speed) * 0.08;
    spin.rotation.z = angle * 2.5;
    const open = 0.28 + 0.62 * speed ** 2;
    for (const swing of arms) swing.rotation.y = -open;
    sleeve.position.z = b * (0.32 + 0.34 * open);
  });
};

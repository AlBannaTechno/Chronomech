import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  TorusGeometry,
} from 'three/webgpu';
import type { Vec2 } from '../engine/gear';
import type { Machine } from '../engine/machine';
import { frameMetal } from './materials';
import { capsule, circle, extrude, spokeWindows } from './solids';

/** Cylinder along z between two depths. */
export function rod(radius: number, z0: number, z1: number, segments = 64): BufferGeometry {
  return new CylinderGeometry(radius, radius, z1 - z0, segments)
    .rotateX(Math.PI / 2)
    .translate(0, 0, (z0 + z1) / 2);
}

export function solid(geometry: BufferGeometry, material: Material): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

type Point = { x: number; y: number };
const separation = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Skeleton plate: arms run shaft to shaft, and from each pillar to its two nearest shafts. */
export function framePlate(
  machine: Machine,
  arm: number,
  boss: number,
  z0: number,
  z1: number,
  material: Material,
) {
  const group = new Group();
  const add = (outline: Vec2[], inset = 0) =>
    group.add(solid(extrude(outline, [], z0 + inset, z1 - inset, 0.8), material));
  machine.shafts.slice(1).forEach((s, i) => {
    const previous = machine.shafts[i] as Point;
    add(capsule(previous.x, previous.y, s.x, s.y, arm));
  });
  for (const p of machine.pillars) {
    const nearest = [...machine.shafts].sort((a, b) => separation(a, p) - separation(b, p)).slice(0, 2);
    for (const s of nearest) add(capsule(p.x, p.y, s.x, s.y, arm * 0.62), 0.4);
  }
  for (const p of [...machine.shafts, ...machine.pillars.map((q) => ({ ...q, small: true }))]) {
    const r = 'small' in p ? boss * 0.72 : boss;
    add(
      circle(r, 64).map(([x, y]): Vec2 => [x + p.x, y + p.y]),
      -0.8,
    );
  }
  return group;
}

/** Garnet bearing in a bronze collar, as in a watch plate. */
export function jewel(boreRadius: number) {
  const group = new Group();
  group.add(solid(new TorusGeometry(boreRadius + 1.6, 1.5, 16, 64), frameMetal('#7d2f2a', 0.3, 0.1)));
  group.add(solid(new TorusGeometry(boreRadius + 4, 0.9, 12, 64), frameMetal('#b99c74', 0.32)));
  return group;
}

/** Open-frame motor with its copper windings on show. */
export function motorBody() {
  const group = new Group();
  const shell = frameMetal('#a0978d', 0.36);
  const trim = frameMetal('#c9c3ba', 0.32);
  const copper = frameMetal('#b0714c', 0.36);
  const vents = spokeWindows(15, 24, 12, 3.4, 0);

  group.add(solid(extrude(circle(32), vents, 0, 6, 0.8), shell));
  group.add(solid(extrude(circle(32), vents, 56, 62, 0.8), shell));
  group.add(solid(extrude(circle(32.8), [circle(30)], 5, 9, 0.5), trim));
  group.add(solid(extrude(circle(32.8), [circle(30)], 53, 57, 0.5), trim));
  // Stacked steel laminations, the ribbed belt around the middle of a real motor.
  for (let z = 13; z <= 49; z += 3) {
    group.add(solid(extrude(circle(31, 96), [circle(27.5, 96)], z - 0.95, z + 0.95, 0.25), shell));
  }
  for (let i = 0; i < 12; i++) {
    const coil = new Group();
    const winding = solid(new TorusGeometry(1, 0.3, 10, 36), copper);
    winding.scale.set(23, 5.2, 8);
    winding.rotation.set(0, Math.PI / 2, 0);
    winding.position.set(22, 0, 31);
    coil.add(winding);
    coil.rotation.z = (i / 12) * Math.PI * 2;
    group.add(coil);
  }

  const rotor = new Group();
  rotor.add(solid(rod(12, 7, 55), frameMetal('#b8b2aa', 0.3)));
  group.add(rotor);
  return { group, rotor };
}

/** Magnetic brake: a drilled steel disc held between two fixed calipers. */
export function brakeUnit() {
  const disc = new Group();
  const holes = [31, 41].flatMap((radius, ring) =>
    Array.from({ length: 24 }, (_, i): Vec2[] => {
      const a = ((i + ring * 0.5) / 24) * Math.PI * 2;
      return circle(1.7, 20).map(([x, y]): Vec2 => [x + radius * Math.cos(a), y + radius * Math.sin(a)]);
    }),
  );
  const plate = extrude(circle(50), [circle(22), ...holes], 0, 4, 0.5);
  disc.add(solid(plate, frameMetal('#b9b4ac', 0.3, 1)));
  const hat = extrude(circle(23), spokeWindows(11, 19, 6, 4, 0), -1.5, 5.5, 0.6);
  disc.add(solid(hat, frameMetal('#857b71', 0.36)));

  const calipers = new Group();
  const body = frameMetal('#7d4c3e', 0.45, 0.5);
  for (const angle of [0.55, 0.55 + Math.PI]) {
    const caliper = new Group();
    const shoe = extrude(
      Array.from({ length: 64 }, (_, i): Vec2 => {
        const a = (i / 64) * Math.PI * 2;
        const round = (v: number) => Math.sign(v) * Math.abs(v) ** 0.3;
        return [44 + 10 * round(Math.cos(a)), 13 * round(Math.sin(a))];
      }),
      [],
      0,
      4.5,
      0.8,
    );
    const front = solid(shoe, body);
    front.position.z = 5.5;
    const rear = solid(shoe, body);
    rear.position.z = -6;
    const bridge = solid(new BoxGeometry(4, 20, 14), body);
    bridge.position.set(53, 0, 2);
    caliper.add(front, rear, bridge);
    caliper.rotation.z = angle;
    calipers.add(caliper);
  }
  return { disc, calipers };
}

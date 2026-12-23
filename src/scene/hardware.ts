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
import { circle, spokeWindows } from '../engine/outline';
import { frameMetal } from './materials';
import { extrude } from './solids';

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

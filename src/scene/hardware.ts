import {
  BoxGeometry,
  type BufferGeometry,
  type Color,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  TorusGeometry,
} from 'three/webgpu';
import type { Vec2 } from '../engine/gear';
import type { Machine } from '../engine/machine';
import { emitter, plainMetal } from './materials';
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

/** Synthetic ruby bearing in a polished collar, the way watchmakers have done it since 1704. */
export function jewel(boreRadius: number) {
  const group = new Group();
  const ruby = plainMetal('#d4123f', 0.08, 0.15);
  ruby.clearcoat = 1;
  ruby.emissive.set('#5a0318');
  group.add(solid(new TorusGeometry(boreRadius + 3, 2.4, 20, 64), ruby));
  group.add(solid(new TorusGeometry(boreRadius + 6.4, 1.1, 16, 64), plainMetal('#e6c59c', 0.15)));
  return group;
}

/** Open-frame motor. The coils stay visible, and glow with the power going through them. */
export function motorBody(tint: Color) {
  const group = new Group();
  const shell = plainMetal('#66717a', 0.26);
  const trim = plainMetal('#d9dfe3', 0.14);
  const coils = emitter('#c0703a', tint, 0.3, 1);
  const vents = spokeWindows(14, 25, 9, 4, 0.25);

  group.add(solid(extrude(circle(32), vents, 0, 6, 0.8), shell));
  group.add(solid(extrude(circle(32), vents, 56, 62, 0.8), shell));
  group.add(solid(extrude(circle(33), [circle(29.5)], 5, 9, 0.6), trim));
  group.add(solid(extrude(circle(33), [circle(29.5)], 53, 57, 0.6), trim));
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2;
    const coil = new Group();
    for (const [radius, width] of [
      [19.5, 6.2],
      [23, 7.4],
      [26.5, 8.6],
    ] as const) {
      const winding = solid(new TorusGeometry(1, 0.24, 12, 40), coils.material);
      winding.scale.set(21, width * 0.72, 6.6);
      winding.rotation.set(0, Math.PI / 2, 0);
      winding.position.set(radius, 0, 31);
      coil.add(winding);
    }
    const strut = solid(new BoxGeometry(2.2, 2.6, 46), shell);
    strut.position.set(30.4 * Math.cos(Math.PI / 9), 30.4 * Math.sin(Math.PI / 9), 31);
    coil.add(strut);
    coil.rotation.z = angle;
    group.add(coil);
  }

  const rotor = new Group();
  rotor.add(solid(rod(12, 7, 55), plainMetal('#aeb8bf', 0.22)));
  for (let i = 0; i < 8; i++) {
    const slot = solid(new BoxGeometry(1.4, 1.6, 44), shell);
    const a = (i / 8) * Math.PI * 2;
    slot.position.set(12 * Math.cos(a), 12 * Math.sin(a), 31);
    slot.rotation.z = a;
    rotor.add(slot);
  }
  group.add(rotor);
  return { group, rotor, coils: coils.strength };
}

/** Magnetic brake: a drilled disc that heats up as it absorbs the output power. */
export function brakeUnit(tint: Color) {
  const disc = new Group();
  const hot = emitter('#6b7278', tint, 0.3, 1);
  const holes = [30, 40].flatMap((radius, ring) =>
    Array.from({ length: 18 }, (_, i): Vec2[] => {
      const a = ((i + ring * 0.5) / 18) * Math.PI * 2;
      return circle(2.1, 20).map(([x, y]): Vec2 => [x + radius * Math.cos(a), y + radius * Math.sin(a)]);
    }),
  );
  disc.add(solid(extrude(circle(50), [circle(22), ...holes], 0, 5, 0.7), hot.material));
  const hat = extrude(circle(23), spokeWindows(10, 19, 5, 4, 0), -1.5, 6.5, 0.8);
  disc.add(solid(hat, plainMetal('#d9dfe3', 0.16)));

  const calipers = new Group();
  for (const angle of [0.55, 0.55 + Math.PI]) {
    const caliper = new Group();
    const body = plainMetal('#4a545c', 0.26);
    const pad = solid(new BoxGeometry(19, 28, 5), body);
    pad.position.set(43, 0, 9.5);
    const back = solid(new BoxGeometry(19, 28, 5), body);
    back.position.set(43, 0, -4.5);
    const bridge = solid(new BoxGeometry(6, 28, 19), body);
    bridge.position.set(55.5, 0, 2.5);
    const mark = solid(new BoxGeometry(11, 2, 0.6), hot.material);
    mark.position.set(43, 0, 12.2);
    caliper.add(pad, back, bridge, mark);
    caliper.rotation.z = angle;
    calipers.add(caliper);
  }
  return { disc, calipers, heat: hot.strength };
}

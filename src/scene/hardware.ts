import { BoxGeometry, type BufferGeometry, CylinderGeometry, Group, type Material, Mesh } from 'three/webgpu';
import type { Vec2 } from '../engine/gear';
import { circle, spokeWindows } from '../engine/outline';
import { metal } from './materials';
import { shared } from './shared';
import { extrude, merged, turned } from './solids';

const TAU = Math.PI * 2;

/** Cylinder along z between two depths. */
export const rod = (radius: number, z0: number, z1: number, segments = 64): BufferGeometry =>
  shared(['rod', radius, z0, z1, segments], () =>
    new CylinderGeometry(radius, radius, z1 - z0, segments)
      .rotateX(Math.PI / 2)
      .translate(0, 0, (z0 + z1) / 2),
  );

export function solid(geometry: BufferGeometry, material: Material): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Copies of a body around z, as one. */
const around = (count: number, make: (angle: number) => BufferGeometry) =>
  merged(Array.from({ length: count }, (_, i) => make((i / count) * TAU)));

/** Head of a screw with a slot, its foot at zero. */
export const screwHead = (radius: number, height: number, turn: number) =>
  shared(['screw', radius, height, turn], () => {
    const slot = radius * 0.13;
    const edge = Math.asin(slot / radius);
    const half = (side: number) =>
      Array.from({ length: 25 }, (_, i): Vec2 => {
        const a = turn + side + edge + (i / 24) * (Math.PI - 2 * edge);
        return [radius * Math.cos(a), radius * Math.sin(a)];
      });
    const deep = height * 0.5;
    return merged([
      rod(radius, 0, deep, 48),
      ...[0, Math.PI].map((side) => extrude(half(side), [], deep, height, Math.min(height, radius) * 0.1)),
    ]);
  });

/** Head of a machine screw with a six-sided socket. */
export const socketHead = (radius: number, height: number, turn: number) =>
  shared(['socket', radius, height, turn], () => {
    const socket = circle(radius * 0.56, 6).map(
      ([x, y]): Vec2 => [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)],
    );
    return merged([
      rod(radius, 0, height * 0.4, 48),
      extrude(circle(radius, 48), [socket], height * 0.4, height, height * 0.12),
    ]);
  });

export interface Fitting {
  body: BufferGeometry;
  hex: string;
  roughness: number;
  metalness: number;
}

/**
 * What an arbor turns in, between the lower and the upper face of a plate. `r` is the radius of the arbor
 * and `seat` that of the hole in the plate.
 */
export function bearing(kind: 'jewel' | 'bush' | 'balls', r: number, seat: number, thick: number): Fitting[] {
  if (kind === 'jewel') {
    // A ruby with a hollow for its drop of oil, pressed into a gold ring.
    const [low, high, mid] = [thick * 0.1, thick * 0.93, seat * 0.8];
    const deep = (high - low) * 0.34;
    const cup = (z: number, way: number): Vec2[] =>
      [0, 0.35, 0.65, 0.85, 1].map(
        (t): Vec2 => [r * 1.04 + (mid * 0.72 - r * 1.04) * t, z - way * deep * (1 - t ** 2.2)],
      );
    const stone: Vec2[] = [
      ...cup(high, 1).reverse(),
      ...cup(low, -1),
      ...([
        [mid, low],
        [mid, high],
      ] as Vec2[]),
    ];
    return [
      { body: turned(stone), hex: '#7f3a3a', roughness: 0.5, metalness: 0 },
      {
        body: extrude(circle(seat, 64), [circle(mid, 64)], thick * 0.05, thick * 0.99, (seat - mid) * 0.25),
        ...{ hex: '#d2a777', roughness: 0.36, metalness: 1 },
      },
    ];
  }
  if (kind === 'bush') {
    const sink = Math.min(thick * 0.3, (seat - r) * 0.7);
    const body: Vec2[] = [
      [r * 1.03, 0],
      [seat, 0],
      [seat, thick],
      [r * 1.03 + sink, thick],
      [r * 1.03, thick - sink],
    ];
    return [{ body: turned(body), hex: '#b98f62', roughness: 0.36, metalness: 1 }];
  }
  const wall = (seat - r) / 3.4;
  const [low, high] = [thick * 0.08, thick * 0.96];
  const pitch = (seat + r) / 2;
  const ball = Math.min(wall * 1.15, thick * 0.4);
  const count = Math.min(18, Math.floor((TAU * pitch) / (ball * 2.3)));
  const ring = (a: number, b: number) => extrude(circle(b, 72), [circle(a, 72)], low, high, wall * 0.18);
  const sphere = Array.from({ length: 13 }, (_, i): Vec2 => {
    const a = -Math.PI / 2 + (i / 12) * Math.PI;
    return [Math.max(0, ball * Math.cos(a)), ball * Math.sin(a)];
  });
  const middle = (low + high) / 2;
  return [
    {
      ...{ hex: '#c2beb8', roughness: 0.34, metalness: 1 },
      body: shared(['balls', r, seat, thick], () =>
        merged([
          ring(r * 1.01, r + wall),
          ring(seat - wall, seat),
          around(count, (a) =>
            turned(sphere, 20).translate(pitch * Math.cos(a), pitch * Math.sin(a), middle),
          ),
        ]),
      ),
    },
    {
      // A cage of brass keeps the balls apart, and closes the view through the bearing.
      body: extrude(
        circle(seat - wall, 72),
        [circle(r + wall, 72)],
        middle - ball * 0.45,
        middle + ball * 0.45,
        0,
      ),
      ...{ hex: '#a58056', roughness: 0.5, metalness: 0.9 },
    },
  ];
}

/** Open-frame motor with its copper windings on show. */
export function motorBody() {
  const group = new Group();
  const shell = metal('#a0978d', 0.36);
  const trim = metal('#c9c3ba', 0.32);
  const vents = spokeWindows(15, 24, 12, 3.4, 0);
  const one = (name: string, make: () => BufferGeometry[]) => shared(['motor', name], () => merged(make()));
  // Stacked steel laminations, the ribbed belt around the middle of a real motor.
  const sheets = Array.from({ length: 13 }, (_, i) => 13 + i * 3);
  const body = one('shell', () => [
    extrude(circle(32), vents, 0, 6, 0.8),
    extrude(circle(32), vents, 56, 62, 0.8),
    ...sheets.map((z) => extrude(circle(31, 96), [circle(27.5, 96)], z - 0.95, z + 0.95, 0.25)),
  ]);
  const rings = one('trim', () => [5, 53].map((z) => extrude(circle(32.8), [circle(30)], z, z + 4, 0.5)));
  const windings = one('coils', () => [around(12, (a) => coil().translate(22, 0, 31).rotateZ(a))]);
  group.add(solid(body, shell), solid(rings, trim), solid(windings, metal('#b0714c', 0.4)));

  const rotor = new Group();
  rotor.add(solid(rod(12, 7, 55), metal('#b8b2aa', 0.3)));
  group.add(rotor);
  return { group, rotor };
}

/** One winding: wire around a long loop, standing on its edge. */
function coil() {
  const [wide, high, wire] = [5.2, 23, 2];
  const loop = (grow: number) => circle(1, 40).map(([x, y]): Vec2 => [x * (high + grow), y * (wide + grow)]);
  return extrude(loop(wire), [loop(-wire)], -wire, wire, wire * 0.55).rotateY(Math.PI / 2);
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
  disc.add(solid(plate, metal('#b9b4ac', 0.3, 1)));
  const hat = extrude(circle(23), spokeWindows(11, 19, 6, 4, 0), -1.5, 5.5, 0.6);
  disc.add(solid(hat, metal('#857b71', 0.36)));

  const calipers = new Group();
  const body = metal('#7d4c3e', 0.45, 0.5);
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

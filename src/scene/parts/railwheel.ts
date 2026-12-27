import type { RailWheelPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { capsule, circle, spokeWindows } from '../../engine/outline';
import { layersOf, outward } from '../../engine/parts/rails';
import { FLANGE } from '../../engine/parts/railwheel';
import { rod } from '../hardware';
import { extrude, turned } from '../solids';
import type { Builder } from './bench';
import { IRON, RED, STEEL, TAU } from './tones';

export const railwheel: Builder<RailWheelPart> = (p, { design, k, piece, bore, mount }) => {
  const [r, half] = [p.radius * k, (p.width / 2) * k];
  const out = outward(p.side);
  /** Between two depths, counted from the frame outwards: -1 is the inner face, and 1 the outer one. */
  const between = (a: number, b: number): [number, number] => {
    const [x, y] = [out * a * half, out * b * half];
    return [Math.min(x, y), Math.max(x, y)];
  };
  // The tyre: the flange runs inside of the rail, and the tread gets a little smaller away from it.
  const inner = r * 0.9;
  const lip = -1 + 2 * FLANGE.wide;
  const tyre: Vec2[] = (
    [
      [inner, -1],
      [r * (1 + FLANGE.high * 0.6), -1],
      [r * (1 + FLANGE.high), -1 + FLANGE.wide * 0.5],
      [r * (1 + FLANGE.high * 0.7), -1 + FLANGE.wide * 1.1],
      [r, lip],
      [r * 0.994, 0.9],
      [r * 0.985, 1],
      [inner, 1],
    ] as Vec2[]
  ).map(([x, z]) => [x, out * z * half]);
  piece.add(turned(tyre, 160), STEEL, 0.34, 1);

  const crank = p.crank * k;
  const hub = Math.max(bore * 1.75, r * 0.14);
  const rim = r * 0.8;
  const paint = (body: ReturnType<typeof extrude>) => piece.add(body, RED, 0.62, 0.25);
  const hole = circle(bore, 48);
  const [low, high] = between(-0.8, 0.8);
  const ring: Vec2[] = [
    [rim, low],
    [inner * 1.002, low],
    [inner * 1.002, high],
    [rim, high],
  ];
  paint(turned(ring, 128));
  const windows = p.spokes > 2 ? spokeWindows(hub * 1.12, rim * 0.985, p.spokes, r * 0.052, 0) : [];
  paint(extrude(circle(rim * 1.07, 128), [hole, ...windows], ...between(-0.34, 0.34), half * 0.12));
  paint(extrude(circle(hub, 72), [hole], ...between(-0.9, 0.9), half * 0.1));
  // The end of the axle, in the hub.
  piece.add(rod(bore * 0.98, ...between(0.2, 1), 48), STEEL, 0.34, 1);
  if (crank > 0) {
    const a = (p.pin * Math.PI) / 180;
    const [x, y] = [crank * Math.cos(a), crank * Math.sin(a)];
    const boss = Math.min(hub * 0.92, r * 0.13, rim - crank);
    paint(extrude(capsule(0, 0, x, y, boss), [], ...between(-0.3, 0.92), half * 0.1));
    // Iron across from the pin weighs as much as the rods.
    const wide = 0.9;
    const edge = 40;
    const weight = Array.from({ length: edge + 1 }, (_, i): Vec2 => {
      const t = a + Math.PI - wide + (2 * wide * i) / edge;
      return [rim * 1.01 * Math.cos(t), rim * 1.01 * Math.sin(t)];
    });
    paint(extrude(weight, [], ...between(-0.6, 0.72), half * 0.1));
    // The pin reaches through every rod that turns on it.
    const layers = layersOf(design, p.side);
    const rods = design.parts.filter(
      (q) => q.kind === 'rod' && q.side === p.side && [q.arborId, q.outId].includes(p.arborId),
    );
    const engine = design.parts.find(
      (q) => q.kind === 'steam' && q.side === p.side && q.arborId === p.arborId,
    );
    const ends = [
      p.width * 0.75,
      ...rods.map((q) => Math.abs(layers.rod - p.at) + (q.kind === 'rod' ? q.thickness * 0.72 : 0)),
      ...(engine?.kind === 'steam' ? [Math.abs(layers.engine - p.at) + engine.bore * 0.15] : []),
    ];
    const tip = Math.max(...ends) * k;
    const thin = Math.min(
      boss * 0.72,
      ...rods.map((q) => (q.kind === 'rod' ? q.thickness * 0.75 * k : boss)),
    );
    const [z0, z1] = [out * half * 0.4, out * tip];
    const pin = piece.add(rod(thin, Math.min(z0, z1), Math.max(z0, z1), 48), STEEL, 0.32, 1);
    pin.position.set(x, y, 0);
    if (!engine) {
      const [c0, c1] = [out * tip, out * (tip + thin * 0.35)];
      const cap = extrude(circle(thin * 1.35, 6), [], Math.min(c0, c1), Math.max(c0, c1), thin * 0.05);
      const nut = piece.add(cap, IRON, 0.45, 0.8);
      nut.position.set(x, y, 0);
      nut.rotation.z = TAU / 7;
    }
  }
  mount();
};

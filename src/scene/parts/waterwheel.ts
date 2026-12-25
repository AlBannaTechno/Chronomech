import { BoxGeometry, Group, type Mesh } from 'three/webgpu';
import type { WaterWheelPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { analyse } from '../../state/analysis';
import { simulation } from '../../state/simulation';
import { extrude } from '../solids';
import type { Bench, Builder } from './bench';
import { IRON, OAK, OAK_DARK, TAU, WATER } from './tones';
import { upOf } from './up';

/** Depth of the buckets, and boards in it, as shares of the radius. */
const DEEP = 0.17;
const BOARD = 0.016;

/** How many buckets a wheel has: about one for every 40 cm of its rim. */
const bucketsOf = (p: WaterWheelPart) =>
  Math.max(12, Math.min(48, Math.round((TAU * p.radius) / 400 / 4) * 4));

/** Both faces and both ends of a board between two points, as wide as the wheel. */
const board = (from: Vec2, to: Vec2, thick: number): Vec2[] => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const l = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [(-dy / l) * thick * 0.5, (dx / l) * thick * 0.5];
  return [
    [from[0] + nx, from[1] + ny],
    [from[0] - nx, from[1] - ny],
    [to[0] - nx, to[1] - ny],
    [to[0] + nx, to[1] + ny],
  ];
};
const spot = (r: number, a: number): Vec2 => [r * Math.cos(a), r * Math.sin(a)];

export const waterwheel: Builder<WaterWheelPart> = (p, bench) => {
  const { design, k, piece, bore, arbor, mount, tick } = bench;
  const [r, half] = [p.radius * k, (p.width / 2) * k];
  const inner = r * (1 - DEEP);
  const thick = r * BOARD;
  const way = analyse(design).train.way(arbor.id);
  const n = bucketsOf(p);
  const over = p.type === 'over';
  const wood = (shape: Vec2[], holes: Vec2[][], from: number, to: number, hex = OAK) =>
    piece.add(extrude(shape, holes, from, to, Math.min(0.25, thick * 0.3)), hex, 0.8, 0);
  for (const s of [-1, 1]) {
    const at = s * (half - thick * 1.5);
    wood(circle(r, 180), [circle(inner * 0.985, 180)], at - thick * 1.5, at + thick * 1.5);
    // Eight arms on each side, held by an iron plate at the hub.
    for (let i = 0; i < 4; i++) {
      const beam = new BoxGeometry(inner * 1.99, r * 0.055, thick * 2);
      const arm = piece.add(beam, OAK_DARK, 0.8, 0);
      arm.rotation.z = (i / 8) * TAU;
      arm.position.z = at - s * thick * 2;
    }
    const plate = extrude(circle(Math.max(r * 0.15, bore * 2.2), 8), [circle(bore, 40)], -thick, thick, 0.3);
    piece.add(plate, IRON, 0.55, 0.7).position.z = at - s * thick * 0.4;
  }
  piece.add(
    extrude(circle(Math.max(r * 0.09, bore * 1.5), 8), [circle(bore, 40)], -half * 0.9, half * 0.9, 0.5),
    OAK_DARK,
    0.8,
    0,
  );
  if (over)
    wood(circle(inner, 180), [circle(inner - thick, 180)], -half + thick * 2, half - thick * 2, OAK_DARK);
  const water: { mesh: Mesh; at: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    // A bucket opens forward on its way up to the water, so that it holds it on the way down.
    const lean = over ? (-way * TAU * 0.75) / n : 0;
    const from = spot(over ? inner - thick * 0.5 : r * (1 - DEEP * 1.6), a);
    const elbow = spot(inner + (r - inner) * 0.42, a + lean * 0.1);
    const to = spot(r * 0.995, a + lean);
    for (const [b, c] of over
      ? [
          [from, elbow],
          [elbow, to],
        ]
      : [[from, to]])
      wood(board(b as Vec2, c as Vec2, thick), [], -half + thick * 2, half - thick * 2);
    if (!over || p.flow <= 0) continue;
    const next = a - (way * TAU) / n;
    const level = 0.62;
    const pool: Vec2[] = [
      spot(inner, a),
      elbow,
      spot(inner + (r - inner) * level, a + lean * 0.5),
      spot(inner + (r - inner) * level, next + lean * 0.5 + (way * TAU * 0.25) / n),
      spot(inner, next + (way * TAU * 0.05) / n),
    ];
    const mesh = piece.add(extrude(pool, [], -half + thick * 3, half - thick * 3, 0.05), WATER, 0.95, 0);
    mesh.castShadow = false;
    water.push({ mesh, at: a });
  }
  mount();
  const up = upOf(design, arbor);
  if (up === null) return;
  stream(p, bench, up, way, r, half);
  tick(() => {
    const turned = simulation.angle(arbor.id);
    for (const { mesh, at } of water) {
      // How far this bucket has come from the top, in the way the wheel turns.
      const down = (((at + turned - up) * way) % TAU) + TAU;
      const past = down % TAU;
      mesh.visible = past > 0.12 && past < 2.15;
    }
  });
};

/** What brings the water: a trough above the wheel, or a channel below it. */
function stream(p: WaterWheelPart, bench: Bench, up: number, way: 1 | -1, r: number, half: number) {
  const { piece, fix } = bench;
  // Here y points up, and x the way that the top of the wheel moves.
  const place = new Group();
  const inner = new Group();
  inner.userData.partId = p.id;
  place.rotation.z = up - Math.PI / 2;
  place.add(inner);
  fix(place);
  const x = (v: number) => -way * v;
  const box = (from: Vec2, to: Vec2, z: [number, number], hex: string, metal = 0) => {
    const size = [Math.abs(x(to[0]) - x(from[0])), to[1] - from[1], z[1] - z[0]] as const;
    const mesh = piece.add(new BoxGeometry(...size), hex, hex === WATER ? 0.95 : 0.8, metal, inner);
    mesh.position.set((x(from[0]) + x(to[0])) / 2, (from[1] + to[1]) / 2, (z[0] + z[1]) / 2);
    return mesh;
  };
  const t = r * 0.018;
  const wide = half * 0.82;
  if (p.type === 'over') {
    const [y, end, start] = [r * 1.05, r * 0.06, -r * 1.55];
    box([start, y], [end, y + t], [-wide, wide], OAK);
    for (const s of [-1, 1]) {
      box([start, y + t], [end, y + r * 0.15], [s * wide - (s > 0 ? t : 0), s * wide + (s > 0 ? 0 : t)], OAK);
      for (const at of [-1.48, -1.12])
        box([r * at, -r], [r * at + r * 0.06, y], [s * wide - r * 0.03, s * wide + r * 0.03], OAK_DARK);
    }
    box([-1.52 * r, -r * 0.1], [-1.02 * r, -r * 0.04], [-wide, wide], OAK_DARK);
    if (p.flow <= 0) return;
    const deep = Math.min(0.11, 0.03 + p.flow / 4000) * r;
    box([start, y + t], [end, y + t + deep], [-wide + t, wide - t], WATER).castShadow = false;
    // It leaves the trough in a thin sheet and bends down into the buckets.
    const sheet: Vec2[] = [];
    const fall = (s: number, lift: number): Vec2 => [
      x(end + r * 0.2 * s),
      y + t + lift * (1 - s * 0.55) - r * 0.17 * s * s,
    ];
    for (let i = 0; i <= 12; i++) sheet.push(fall(i / 12, deep));
    for (let i = 12; i >= 0; i--) sheet.push(fall(i / 12, 0));
    const mesh = piece.add(extrude(sheet, [], -wide + t, wide - t, 0.02), WATER, 0.95, 0, inner);
    mesh.castShadow = false;
    return;
  }
  const [bed, side] = [-r * 1.04, half * 1.12];
  box([-2 * r, bed - t], [1.6 * r, bed], [-side, side], OAK_DARK);
  for (const s of [-1, 1])
    box([-2 * r, bed - t], [1.6 * r, bed + r * 0.3], [s * side - t, s * side + t], OAK);
  if (p.flow <= 0) return;
  // The water stands higher before the wheel than behind it.
  box([-2 * r, bed], [-0.25 * r, bed + r * 0.2], [-side + t, side - t], WATER).castShadow = false;
  box([-0.25 * r, bed], [1.6 * r, bed + r * 0.12], [-side + t, side - t], WATER).castShadow = false;
}

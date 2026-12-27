import {
  type BufferGeometry,
  Group,
  LatheGeometry,
  Matrix4,
  type Mesh,
  Quaternion,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { fittingsOf, type Shell } from '../engine/case';
import type { Vec2 } from '../engine/gear';
import { capsule } from '../engine/outline';
import { toneOf } from './gears';
import { rod } from './hardware';
import type { Piece } from './Piece';
import { extrude } from './solids';

const TAU = Math.PI * 2;
const LEATHER = '#6d5444';

/** The ring around a movement, turned on a lathe, with a step inside for the edge of the dial. Its middle is at zero. */
function band({ inner, outer, low, high, middle, front, lip }: Shell, k: number): BufferGeometry {
  // Drawn with the dial at the upper end, whichever side that is.
  const half = ((high - low) / 2) * k;
  const wall = (outer - inner) * k;
  const [r, soft] = [inner * k, Math.min(half * 0.3, wall * 0.35)];
  const step = lip && { r: lip.radius * k, at: (lip.from - middle) * front * k };
  const profile: Vec2[] = [
    [r, -half],
    [r + wall * 0.5, -half],
    [r + wall * 0.76, soft - half],
    [r + wall, 0],
    [r + wall * 0.76, half - soft],
    [r + wall * 0.45, half],
    ...((step
      ? [
          [step.r, half],
          [step.r, step.at],
          [r, step.at],
        ]
      : [[r, half]]) as Vec2[]),
    [r, -half],
  ];
  // Every corner twice, so that the faces beside it do not share their light.
  const sharp = profile.flatMap((p, i) => {
    const next = profile[i + 1];
    return next && Math.hypot(next[0] - p[0], next[1] - p[1]) > 1e-6 ? [p, p, next] : [p];
  });
  return new LatheGeometry(
    sharp.map(([x, y]) => new Vector2(x, y)),
    200,
  ).rotateX(Math.PI / 2);
}

/** A crown with ribs around it, from zero up along y. */
function knob(radius: number, length: number): BufferGeometry {
  const ribs = Array.from({ length: 120 }, (_, i): Vec2 => {
    const a = (i / 120) * TAU;
    const r = radius * (1 + 0.035 * Math.sign(Math.sin(a * 30)));
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  return extrude(ribs, [], 0, length, length * 0.05).rotateX(-Math.PI / 2);
}

/** Builds a case into a piece. What is returned is the ring, and what sits on it, which stays at its middle. */
export function buildCaseInto(piece: Piece, shell: Shell, k: number, crowned: boolean) {
  const tone = toneOf(shell.case.material);
  // The brass of a case is polished, which makes it lighter than that of the wheels.
  const [hex, roughness, metalness] =
    shell.case.material === 'brass' ? (['#c8ab85', 0.34, 1] as const) : tone;
  const fit = fittingsOf(shell);
  const [ring, fittings] = [new Group(), new Group()];
  piece.group.add(ring, fittings);
  const add = (body: BufferGeometry, group = fittings): Mesh =>
    piece.add(body, hex, roughness, metalness, group);
  const body = add(band(shell, k), ring);
  if (shell.front < 0) body.rotation.y = Math.PI;
  const { crown } = fit;
  if (fit.style === 'pocket') {
    const { neck, bow } = fit;
    add(rod(neck.radius * k, 0, (neck.to - neck.from) * k, 48).rotateX(-Math.PI / 2)).position.y =
      neck.from * k;
    if (!crowned) add(knob(crown.radius * k, crown.length * k)).position.y = crown.from * k;
    const loop = add(new TorusGeometry(bow.radius * k, bow.wire * k, 24, 96, Math.PI * 1.62));
    loop.position.y = bow.at * k;
    loop.rotation.z = -Math.PI * 0.31;
    return { ring, fittings };
  }
  if (!crowned) {
    const head = add(knob(crown.radius * k, crown.length * k));
    head.rotation.z = -Math.PI / 2;
    head.position.x = crown.from * k;
  }
  const { lug, lugAt, strap } = fit;
  const deep = Math.min(shell.high - shell.low, shell.inner * 0.14) * k * 0.5;
  for (const side of [1, -1]) {
    for (const x of [-lugAt, lugAt])
      add(
        extrude(
          capsule(x * k, side * lug.from * k, x * k, side * (lug.to + lug.radius) * k, lug.radius * k),
          [],
          -deep,
          deep,
          deep * 0.2,
        ),
      );
    const bar = add(rod(lug.radius * 0.35 * k, -lugAt * k, lugAt * k, 24).rotateY(Math.PI / 2));
    bar.position.y = side * (lug.to + lug.radius * 0.4) * k;
    const edge = (off: number): Vec2[] =>
      Array.from({ length: 25 }, (_, i) => {
        const a = (i / 24) * strap.turn;
        const r = strap.bend + off;
        return [side * (strap.from + r * Math.sin(a)) * k, shell.front * (r * (Math.cos(a) - 1) + off) * k];
      });
    const outline = [...edge(strap.thick), ...edge(-strap.thick).reverse()];
    const leather = extrude(
      side * shell.front > 0 ? outline : outline.reverse(),
      [],
      -strap.half * k,
      strap.half * k,
      strap.thick * 0.5 * k,
    );
    // Drawn from the side: its length becomes height, its thickness depth, and its width runs across.
    const across = new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0));
    leather.applyQuaternion(new Quaternion().setFromRotationMatrix(across));
    piece.add(leather, LEATHER, 0.75, 0, fittings);
  }
  return { ring, fittings };
}

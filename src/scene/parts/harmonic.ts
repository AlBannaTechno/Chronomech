import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, SphereGeometry } from 'three/webgpu';
import { arborOf, type HarmonicPart } from '../../engine/design';
import { circle, spokeWindows } from '../../engine/outline';
import { cupOutline, flexed, harmonicSizes, ringInside, waveLine } from '../../engine/parts/harmonic';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude, merged } from '../solids';
import type { Builder } from './bench';
import { CAST, GOLD, STEEL, TAU } from './tones';

const BALLS = 22;

/** The points of a body for somebody who moves them. */
function ownPoints(from: BufferGeometry) {
  const own = new BufferGeometry();
  for (const name of ['position', 'normal'])
    own.setAttribute(name, new BufferAttribute((from.getAttribute(name).array as Float32Array).slice(), 3));
  (own.getAttribute('position') as BufferAttribute).setUsage(DynamicDrawUsage);
  own.computeBoundingSphere();
  return own;
}

export const harmonic: Builder<HarmonicPart> = (p, { design, k, piece, bore, mount, fix, tick }) => {
  const own = { ...p, module: p.module * k };
  const s = harmonicSizes(own);
  const w = p.width * k;
  const still = new Group();
  const [ringOut, cupOut] = p.out === 'ring' ? [true, false] : [false, true];

  // The ring, with bolts around its edge.
  const ring = new Group();
  piece.add(
    extrude(circle(s.outer, 180), [ringInside(own)], -w * 0.32, w * 0.1, w * 0.012),
    CAST,
    0.42,
    0.9,
    ring,
  );
  const rim = (s.outer + s.ring + own.module) / 2;
  const head = (s.outer - s.ring) * 0.17;
  piece.add(
    merged(
      Array.from({ length: 12 }, (_, i) => {
        const a = ((i + 0.5) / 12) * TAU;
        return rod(head, w * 0.1, w * 0.1 + head * 0.7, 24).translate(
          rim * Math.cos(a),
          rim * Math.sin(a),
          0,
        );
      }),
    ),
    ...([STEEL, 0.34, 1, ring] as const),
  );
  if (ringOut) {
    const hole = (arborOf(design, p.outId).diameter / 2) * k;
    const hub = Math.max(hole * 1.8, s.outer * 0.2);
    // The ring drives the arbor that comes out through a bell around the cup.
    piece.add(
      extrude(circle(s.outer, 180), [circle(s.outer * 0.94, 180)], w * 0.1, w * 0.49, w * 0.01),
      CAST,
      0.42,
      0.9,
      ring,
    );
    piece.add(
      extrude(
        circle(s.outer, 180),
        [circle(hole, 48), ...spokeWindows(hub, s.outer * 0.88, 5, s.outer * 0.13, 0.3)],
        w * 0.47,
        w * 0.5,
        w * 0.008,
      ),
      ...([CAST, 0.42, 0.9, ring] as const),
    );
  }

  // The cup. It is as round as it was made at its bottom, and oval where its teeth are.
  const [open, low] = [w * 0.12, w * 0.38];
  const band = ownPoints(
    extrude(cupOutline(own, 0, 0, 0), [circle(s.inner, 128)], -w * 0.3, open, own.module * 0.05),
  );
  const wall = ownPoints(
    extrude(circle(s.root, 128), [circle(s.inner, 128)], open, low + w * 0.02, own.module * 0.02),
  );
  // The wall gets rows of points in between, by the way it is made: only its two ends move.
  const cup = new Group();
  const bodies = [band, wall].map((geometry) => {
    const mesh = piece.add(geometry, STEEL, 0.34, 1, cup);
    mesh.frustumCulled = false;
    return { geometry, rest: (geometry.getAttribute('position').array as Float32Array).slice() };
  });
  const hole = (arborOf(design, p.outId).diameter / 2) * k;
  const hub = Math.max(hole * 1.7, s.inner * 0.24);
  const windows = spokeWindows(hub, s.inner * 0.86, 6, s.inner * 0.13, 0.3);
  piece.add(
    extrude(circle(s.root, 128), [circle(hole, 48), ...windows], low, w * 0.46, w * 0.012),
    STEEL,
    0.34,
    1,
    cup,
  );
  if (cupOut)
    piece.add(extrude(circle(hub, 72), [circle(hole, 48)], w * 0.46, w * 0.5, w * 0.01), STEEL, 0.32, 1, cup);

  // The oval cam, and the balls between it and the cup.
  const cam = new Group();
  const core = Math.max(bore * 1.7, s.cam * 0.36);
  piece.add(
    extrude(
      waveLine(own, s.cam, 0, 128),
      [circle(bore, 48), ...spokeWindows(core, s.cam * 0.76, 4, s.cam * 0.13, 0.3)],
      -w * 0.24,
      w * 0.04,
      w * 0.01,
    ),
    ...([GOLD, 0.36, 1, cam] as const),
  );
  piece.add(
    extrude(circle(core, 72), [circle(bore, 48)], -w * 0.34, w * 0.08, w * 0.01),
    STEEL,
    0.32,
    1,
    cam,
  );
  const balls = Array.from({ length: BALLS }, () => {
    const ball = piece.add(new SphereGeometry(s.balls * 0.4, 20, 14), STEEL, 0.26, 1, still);
    ball.position.z = -w * 0.1;
    return ball;
  });
  mount(cam);
  if (ringOut) mount(ring, p.outId);
  else still.add(ring);
  if (cupOut) mount(cup, p.outId);
  else still.add(cup);
  still.userData.partId = p.id;
  fix(still);

  let last = Number.NaN;
  tick(() => {
    const wave = simulation.position(p.arborId);
    if (wave === last) return;
    last = wave;
    // The cup is bent where the cam stands against it, and it turns itself.
    const lean = wave - (cupOut ? simulation.position(p.outId) : 0);
    for (const { geometry, rest } of bodies) {
      const points = geometry.getAttribute('position');
      const to = points.array as Float32Array;
      for (let i = 0; i < rest.length; i += 3) {
        const [x, y, z] = [rest[i], rest[i + 1], rest[i + 2]] as [number, number, number];
        const share = z <= open ? 1 : Math.max(0, (low - z) / (low - open));
        const [a, b] = flexed(s, Math.atan2(y, x), Math.hypot(x, y), 0, lean, share);
        to[i] = a;
        to[i + 1] = b;
      }
      points.needsUpdate = true;
    }
    balls.forEach((ball, i) => {
      const a = (i / BALLS) * TAU + wave / 2;
      const r = s.inner - s.balls / 2 + s.wave * Math.cos(2 * (a - wave));
      ball.position.set(r * Math.cos(a), r * Math.sin(a), -w * 0.1);
    });
  });
};

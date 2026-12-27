import { BoxGeometry, Group, SphereGeometry } from 'three/webgpu';
import type { BoilerPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { boilerSizes, frameTop } from '../../engine/parts/boiler';
import { faceOf, layersOf, railsOf } from '../../engine/parts/rails';
import { rod } from '../hardware';
import { extrude, turned } from '../solids';
import { endBeam } from './beam';
import type { Builder } from './bench';
import { CLOTH, GOLD, IRON, OAK_DARK, SAGE, SOOT, STEEL, TAU } from './tones';

export const boiler: Builder<BoilerPart> = (p, bench) => {
  const { design, k, piece, arbor, fix } = bench;
  const sizes = boilerSizes(p);
  const { way } = sizes;
  const r = p.radius * k;
  const [ahead, behind, y] = [sizes.ahead * k, sizes.behind * k, p.y * k];
  const body = new Group();
  body.userData.partId = p.id;
  type Tone = readonly [hex: string, rough: number, metal: number];
  const paint: Tone = [SAGE, 0.55, 0.25];
  const soot: Tone = [SOOT, 0.65, 0.4];
  const brass: Tone = [GOLD, 0.32, 1];
  const steel: Tone = [STEEL, 0.36, 1];
  const iron: Tone = [IRON, 0.5, 0.7];
  const box = (x: [number, number], h: [number, number], z: [number, number], tone: Tone) => {
    const mesh = piece.add(
      new BoxGeometry(Math.abs(x[1] - x[0]), Math.abs(h[1] - h[0]), Math.abs(z[1] - z[0])),
      ...tone,
      body,
    );
    mesh.position.set((x[0] + x[1]) / 2, (h[0] + h[1]) / 2, (z[0] + z[1]) / 2);
    return mesh;
  };
  /** A round body along the drum. */
  const along = (radius: number, x0: number, x1: number, tone: Tone, segments = 120) => {
    const mesh = piece.add(rod(radius, Math.min(x0, x1), Math.max(x0, x1), segments), ...tone, body);
    mesh.rotation.y = TAU / 4;
    mesh.position.y = y;
    return mesh;
  };
  /** A turned body that stands up, from distances to its axis and heights. */
  const post = (profile: Vec2[], x: number, tone: Tone, z = 0) => {
    const mesh = piece.add(turned(profile, 96), ...tone, body);
    mesh.rotation.x = -TAU / 4;
    mesh.position.set(x, 0, z);
    return mesh;
  };

  // The drum with its bands, and the smokebox with a round door before it.
  const smoke = ahead - way * sizes.smoke * k;
  along(r, smoke, behind, paint);
  along(r * 1.03, ahead, smoke, soot);
  along(r * 1.06, smoke - way * r * 0.03, smoke + way * r * 0.03, steel);
  const bands = Math.max(2, Math.round(Math.abs(behind - smoke) / (r * 1.6)));
  for (let i = 1; i <= bands; i++) {
    const x = smoke + ((behind - smoke) * i) / (bands + 0.35);
    along(r * 1.012, x - r * 0.022, x + r * 0.022, brass);
  }
  along(r * 1.07, ahead - way * r * 0.05, ahead + way * r * 0.02, soot);
  const door = piece.add(new SphereGeometry(r * 0.8, 64, 32), ...soot, body);
  door.scale.x = 0.17;
  door.position.set(ahead + way * r * 0.02, y, 0);
  along(r * 0.82, ahead, ahead + way * r * 0.04, steel);
  along(r * 0.09, ahead, ahead + way * r * 0.2, brass, 40);
  for (const h of [-0.32, 0.32])
    box([ahead, ahead + way * r * 0.17], [y + (h - 0.03) * r, y + (h + 0.03) * r], [0, r * 0.8], steel);

  // Chimney, steam dome and safety valve.
  const chimney = { x: sizes.chimney.x * k, top: sizes.chimney.top * k, r: sizes.chimney.r * k };
  const c = chimney.r;
  const foot = y + r * 0.9;
  post(
    [
      [c * 0.72, foot],
      [c * 1.5, foot],
      [c * 1.45, y + r * 1.08],
      [c * 1.05, y + r * 1.25],
      [c * 0.95, chimney.top - r * 0.22],
      [c * 1.05, chimney.top - r * 0.17],
      [c * 0.72, chimney.top - r * 0.17],
    ],
    chimney.x,
    soot,
  );
  post(
    [
      [c * 0.72, chimney.top - r * 0.2],
      [c * 1.04, chimney.top - r * 0.2],
      [c * 1.34, chimney.top - r * 0.06],
      [c * 1.3, chimney.top],
      [c * 0.8, chimney.top],
    ],
    chimney.x,
    brass,
  );
  const dome = { x: sizes.dome.x * k, r: sizes.dome.r * k, top: sizes.dome.top * k };
  const round = Array.from({ length: 17 }, (_, i): Vec2 => {
    const a = (i / 16) * (TAU / 4);
    return [dome.r * Math.cos(a), dome.top - dome.r * 0.8 + dome.r * 0.8 * Math.sin(a)];
  });
  post(
    [[0, y], [dome.r * 1.25, y + r * 0.86], [dome.r * 1.12, y + r * 0.99], [dome.r, y + r * 1.1], ...round],
    dome.x,
    brass,
  );
  const valve = behind + way * r * 0.75;
  for (const z of [-1, 1])
    post(
      [
        [0, y],
        [r * 0.09, y],
        [r * 0.09, y + r * 1.22],
        [r * 0.05, y + r * 1.26],
        [0, y + r * 1.26],
      ],
      valve,
      brass,
      z * r * 0.14,
    );
  // A rail to hold on to, on each side.
  for (const s of [-1, 1]) {
    const bar = along(r * 0.025, ahead - way * r * 0.3, behind, steel, 24);
    bar.position.set(0, y + r * 0.36, s * r * 1.08);
    const posts = 5;
    for (let i = 0; i < posts; i++) {
      const x = ahead - way * r * 0.4 + ((behind - ahead + way * r * 0.5) * i) / (posts - 1);
      box([x - r * 0.02, x + r * 0.02], [y + r * 0.34, y + r * 0.38], [s * r * 0.9, s * r * 1.1], steel);
    }
  }

  // What it stands on: a saddle under the smokebox, and the firebox at the other end, between the two sides.
  const [front, back] = [faceOf(design, 'front'), faceOf(design, 'back')];
  const inside = Math.min(r * 0.94, ((front - back) / 2) * 0.92 * k);
  const [saddle = 0, fire = 0] = sizes.saddles;
  const down = (x: number) =>
    ((frameTop(design, arbor.x + x) ?? arbor.y + p.y - p.radius * 1.2) - arbor.y) * k;
  const wide = r * 0.5;
  box(
    [saddle * k - wide, saddle * k + wide],
    [down(saddle) - r * 0.25, y - r * 0.5],
    [-inside, inside],
    iron,
  );
  box(
    [behind, fire * k + way * r * 0.55],
    [Math.min(down(fire) - r * 0.35, y - r * 1.1), y],
    [-inside, inside],
    paint,
  );

  // Boards to walk on, above the wheels.
  const rails = railsOf(design);
  const cab = {
    from: behind,
    to: behind - way * sizes.cab.long * k,
    half: sizes.cab.half * k,
    low: sizes.cab.low * k,
    high: sizes.cab.high * k,
  };
  if (rails) {
    const level = (rails.level + rails.size * 2.06 - arbor.y) * k;
    const mid = (front + back) / 2;
    const out = Math.max(
      cab.half,
      ...(['front', 'back'] as const).map((s) => {
        const l = layersOf(design, s);
        const engine = design.parts.some((q) => q.kind === 'steam' && q.side === s);
        return Math.abs((engine ? l.engine : l.rod) - mid) * k;
      }),
    );
    const t = r * 0.05;
    for (const s of [-1, 1]) {
      box([ahead, cab.to], [level - t, level], [s * inside * 0.7, s * out], [OAK_DARK, 0.75, 0]);
      box([ahead, cab.to], [level - t * 2.6, level + t * 0.2], [s * out, s * (out + t * 0.6)], paint);
      // Brackets hold them, from the frame up.
      const n = 4;
      for (let i = 0; i < n; i++) {
        const x = ahead - way * r * 0.2 + ((cab.to - ahead + way * r * 0.6) * i) / (n - 1);
        const plate = (Math.abs(front - back) / 2) * k;
        box(
          [x - t * 0.7, x + t * 0.7],
          [level - t * 3.2, level - t],
          [s * plate * 0.9, s * out * 0.98],
          iron,
        );
        box(
          [x - t * 0.7, x + t * 0.7],
          [down(0) - r * 0.1, level - t],
          [s * (plate - t * 2), s * (plate + t * 0.4)],
          iron,
        );
      }
    }
    if (p.cab) cab.low = Math.min(cab.low, level);
  }

  if (p.cab) {
    const [x0, x1] = [Math.min(cab.from, cab.to), Math.max(cab.from, cab.to)];
    const wall = r * 0.05;
    const eaves = cab.high - r * 0.34;
    // Both sides have a window, and the rear is open.
    const face: Vec2[] = [
      [x0, cab.low],
      [x1, cab.low],
      [x1, eaves],
      [x0, eaves],
    ];
    const long = x1 - x0;
    const sill = cab.low + (eaves - cab.low) * 0.5;
    const pane = (a: number, b: number): Vec2[] => {
      const round = r * 0.08;
      const [cx, cy, w, h] = [
        (a + b) / 2,
        (sill + eaves - r * 0.16) / 2,
        (b - a) / 2,
        (eaves - r * 0.16 - sill) / 2,
      ];
      return [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ].flatMap(([sx, sy], corner) =>
        Array.from({ length: 6 }, (_, i): Vec2 => {
          const t = ((corner + i / 5) * TAU) / 4;
          return [
            cx + (sx as number) * (w - round) + round * Math.cos(t),
            cy + (sy as number) * (h - round) + round * Math.sin(t),
          ];
        }),
      );
    };
    const windows = [pane(x0 + long * 0.1, x0 + long * 0.46), pane(x0 + long * 0.54, x0 + long * 0.9)];
    for (const s of [-1, 1]) {
      const at = s * (cab.half - wall / 2);
      piece.add(extrude(face, windows, -wall / 2, wall / 2, wall * 0.1), ...paint, body).position.z = at;
      for (const w of windows) {
        const [xs, ys] = [w.map((q) => q[0]), w.map((q) => q[1])];
        const [cx, cy] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
        const frame = w.map(([a, b]): Vec2 => [cx + (a - cx) * 1.08, cy + (b - cy) * 1.08]);
        piece.add(extrude(frame, [w], -wall * 0.7, wall * 0.7, 0), ...brass, body).position.z = at;
      }
    }
    // The front wall closes the drum in, and has two round windows.
    const front: Vec2[] = [
      [-cab.half, cab.low],
      [cab.half, cab.low],
      [cab.half, eaves],
      [-cab.half, eaves],
    ];
    const eye = r * 0.2;
    const eyes = [-1, 1].map((s) =>
      circle(eye, 40).map(([a, b]): Vec2 => [a + s * cab.half * 0.62, b + eaves - eye * 1.5]),
    );
    const shut = piece.add(extrude(front, eyes, -wall / 2, wall / 2, wall * 0.1), ...paint, body);
    shut.rotation.y = TAU / 4;
    shut.position.x = cab.from - (way * wall) / 2;
    // A bent roof, a little wider than the walls.
    const over = cab.half * 1.09;
    const rise = cab.high - eaves;
    const bow = Array.from({ length: 25 }, (_, i) => -1 + (2 * i) / 24);
    const roof = [
      ...bow.map((t): Vec2 => [t * over, eaves + rise * (1 - t * t) - wall]),
      ...bow.reverse().map((t): Vec2 => [t * over, eaves + rise * (1 - t * t) + wall * 0.4]),
    ];
    const lid = piece.add(extrude(roof, [], x0 - r * 0.16, x1 + r * 0.16, 0), CLOTH, 0.8, 0, body);
    lid.rotation.y = TAU / 4;
    box([x0, x1], [cab.low - wall, cab.low], [-cab.half, cab.half], [OAK_DARK, 0.75, 0]);
  }

  // The beam at the front end of the frame, with buffers and a lamp.
  const beam = endBeam(bench, p.front, p.arborId);
  beam.group.position.set((beam.x - arbor.x) * k, (beam.y - arbor.y) * k, 0);
  body.add(beam.group);
  fix(body);
};

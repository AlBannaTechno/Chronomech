import { Group } from 'three/webgpu';
import { arborOf, type CycloidalPart } from '../../engine/design';
import { circle, spokeWindows } from '../../engine/outline';
import { cycloidSizes, discPose, holesIn, lobedDisc, TAKERS } from '../../engine/parts/cycloidal';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude, merged } from '../solids';
import type { Builder } from './bench';
import { CAST, GOLD, STEEL, TAU } from './tones';

export const cycloidal: Builder<CycloidalPart> = (p, { design, k, piece, bore, mount, fix, tick }) => {
  const own: CycloidalPart = {
    ...{ ...p, radius: p.radius * k },
    ...(p.pin === undefined ? {} : { pin: p.pin * k }),
    ...(p.off === undefined ? {} : { off: p.off * k }),
  };
  const s = cycloidSizes(own);
  const w = p.width * k;
  const ringOut = p.out === 'ring';
  const hole = (arborOf(design, p.outId).diameter / 2) * k;
  const still = new Group();
  still.userData.partId = p.id;
  const pins = (count: number, r: number, size: number, low: number, high: number) =>
    merged(
      Array.from({ length: count }, (_, i) => {
        const a = (i / count) * TAU;
        return rod(size, low, high, 28).translate(r * Math.cos(a), r * Math.sin(a), 0);
      }),
    );

  const ring = new Group();
  piece.add(
    extrude(circle(s.outer, 180), [circle(own.radius + s.pin * 0.4, 180)], -w * 0.42, w * 0.2, w * 0.012),
    ...([CAST, 0.42, 0.9, ring] as const),
  );
  piece.add(pins(p.pins, own.radius, s.pin, -w * 0.41, w * 0.208), STEEL, 0.28, 1, ring);
  if (ringOut) {
    const hub = Math.max(hole * 1.8, s.outer * 0.2);
    const windows = spokeWindows(hub, s.outer * 0.88, 5, s.outer * 0.13, 0.3);
    piece.add(
      extrude(circle(s.outer, 180), [circle(s.outer * 0.94, 180)], w * 0.2, w * 0.47, w * 0.01),
      CAST,
      0.42,
      0.9,
      ring,
    );
    piece.add(
      extrude(circle(s.outer, 180), [circle(hole, 48), ...windows], w * 0.46, w * 0.5, w * 0.008),
      CAST,
      0.42,
      0.9,
      ring,
    );
  }

  const discs = ([0, 1] as const).map((which) => {
    const disc = new Group();
    const [low, high] = which ? [-w * 0.1, w * 0.18] : [-w * 0.4, -w * 0.12];
    const turn = (which * Math.PI) / (p.pins - 1);
    // Its holes stand where the pins in them are, whichever way its lobes are turned.
    const holes = holesIn(own).map((loop) =>
      loop.map(([x, y]): [number, number] => [
        x * Math.cos(turn) - y * Math.sin(turn),
        x * Math.sin(turn) + y * Math.cos(turn),
      ]),
    );
    piece.add(
      extrude(lobedDisc(own, p.pins > 40 ? 12 : 24), [circle(s.hub, 72), ...holes], low, high, w * 0.008),
      which ? GOLD : '#b79a78',
      ...([0.35, 1, disc] as const),
    );
    still.add(disc);
    return { disc, which };
  });

  // The slow side: a flange with pins that stand in the holes of both discs.
  const slow = new Group();
  piece.add(pins(TAKERS, s.takers, s.taker, -w * 0.4, w * 0.27), STEEL, 0.28, 1, slow);
  const wide = s.takers + s.taker * 1.3;
  const inner = Math.max(hole * 1.7, wide * 0.3);
  piece.add(
    extrude(
      circle(wide, 128),
      [
        circle(ringOut ? bore * 1.1 : hole, 48),
        ...spokeWindows(inner, s.takers - s.taker * 0.4, 6, s.taker * 0.9, 0.3),
      ],
      w * 0.26,
      w * 0.4,
      w * 0.012,
    ),
    ...([CAST, 0.4, 0.9, slow] as const),
  );
  if (!ringOut)
    piece.add(
      extrude(circle(inner, 72), [circle(hole, 48)], w * 0.4, w * 0.46, w * 0.01),
      STEEL,
      0.32,
      1,
      slow,
    );

  // The shaft with its two round pieces off the middle.
  const cam = new Group();
  for (const which of [0, 1]) {
    const x = which ? -s.off : s.off;
    const [low, high] = which ? [-w * 0.1, w * 0.18] : [-w * 0.42, -w * 0.12];
    const middle = circle(Math.min(bore, s.hub * 0.8), 48).map(([a, b]): [number, number] => [a - x, b]);
    piece.add(
      extrude(circle(s.hub * 0.97, 72), [middle], low, high, w * 0.01),
      STEEL,
      0.32,
      1,
      cam,
    ).position.x = x;
  }
  mount(cam);
  if (ringOut) mount(ring, p.outId);
  else still.add(ring);
  if (ringOut) still.add(slow);
  else mount(slow, p.outId);
  fix(still);

  tick(() => {
    for (const { disc, which } of discs) {
      const at = discPose(own, which, simulation.position(p.arborId), simulation.position(p.outId));
      disc.position.set(at.x, at.y, 0);
      disc.rotation.z = at.lobes;
    }
  });
};

import { Group } from 'three/webgpu';
import { arborOf, type RodPart } from '../../engine/design';
import { capsule, circle } from '../../engine/outline';
import { besideOf } from '../../engine/parts/beside';
import { barAt, crankArm, gripOf, isForked, rodSizes, sharing } from '../../engine/parts/rod';
import { simulation } from '../../state/simulation';
import { rod as round } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { CAST, GOLD, IRON, STEEL } from './tones';

export const rod: Builder<RodPart> = (p, { design, k, piece, fix, tick }) => {
  const to = besideOf(design, p.arborId, p.outId);
  if (!to) return;
  const { crank, pin, own } = gripOf(p, design);
  const { bar, eye, pin: r, web } = rodSizes(p);
  const [long, thick, z] = [to.distance * k, p.thickness * k, barAt(p) * k];
  const place = new Group();
  fix(place);
  const arm = new Group();
  arm.userData.partId = p.id;
  // It never leans: both ends go round alike.
  arm.rotation.z = Math.atan2(to.y, to.x);
  const travel = new Group();
  travel.add(arm);
  place.add(travel);

  const shared = (arborId: string) => sharing(p, design).some((q) => [q.arborId, q.outId].includes(arborId));
  const steel = (body: ReturnType<typeof extrude>) => piece.add(body, STEEL, 0.34, 1, arm);
  const [e, h, half] = [eye * k, bar * k, thick * 0.3];
  const ends = [p.arborId, p.outId].map((id) => ({ fork: isForked(p, design, id), shared: shared(id) }));
  const [first, last] = ends as [(typeof ends)[0], (typeof ends)[0]];
  // Next to another rod, a fork leaves the middle to that.
  const from = first.fork ? e * 1.5 : 0;
  const till = long - (last.fork ? e * 1.5 : 0);
  steel(extrude(capsule(from, 0, till, 0, h * 0.8), [], -half, half, half * 0.3)).position.z = z;
  for (const s of [-1, 1]) {
    const groove = capsule(e * 1.9, 0, long - e * 1.9, 0, h * 0.42);
    const face = s * half;
    const mesh = piece.add(
      extrude(groove, [], face - thick * 0.012, face + thick * 0.012, 0),
      IRON,
      0.6,
      0.7,
      arm,
    );
    mesh.position.z = z;
  }
  for (const [i, x] of [0, long].entries()) {
    const { fork, shared: two } = ends[i] as (typeof ends)[0];
    const inward = i === 0 ? 1 : -1;
    const ring = (low: number, high: number) => {
      steel(extrude(circle(e, 64), [circle(r * 1.2 * k, 40)], low, high, thick * 0.05)).position.set(x, 0, z);
      const bush = extrude(
        circle(r * 1.24 * k, 40),
        [circle(r * 0.9 * k, 40)],
        low - thick * 0.02,
        high + thick * 0.02,
        0,
      );
      piece.add(bush, GOLD, 0.32, 1, arm).position.set(x, 0, z);
    };
    if (!fork) {
      const wide = two ? 0.24 : 0.5;
      ring(-thick * wide, thick * wide);
      continue;
    }
    for (const s of [-1, 1]) {
      const [low, high] = s < 0 ? [-thick * 0.5, -thick * 0.28] : [thick * 0.28, thick * 0.5];
      ring(low, high);
      const cheek = extrude(
        capsule(x + inward * e * 0.9, 0, x + inward * e * 1.7, 0, h * 0.75),
        [],
        ...([low, high] as const),
        thick * 0.04,
      );
      steel(cheek).position.z = z;
    }
  }

  // Without a wheel to hold on to, it has a crank of its own at that end.
  const cranks: Group[] = [];
  const back = z - thick / 2 - web * k * 1.05;
  for (const [i, arborId] of [p.arborId, p.outId].entries()) {
    if (!own[i]) continue;
    const shaft = (arborOf(design, arborId).diameter / 2) * k;
    const group = new Group();
    group.userData.partId = p.id;
    const shape = crankArm(crank * k, shaft, r * k);
    piece.add(
      extrude(shape, [circle(shaft, 48)], back, back + web * k, thick * 0.12),
      CAST,
      0.45,
      0.8,
      group,
    );
    const bolt = piece.add(
      round(r * 0.9 * k, back + web * 0.3 * k, z + thick * 0.62, 40),
      STEEL,
      0.32,
      1,
      group,
    );
    bolt.position.x = crank * k;
    if (i === 1) group.position.set(to.x * k, to.y * k, 0);
    place.add(group);
    cranks.push(group);
  }
  piece.adopt(place);
  tick(() => {
    const angle = pin + simulation.turned(p.arborId);
    travel.position.set(crank * k * Math.cos(angle), crank * k * Math.sin(angle), 0);
    for (const c of cranks) c.rotation.z = angle;
  });
};

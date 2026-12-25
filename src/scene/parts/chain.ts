import { Group, Matrix4 } from 'three/webgpu';
import { arborOf, type ChainPart } from '../../engine/design';
import { capsule, circle, spokeWindows } from '../../engine/outline';
import { atOther } from '../../engine/parts/beside';
import { chainHalf, chainRun, sprocketOutline, sprocketRadius } from '../../engine/parts/chain';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { STEEL } from './tones';

export const chain: Builder<ChainPart> = (p, { design, k, piece, bore, mount, fix, tick }) => {
  const pitch = p.pitch * k;
  const [half, wide] = [(p.width / 2) * k, chainHalf(p) * k];
  const sprocket = (into: Group, teeth: number, hole: number) => {
    const r = sprocketRadius(p.pitch, teeth) * k;
    const own = circle(hole, 48);
    const wheel = r * 0.8;
    const windows = wheel > hole * 3 ? spokeWindows(hole * 2, wheel, 5, r * 0.13, 0.25) : [];
    const outline = sprocketOutline(p.pitch, teeth).map(([x, y]): [number, number] => [x * k, y * k]);
    piece.add(
      extrude(outline, [own, ...windows], -half * 0.9, half * 0.9, half * 0.25),
      '#b3a79a',
      0.34,
      1,
      into,
    );
    piece.add(extrude(circle(hole * 1.8), [own], -wide * 0.9, wide * 0.9, 0.3), STEEL, 0.32, 1, into);
  };
  sprocket(piece.group, p.teeth, bore);
  mount();
  const second = new Group();
  const seat = new Group();
  second.userData.partId = p.id;
  seat.position.z = (atOther(p) - p.at) * k;
  sprocket(seat, p.outTeeth, (arborOf(design, p.outId).diameter / 2) * k);
  second.add(seat);
  mount(second, p.outId);

  const run = chainRun(p, design);
  if (!run) return;
  const loop = new Group();
  loop.userData.partId = p.id;
  const { links, step, wrap } = run;
  const rollers = piece.many(rod(pitch * 0.31, -wide, wide, 14), links, '#d0cac1', 0.3, loop);
  const [r, t] = [pitch * 0.36, half * 0.24];
  const plates = piece.many(
    extrude(capsule(0, 0, step * k, 0, r), [], -t / 2, t / 2, t * 0.2),
    ...([links * 2, '#8f867b', 0.4, loop] as const),
  );
  fix(loop);
  const at = new Matrix4();
  let shown = Number.NaN;
  tick(() => {
    const travel = run.travel(simulation.angle(p.arborId));
    if (travel === shown) return;
    shown = travel;
    const spots = Array.from({ length: links }, (_, i) => wrap.at(travel + i * step));
    spots.forEach(({ x, y }, i) => {
      rollers.setMatrixAt(i, at.makeTranslation(x * k, y * k, 0));
      const next = spots[(i + 1) % links] as (typeof spots)[0];
      const turn = Math.atan2(next.y - y, next.x - x);
      // Wide and narrow links take turns.
      const z = i % 2 === 0 ? wide - t * 0.6 : wide - t * 1.8;
      for (const side of [0, 1]) {
        at.makeRotationZ(turn).setPosition(x * k, y * k, side === 0 ? z : -z);
        plates.setMatrixAt(i * 2 + side, at);
      }
    });
    rollers.instanceMatrix.needsUpdate = true;
    plates.instanceMatrix.needsUpdate = true;
  });
};

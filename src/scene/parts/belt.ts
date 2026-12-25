import { BoxGeometry, BufferAttribute, BufferGeometry, Group } from 'three/webgpu';
import type { BeltPart } from '../../engine/design';
import { arborOf } from '../../engine/design';
import { circle, spokeWindows } from '../../engine/outline';
import { beltLevel, beltThickness, beltWrap, rimOf, stepHeight, stepOf } from '../../engine/parts/belt';
import { atOther } from '../../engine/parts/beside';
import type { Wrap } from '../../engine/parts/wrap';
import { simulation } from '../../state/simulation';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { slide } from './slide';
import { CAST } from './tones';

const LEATHER = '#7a5f4b';
const LACE = '#cdb89c';

/** A flat band with a rectangular section that runs along a loop. */
function band(wrap: Wrap, thickness: number, width: number, k: number): BufferGeometry {
  const count = 240;
  const position: number[] = [];
  const normal: number[] = [];
  const rings = Array.from({ length: count + 1 }, (_, i) => {
    const { x, y, angle } = wrap.at(((i % count) / count) * wrap.length);
    return { x: x * k, y: y * k, nx: Math.sin(angle), ny: -Math.cos(angle) };
  });
  const [t, w] = [(thickness / 2) * k, (width / 2) * k];
  // Outside, top, inside, bottom: two corners each, across the band and along the axis.
  const faces = [
    { from: [t, -w], to: [t, w], n: [1, 0] },
    { from: [t, w], to: [-t, w], n: [0, 1] },
    { from: [-t, w], to: [-t, -w], n: [-1, 0] },
    { from: [-t, -w], to: [t, -w], n: [0, -1] },
  ] as const;
  for (let i = 0; i < count; i++) {
    const [a, b] = [rings[i], rings[i + 1]] as [(typeof rings)[0], (typeof rings)[0]];
    for (const { from, to, n } of faces) {
      const put = (r: typeof a, [out, z]: readonly [number, number]) => {
        position.push(r.x + r.nx * out, r.y + r.ny * out, z);
        normal.push(r.nx * n[0], r.ny * n[0], n[1]);
      };
      for (const [r, c] of [
        [a, from],
        [b, from],
        [b, to],
        [a, from],
        [b, to],
        [a, to],
      ] as const)
        put(r, c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(Float32Array.from(normal), 3));
  return geometry;
}

export const belt: Builder<BeltPart> = (p, { design, k, piece, bore, mount, fix, tick }) => {
  const other = arborOf(design, p.outId);
  const steps = p.steps ?? 1;
  const high = (stepHeight(p) / 2) * k;
  const lip = (stepHeight(p) - p.width) * 0.5 * k;
  const pulley = (into: Group, side: 0 | 1, hole: number, flip: number) => {
    for (let i = 0; i < steps; i++) {
      const r = stepOf(p, i)[side];
      const [seat, rim] = [(r - beltThickness(p) / 2) * k, rimOf(p, r) * k];
      const z = flip * beltLevel(p, i) * k;
      const add = (outer: number, holes: ReturnType<typeof circle>[], from: number, to: number) => {
        piece.add(extrude(circle(outer, 96), holes, from, to, lip * 0.3), CAST, 0.4, 0.8, into).position.z =
          z;
      };
      const wide = seat * 0.82;
      const open = steps === 1 && wide > hole * 3;
      const windows = open ? spokeWindows(hole * 2, wide, 5, seat * 0.14, 0) : [];
      const own = [circle(hole, 48)];
      add(rim, open ? [circle(wide, 72)] : own, -high, -high + lip);
      add(rim, open ? [circle(wide, 72)] : own, high - lip, high);
      add(seat, open ? [circle(wide, 72)] : own, -high + lip, high - lip);
      if (!open) continue;
      add(wide * 1.01, [...own, ...windows], -high * 0.4, high * 0.4);
      add(hole * 1.9, own, -high * 0.9, high * 0.9);
    }
  };
  const first = new Group();
  pulley(first, 0, bore, 1);
  piece.group.add(first);
  mount();
  const second = new Group();
  const seat = new Group();
  second.userData.partId = p.id;
  seat.position.z = (atOther(p) - p.at) * k;
  pulley(seat, 1, (other.diameter / 2) * k, p.flip ?? 1);
  second.add(seat);
  mount(second, p.outId);

  const wrap = beltWrap(p, design);
  if (!wrap) return;
  const strap = new Group();
  strap.userData.partId = p.id;
  const run = new Group();
  strap.add(run);
  piece.add(band(wrap, beltThickness(p), p.width, k), LEATHER, 0.75, 0, run);
  // The seam shows how the belt runs.
  const thick = beltThickness(p) * k;
  const seams = [0, 1, 2].map(() =>
    piece.add(new BoxGeometry(p.width * 0.28 * k, thick * 1.12, p.width * 0.86 * k), LACE, 0.7, 0, run),
  );
  fix(strap);
  const start = simulation.turned(p.arborId);
  tick(() => {
    const way = (simulation.turned(p.arborId) - start) * stepOf(p, p.step ?? 0)[0];
    seams.forEach((seam, i) => {
      const { x, y, angle } = wrap.at(way + (i / seams.length) * wrap.length);
      seam.position.set(x * k, y * k, 0);
      seam.rotation.z = angle;
    });
  });
  tick(
    slide(p.id, beltLevel(p) * k, (z) => {
      run.position.z = z;
    }),
  );
};

import { Group, LatheGeometry, TorusGeometry, Vector2 } from 'three/webgpu';
import type { WeightPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { GOLD, IRON, TAU } from './tones';

export const weight: Builder<WeightPart> = (p, { design, k, piece, arbor, model, mount, lift, tick }) => {
  const drum = new Group();
  const [r, high] = [p.drum * k, p.height * k];
  const s = (p.size ?? 1) * k;
  for (const z of [-high / 2, high / 2 - 2 * s])
    piece.add(extrude(circle(r + 3 * s), [circle(s)], z, z + 2 * s, 0.4 * s), GOLD, 0.32, 1, drum);
  piece.add(rod(r - s, -high / 2, high / 2), GOLD, 0.32, 1, drum);
  for (let z = -high / 2 + 3 * s; z < high / 2 - 2 * s; z += 2 * s)
    piece.add(new TorusGeometry(r - 0.4 * s, s, 10, 72), '#6f5a45', 0.8, 0, drum).position.z = z;
  drum.userData.partId = p.id;
  mount(drum);
  if (design.pose !== 'upright') return;
  const hang = new Group();
  const shell: Vec2[] = [
    [0, 0],
    [10.4, 0],
    [11, 0.8],
    [11, 49],
    [10.2, 50],
    [3, 52],
    [0, 52],
  ];
  const body = new LatheGeometry(
    shell.map(([x, y]) => new Vector2(x * s, y * s)),
    64,
  );
  const large = design.kind === 'large';
  piece.add(body, large ? IRON : GOLD, large ? 0.55 : 0.3, large ? 0.7 : 1, hang).position.y = -52 * s;
  const cord = piece.add(rod(0.8 * s, 0, 1, 12).rotateX(Math.PI / 2), '#6f5a45', 0.8, 0);
  piece.group.add(hang);
  piece.group.position.set(arbor.x * k - r, arbor.y * k, 0);
  lift(piece.group, p.at);
  model.add(piece.group);
  const turns = p.drop / (TAU * p.drum);
  tick(() => {
    const left = (simulation.woundOf(p.id) ?? turns) / turns;
    // Only part of the drop is shown, so that the clock still fits its stand.
    const down = 50 * s + (1 - left) * Math.min(p.drop * k, 170 * s);
    cord.scale.y = down;
    hang.position.y = -down;
  });
};

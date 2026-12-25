import { Group } from 'three/webgpu';
import type { Part } from '../../engine/design';
import { halfHeight } from '../../engine/design';
import type { InnerTrain } from '../../engine/parts/inner';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import type { Bench } from './bench';
import { cog } from './calendar';
import { CAST, STEEL } from './tones';

type Works = Pick<Bench, 'k' | 'piece' | 'model' | 'lift' | 'tick'> & {
  /** Where a real height is drawn, with the levels moved apart. */
  height: (z: number) => number;
};

/** The wheels inside of a part, each at its own level, and the pins that they turn on. */
export function buildInner(part: Part, train: InnerTrain, { k, piece, model, lift, tick, height }: Works) {
  const own = new Group();
  own.userData.partId = part.id;
  model.add(own);
  const wheels = train.cogs.map((c) => {
    const stand = new Group();
    stand.position.set(c.x * k, c.y * k, 0);
    own.add(stand);
    // What lies within the part itself stays there when the levels come apart.
    lift(stand, c.at, Math.abs(c.at - part.at) <= halfHeight(part) ? part.at : c.at);
    const wheel = cog(piece, stand, c.teeth, c.module * k, c.width * k, c.bore * k, c.spokes, c.material);
    for (const r of train.rollers ?? []) {
      if (r.on !== c.name) continue;
      const roller = piece.add(rod(r.radius * k, -r.half * k, r.half * k, 32), CAST, 0.4, 0.85, wheel);
      roller.position.set(r.from * k * Math.cos(r.angle), r.from * k * Math.sin(r.angle), 0);
      roller.rotation.set(0, Math.PI / 2, r.angle, 'ZYX');
    }
    return { name: c.name, wheel };
  });
  const pins = train.pins.map((p) => {
    const bar = piece.add(rod(p.radius * k, -0.5, 0.5, 32), STEEL, 0.32, 1, own);
    bar.position.set(p.x * k, p.y * k, 0);
    return { bar, ...p };
  });
  tick(() => {
    const now = simulation.motion(part);
    for (const { name, wheel } of wheels) wheel.rotation.z = now[name] ?? 0;
    for (const { bar, low, high } of pins) {
      const [a, b] = [height(low), height(high)];
      bar.scale.z = b - a;
      bar.position.z = (a + b) / 2;
    }
  });
}

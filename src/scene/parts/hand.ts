import { Group } from 'three/webgpu';
import type { HandPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { BLUED } from './tones';

export const hand: Builder<HandPart> = (p, { k, piece, arbor, model, lift, tick }) => {
  const l = p.length * k;
  const w = l * (p.shows === 'hour' ? 0.045 : p.shows === 'minute' ? 0.026 : 0.009);
  const outline: Vec2[] = [
    [w * 0.7, -l * 0.16],
    [w, l * 0.72],
    [0, l],
    [-w, l * 0.72],
    [-w * 0.7, -l * 0.16],
  ];
  const hex = p.shows === 'second' ? '#a8472d' : BLUED;
  const needle = new Group();
  const thick = Math.min(0.7, w * 0.5);
  piece.add(extrude(outline, [], -thick, thick, thick * 0.3), hex, 0.34, 0.85, needle);
  piece.add(
    rod(Math.max((arbor.diameter / 2) * k * 1.5, w * 1.5), -thick * 1.6, thick * 1.6, 40),
    hex,
    0.34,
    0.85,
    needle,
  );
  piece.group.add(needle);
  if (p.faces === 'down') piece.group.rotation.y = Math.PI;
  piece.group.position.set(arbor.x * k, arbor.y * k, 0);
  lift(piece.group, p.at);
  model.add(piece.group);
  tick(() => {
    needle.rotation.z = -simulation.hand(p.shows, arbor.id, p.faces);
  });
};

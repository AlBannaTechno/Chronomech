import { Group } from 'three/webgpu';
import type { HandPart } from '../../engine/design';
import { simulation } from '../../state/simulation';
import { needle } from '../dial';
import { rod } from '../hardware';
import type { Builder } from './bench';
import { BLUED } from './tones';

export const hand: Builder<HandPart> = (p, { k, piece, arbor, model, lift, tick }) => {
  const l = p.length * k;
  const w = l * (p.shows === 'hour' ? 0.075 : p.shows === 'minute' ? 0.043 : 0.013);
  const hex = p.shows === 'second' ? '#a8472d' : BLUED;
  const pointer = new Group();
  const thick = Math.min(0.9, w * 0.45);
  piece.add(needle(l, w, l * (p.shows === 'second' ? 0.24 : 0.14), thick), hex, 0.42, 0.7, pointer);
  const hub = Math.max((arbor.diameter / 2) * k * 1.5, w * 1.25);
  piece.add(rod(hub, -thick * 0.6, thick * 1.5, 40), hex, 0.42, 0.7, pointer);
  piece.group.add(pointer);
  if (p.faces === 'down') piece.group.rotation.y = Math.PI;
  piece.group.position.set(arbor.x * k, arbor.y * k, 0);
  lift(piece.group, p.at);
  model.add(piece.group);
  tick(() => {
    pointer.rotation.z = -simulation.hand(p.shows, arbor.id, p.faces);
  });
};

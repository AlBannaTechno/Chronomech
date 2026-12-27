import { Group } from 'three/webgpu';
import type { HandPart } from '../../engine/design';
import { isOpen, SCALE } from '../../engine/openframe';
import { offCentre } from '../../engine/parts/hand';
import { simulation } from '../../state/simulation';
import { needle, smallRing } from '../dial';
import { rod } from '../hardware';
import type { Builder } from './bench';
import { BLUED } from './tones';

export const hand: Builder<HandPart> = (p, { k, piece, arbor, model, lift, tick, design }) => {
  const l = p.length * k;
  const w = l * { hour: 0.075, minute: 0.043, day: 0.03, second: 0.013 }[p.shows];
  const hex = p.shows === 'second' ? '#a8472d' : BLUED;
  const pointer = new Group();
  const thick = Math.min(0.9, w * 0.45);
  piece.add(needle(l, w, l * (p.shows === 'second' ? 0.24 : 0.14), thick), hex, 0.42, 0.7, pointer);
  const hub = Math.max((arbor.diameter / 2) * k * 1.5, w * 1.25);
  piece.add(rod(hub, -thick * 0.6, thick * 1.5, 40), hex, 0.42, 0.7, pointer);
  piece.group.add(pointer);
  const dial = design.plates.find((q) => q.role === 'dial');
  if (dial && offCentre(design, p)) {
    const ring = smallRing(
      l * SCALE.outer,
      p.shows === 'day' ? 24 : 60,
      p.shows === 'day' ? 6 : 15,
      isOpen(dial) ? l * SCALE.inner : undefined,
    );
    ring.position.z = -Math.abs(p.at - (p.faces === 'down' ? dial.z : dial.z + dial.thickness)) * k + 0.18;
    piece.group.add(ring);
  }
  if (p.faces === 'down') piece.group.rotation.y = Math.PI;
  piece.group.position.set(arbor.x * k, arbor.y * k, 0);
  lift(piece.group, p.at);
  model.add(piece.group);
  tick(() => {
    pointer.rotation.z = -simulation.hand(p.shows, arbor.id, p.faces);
  });
};

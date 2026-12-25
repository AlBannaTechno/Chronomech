import { Group } from 'three/webgpu';
import type { CrownPart, RotorPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { capsule, circle } from '../../engine/outline';
import { polar } from '../../engine/parts/calendar';
import { crownWorks } from '../../engine/parts/crown';
import { rotorShape } from '../../engine/parts/rotor';
import { simulation } from '../../state/simulation';
import { rod } from '../hardware';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { cog } from './calendar';
import { BLUED, CAST, GARNET, GOLD, STEEL, TAU } from './tones';

const DEG = Math.PI / 180;

export const crown: Builder<CrownPart> = (p, { k, piece, arbor, model, lift, tick }) => {
  const works = crownWorks(p);
  const [half, m] = [(p.width / 2) * k, works.module * k];
  const own = piece.group;
  own.position.set(arbor.x * k, arbor.y * k, 0);
  model.add(own);
  lift(own, p.at);
  const ratchet = cog(piece, own, p.teeth, m, p.width * k, p.radius * 0.2 * k);
  const square = p.radius * 0.17 * k;
  piece.add(
    extrude(
      [
        [-square, -square],
        [square, -square],
        [square, square],
        [-square, square],
      ],
      [],
      -half,
      half * 1.5,
      0.2,
    ),
    BLUED,
    0.34,
    0.9,
    ratchet,
  );
  const at = polar(works.distance * k, p.direction);
  const stand = new Group();
  stand.position.set(at.x, at.y, 0);
  own.add(stand);
  const wheel = cog(piece, stand, works.middle, m, p.width * k, m * 3);
  piece.add(rod(m * 5, half, half * 1.7, 40), BLUED, 0.34, 0.9, stand);
  piece.add(
    extrude(
      [
        [-m * 4.4, -m * 0.5],
        [m * 4.4, -m * 0.5],
        [m * 4.4, m * 0.5],
        [-m * 4.4, m * 0.5],
      ],
      [],
      half * 1.7,
      half * 1.74,
      0.02,
    ),
    '#2f4353',
    0.5,
    0.5,
    stand,
  );
  // The click falls into the teeth of the ratchet and keeps it from running back.
  const click = new Group();
  click.rotation.z = (p.direction + 130) * DEG;
  own.add(click);
  const r = p.radius * k;
  piece.add(
    extrude(capsule(r * 1.04, 0, r * 1.5, r * 0.42, r * 0.06), [], -half, half, 0.2),
    STEEL,
    0.32,
    1,
    click,
  );
  const pivot = piece.add(rod(r * 0.13, -half, half * 1.6, 32), BLUED, 0.34, 0.9, click);
  pivot.position.set(r * 1.5, r * 0.42, 0);

  // Everything on the stem is built upright and then laid down, pointing outwards.
  const lying = new Group();
  lying.rotation.set(0, Math.PI / 2, 0);
  lying.position.z = -works.drop * k;
  const way = new Group();
  way.rotation.z = p.direction * DEG;
  own.add(way);
  way.add(lying);
  const stem = new Group();
  lying.add(stem);
  const [meet, long, knob] = [works.meet * k, p.length * k, works.crown * k];
  piece.add(rod(works.stem * k, meet - works.pinion * 0.7 * k, long, 40), STEEL, 0.32, 1, stem);
  const small = cog(piece, stem, p.pinion, m, works.pinion * 1.1 * k, works.stem * k);
  small.position.z = meet;
  piece.add(
    rod(works.stem * 1.8 * k, meet + works.pinion * 1.1 * k, meet + works.pinion * 1.9 * k, 40),
    STEEL,
    0.32,
    1,
    stem,
  );
  const flutes = 30;
  const outline = Array.from({ length: flutes * 8 }, (_, i): Vec2 => {
    const a = (i / (flutes * 8)) * TAU;
    const q = knob * (0.965 + 0.035 * Math.min(1, 1.6 * Math.abs(Math.cos((a * flutes) / 2))));
    return [q * Math.cos(a), q * Math.sin(a)];
  });
  piece.add(extrude(outline, [], long - knob * 0.5, long + knob * 0.45, knob * 0.07), GOLD, 0.34, 1, stem);
  piece.add(rod(knob * 0.78, long + knob * 0.4, long + knob * 0.55, 64), GOLD, 0.34, 1, stem);
  tick(() => {
    const now = simulation.motion(p);
    ratchet.rotation.z = now.ratchet ?? 0;
    wheel.rotation.z = now.wheel ?? 0;
    stem.rotation.z = now.stem ?? 0;
  });
};

export const rotor: Builder<RotorPart> = (p, { k, piece, arbor, model, lift, tick }) => {
  const own = piece.group;
  own.position.set(arbor.x * k, arbor.y * k, 0);
  model.add(own);
  lift(own, p.at);
  const half = (p.width / 2) * k;
  const shape = rotorShape(p.radius * k);
  const swing = new Group();
  own.add(swing);
  piece.add(extrude(shape.web, shape.windows, half * 0.3, half * 0.85, 0.25), STEEL, 0.36, 0.8, swing, true);
  piece.add(extrude(shape.rim, [], -half, half, 0.5), CAST, 0.4, 0.85, swing);
  const { hub } = shape;
  piece.add(extrude(circle(hub * 1.28, 96), [circle(hub * 0.8, 64)], 0, half, 0.3), GOLD, 0.34, 1, swing);
  piece.add(rod(hub * 0.76, -half, half * 1.1, 64), STEEL, 0.34, 1, own);
  piece.add(rod(hub * 0.2, half, half * 1.25, 32), GARNET, 0.3, 0.1, own);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    const screw = piece.add(rod(hub * 0.14, half, half * 1.3, 24), BLUED, 0.34, 0.9, own);
    screw.position.set(hub * 0.5 * Math.cos(a), hub * 0.5 * Math.sin(a), 0);
  }
  tick(() => {
    swing.rotation.z = simulation.motion(p).rotor ?? 0;
  });
};

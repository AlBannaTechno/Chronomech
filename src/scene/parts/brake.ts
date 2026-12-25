import { BoxGeometry, Group, TorusGeometry } from 'three/webgpu';
import type { BrakePart } from '../../engine/design';
import { floorOf } from '../../engine/frame';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { HOIST, hoistTorque } from '../../engine/parts/brake';
import { simulation } from '../../state/simulation';
import { brakeUnit, motorBody, rod } from '../hardware';
import { extrude } from '../solids';
import type { Bench, Builder } from './bench';
import { CAST, GOLD, STEEL, TAU } from './tones';

const CORD = '#6f5a45';

export const brake: Builder<BrakePart> = (p, bench) => {
  if (p.type === 'fan') return fan(p, bench);
  if (p.type === 'hoist') return hoist(p, bench);
  const still = new Group();
  still.scale.setScalar((p.size ?? 1) * bench.k);
  if (p.type === 'generator') {
    const { group, rotor } = motorBody();
    group.position.z = -31;
    still.add(group);
    still.userData.partId = p.id;
    bench.fix(still);
    bench.tick(() => {
      rotor.rotation.z = simulation.angle(bench.arbor.id);
    });
    return;
  }
  const { disc, calipers } = brakeUnit();
  still.add(disc, calipers);
  still.userData.partId = p.id;
  bench.fix(still);
  bench.tick(() => {
    disc.rotation.z = simulation.angle(bench.arbor.id);
  });
};

/** Blades that push air, set at an angle so that they push it along the arbor. */
function fan(p: BrakePart, { k, piece, bore, mount }: Bench) {
  const s = (p.size ?? 1) * k;
  const [hub, tip] = [Math.max(11 * s, bore * 1.7), 50 * s];
  piece.add(extrude(circle(hub), [circle(bore, 40)], -7 * s, 7 * s, s), CAST, 0.36, 0.9);
  const blade: Vec2[] = Array.from({ length: 48 }, (_x, i) => {
    const a = (i / 48) * TAU;
    const x = (hub + tip) / 2 + ((tip - hub) / 2 + 2 * s) * Math.cos(a);
    // Wider toward the tip.
    return [x, Math.sin(a) * s * (6 + (11 * (x - hub)) / (tip - hub))];
  });
  for (let i = 0; i < 5; i++) {
    const arm = new Group();
    arm.rotation.z = (i * TAU) / 5;
    const one = piece.add(extrude(blade, [], -0.8 * s, 0.8 * s, 0.3 * s), GOLD, 0.34, 1, arm);
    one.rotation.x = 0.55;
    piece.group.add(arm);
  }
  mount();
}

/** A drum that winds up a cord with a mass at its end. */
function hoist(p: BrakePart, { design, k, piece, arbor, bore, model, mount, fix, lift, tick }: Bench) {
  const s = (p.size ?? 1) * k;
  const [r, half, winds] = [(p.drum ?? HOIST.drum) * k, 10 * s, p.winds ?? 1];
  const drum = new Group();
  drum.userData.partId = p.id;
  for (const z of [-half, half - 2 * s])
    piece.add(
      extrude(circle(r + 6 * s, 96), [circle(bore, 40)], z, z + 2 * s, 0.4 * s),
      CAST,
      0.36,
      0.9,
      drum,
    );
  piece.add(rod(Math.max(bore * 1.05, r - s), -half + s, half - s), STEEL, 0.34, 1, drum);
  for (let z = -half + 3.4 * s; z < half - 2.4 * s; z += 2 * s)
    piece.add(new TorusGeometry(r, s, 10, 72), CORD, 0.8, 0, drum).position.z = z;
  mount(drum);

  const size = s * Math.min(34, 12 + 5 * Math.cbrt(hoistTorque(p) / ((9.81 * r) / k / 1000)));
  const pull = new Group();
  pull.userData.partId = p.id;
  const cord = piece.add(rod(0.8 * s, 0, 1, 12).rotateX(Math.PI / 2), CORD, 0.8, 0, pull);
  const load = piece.add(new BoxGeometry(size, size, Math.min(size, 24 * s)), '#8f7a68', 0.6, 0.1, pull);
  // The cord leaves the drum where it moves up, or in, when the drum winds.
  if (arbor.lying) {
    // Across a lying arbor, its first direction points up.
    pull.rotation.z = -Math.PI / 2;
    pull.position.y = -winds * r;
    const place = new Group();
    place.add(pull);
    fix(place);
  } else {
    pull.position.set(arbor.x * k + winds * r, arbor.y * k, 0);
    model.add(pull);
    lift(pull, p.at);
  }
  const full = p.lift ?? HOIST.lift;
  // Only part of the way is shown, so that it fits beside the rest.
  const clear = r * 0.4 + size / 2;
  const free = arbor.lying && (arbor.lying.z - floorOf(design)) * k;
  const room = free ? Math.max(4, free - size - clear) : design.pose === 'upright' ? 150 : 130;
  tick(() => {
    const rise = simulation.turned(arbor.id) * winds * ((p.drum ?? HOIST.drum) / full);
    const down = clear + room * (1 - Math.min(1, Math.max(0, rise)));
    cord.scale.y = down;
    load.position.y = -down - size / 2;
  });
}

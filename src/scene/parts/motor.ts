import { Group } from 'three/webgpu';
import type { MotorPart } from '../../engine/design';
import { simulation } from '../../state/simulation';
import { motorBody } from '../hardware';
import type { Builder } from './bench';

export const motor: Builder<MotorPart> = (p, { arbor, k, fix, tick }) => {
  const { group, rotor } = motorBody();
  const still = new Group();
  still.add(group);
  group.position.z = -31;
  still.scale.setScalar((p.size ?? 1) * k);
  still.userData.partId = p.id;
  fix(still);
  tick(() => {
    rotor.rotation.z = simulation.angle(arbor.id);
  });
};

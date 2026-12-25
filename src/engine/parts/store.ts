import { type Store, storeTorque } from '../regulator';
import type { PartSpec } from './types';

/** Speed at which a spring or weight runs down when no escapement holds it back, rad/s. */
const LOOSE = 2 * Math.PI;

/** What a mainspring and a weight have in common. */
export function runsDown<P extends Store>(): Pick<PartSpec<P>, 'source' | 'efforts'> {
  return {
    source: (p) => ({ torque: Math.max(1e-6, storeTorque(p, 1)), speed: LOOSE }),
    efforts: (p, { way }) => {
      const torque = Math.max(1e-6, storeTorque(p, 1));
      const push = torque * way(p.arborId);
      return [
        {
          ...{ terms: [{ body: p.arborId, k: 1 }], part: p },
          at: (speed) => [push - (torque * speed) / LOOSE, -torque / LOOSE],
        },
      ];
    },
  };
}

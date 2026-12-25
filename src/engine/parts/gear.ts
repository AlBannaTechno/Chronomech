import { GEAR_TYPES, isLoose, MATERIALS, outerRadius } from '../design';
import { pitchRadius } from '../gear';
import { discInertia } from './size';
import type { SpecOf } from './types';

/** Share of a solid disc left after the spokes are cut out. */
const DISC_FILL = 0.6;

/** Gears have a tool, a panel and contacts of their own, so there is little left to say here. */
export const gear: SpecOf<'gear'> = {
  label: 'Gear',
  numbers: {
    teeth: [1, 1000],
    module: [1e-3, 1e3],
    width: [1e-4, 1e5],
    spokes: [0, 60],
    pressureAngle: [0.05, 1],
    'helix?': [-80, 80],
    'mateTeeth?': [1, 1000],
    'worm?': [1, 200],
  },
  choices: () => ({ type: Object.keys(GEAR_TYPES), material: Object.keys(MATERIALS) }),
  halfHeight: (p) => p.width / 2,
  reach: (p) => outerRadius(p),
  inertia: (p) => discInertia(pitchRadius(p), p.width, MATERIALS[p.material].density, DISC_FILL),
  review: (p, { design, say }) => {
    if (!isLoose(p)) return;
    const caught = design.parts.some((q) => q.kind === 'shifter' && q.arborId === p.arborId);
    const alone = !design.parts.some((q) => q.id !== p.id && q.arborId === p.arborId);
    if (!caught && !alone)
      say('warning', `${p.name} runs loose, so it does not turn its arbor. Add a shifter beside it.`, p.id);
  },
};

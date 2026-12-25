import type { Part } from '../../engine/design';
import { belt } from './belt';
import type { Bench, Builder } from './bench';
import { brake } from './brake';
import { cam } from './cam';
import { chain } from './chain';
import { clutch } from './clutch';
import { crank } from './crank';
import { differential } from './differential';
import { escapement } from './escapement';
import { flywheel } from './flywheel';
import { freewheel } from './freewheel';
import { gear } from './gear';
import { geneva } from './geneva';
import { hand } from './hand';
import { motor } from './motor';
import { planetary } from './planetary';
import { rack } from './rack';
import { shifter } from './shifter';
import { slider } from './slider';
import { spring } from './spring';
import { weight } from './weight';

/** How each kind of part is built as a solid. */
export const BUILDERS: { [K in Part['kind']]: Builder<Extract<Part, { kind: K }>> } = {
  ...{ gear, planetary, differential, shifter, clutch, freewheel, flywheel },
  ...{ motor, crank, spring, weight, brake, escapement, hand },
  ...{ belt, chain, rack, slider, cam, geneva },
};
export const builderOf = (part: Part) => BUILDERS[part.kind] as unknown as Builder<Part>;
export type { Bench, Builder };

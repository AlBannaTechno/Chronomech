import type { Part } from '../../engine/design';
import type { Bench, Builder } from './bench';
import { brake } from './brake';
import { clutch } from './clutch';
import { crank } from './crank';
import { differential } from './differential';
import { escapement } from './escapement';
import { flywheel } from './flywheel';
import { freewheel } from './freewheel';
import { gear } from './gear';
import { hand } from './hand';
import { millstone } from './millstone';
import { motor } from './motor';
import { planetary } from './planetary';
import { sails } from './sails';
import { shifter } from './shifter';
import { spring } from './spring';
import { steam } from './steam';
import { turbine } from './turbine';
import { waterwheel } from './waterwheel';
import { weight } from './weight';

/** How each kind of part is built as a solid. */
export const BUILDERS: { [K in Part['kind']]: Builder<Extract<Part, { kind: K }>> } = {
  ...{ gear, planetary, differential, shifter, clutch, freewheel, flywheel },
  ...{ motor, crank, spring, weight, brake, escapement, hand },
  ...{ waterwheel, sails, turbine, steam, millstone },
};
export const builderOf = (part: Part) => BUILDERS[part.kind] as unknown as Builder<Part>;
export type { Bench, Builder };

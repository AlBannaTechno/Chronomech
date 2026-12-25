import type { Part } from '../../engine/design';
import type { Bench, Builder } from './bench';
import { brake } from './brake';
import { date, moon, reserve } from './calendar';
import { clutch } from './clutch';
import { crank } from './crank';
import { differential } from './differential';
import { escapement } from './escapement';
import { flywheel } from './flywheel';
import { freewheel } from './freewheel';
import { gear } from './gear';
import { hand } from './hand';
import { motor } from './motor';
import { planetary } from './planetary';
import { shifter } from './shifter';
import { spring } from './spring';
import { weight } from './weight';
import { crown, rotor } from './winding';

/** How each kind of part is built as a solid. */
export const BUILDERS: { [K in Part['kind']]: Builder<Extract<Part, { kind: K }>> } = {
  ...{ gear, planetary, differential, shifter, clutch, freewheel, flywheel },
  ...{ motor, crank, spring, weight, brake, escapement, hand },
  ...{ crown, rotor, date, moon, reserve },
};
export const builderOf = (part: Part) => BUILDERS[part.kind] as unknown as Builder<Part>;
export type { Bench, Builder };

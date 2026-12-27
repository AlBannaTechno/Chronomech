import type { Part } from '../../engine/design';
import { belt } from './belt';
import type { Bench, Builder } from './bench';
import { boiler } from './boiler';
import { brake } from './brake';
import { date, moon, reserve } from './calendar';
import { cam } from './cam';
import { chain } from './chain';
import { clutch } from './clutch';
import { crank } from './crank';
import { cycloidal } from './cycloidal';
import { differential } from './differential';
import { escapement } from './escapement';
import { flywheel } from './flywheel';
import { freewheel } from './freewheel';
import { gear } from './gear';
import { geneva } from './geneva';
import { governor } from './governor';
import { hand } from './hand';
import { harmonic } from './harmonic';
import { lever } from './lever';
import { millstone } from './millstone';
import { motor } from './motor';
import { planet } from './planet';
import { planetary } from './planetary';
import { rack } from './rack';
import { railwheel } from './railwheel';
import { rod } from './rod';
import { sails } from './sails';
import { shifter } from './shifter';
import { slider } from './slider';
import { spring } from './spring';
import { steam } from './steam';
import { turbine } from './turbine';
import { wagons } from './wagons';
import { waterwheel } from './waterwheel';
import { weight } from './weight';
import { crown, rotor } from './winding';
import { alarm, chronograph, perpetual, repeater, strike } from './works';

/** How each kind of part is built as a solid. */
export const BUILDERS: { [K in Part['kind']]: Builder<Extract<Part, { kind: K }>> } = {
  ...{ gear, planetary, differential, shifter, clutch, freewheel, flywheel },
  ...{ motor, crank, spring, weight, brake, escapement, hand },
  ...{ belt, chain, rack, slider, cam, geneva },
  ...{ waterwheel, sails, turbine, steam, millstone },
  ...{ crown, rotor, date, moon, reserve },
  ...{ chronograph, alarm, strike, repeater, perpetual },
  ...{ planet, harmonic, cycloidal, lever, governor },
  ...{ railwheel, rod, wagons, boiler },
};
export const builderOf = (part: Part) => BUILDERS[part.kind] as unknown as Builder<Part>;
export type { Bench, Builder };

import { updatePart } from '../compose';
import type { Design, Part } from '../design';
import { alarm } from './alarm';
import { belt } from './belt';
import { boiler } from './boiler';
import { brake } from './brake';
import { cam } from './cam';
import { chain } from './chain';
import { chronograph } from './chronograph';
import { clutch } from './clutch';
import { crank } from './crank';
import { crown } from './crown';
import { cycloidal } from './cycloidal';
import { date } from './date';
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
import { moon } from './moon';
import { motor } from './motor';
import { perpetual } from './perpetual';
import { planet } from './planet';
import { planetary } from './planetary';
import { rack } from './rack';
import { railwheel } from './railwheel';
import { repeater } from './repeater';
import { reserve } from './reserve';
import { rod } from './rod';
import { rotor } from './rotor';
import { sails } from './sails';
import { shifter } from './shifter';
import { slider } from './slider';
import { spring } from './spring';
import { steam } from './steam';
import { strike } from './strike';
import { turbine } from './turbine';
import type { PartSpec, SpecOf } from './types';
import { wagons } from './wagons';
import { waterwheel } from './waterwheel';
import { weight } from './weight';

/**
 * Every kind of part. A new kind needs its type in the union in design.ts, a line here, one in
 * scene/parts and one in ui/parts.
 */
export const PARTS: { [K in Part['kind']]: SpecOf<K> } = {
  ...{ gear, planetary, differential, shifter, clutch, freewheel, flywheel },
  ...{ motor, crank, spring, weight, brake, escapement, hand },
  ...{ belt, chain, rack, slider, cam, geneva },
  ...{ waterwheel, sails, turbine, steam, millstone },
  ...{ crown, rotor, date, moon, reserve },
  ...{ chronograph, alarm, strike, repeater, perpetual },
  ...{ planet, harmonic, cycloidal, lever, governor },
  ...{ railwheel, rod, wagons, boiler },
};

/** The spec that belongs to a part. The kind of the part ties the two together, which the types cannot say. */
export const specOf = (part: Part) => PARTS[part.kind] as unknown as PartSpec<Part>;

/** Ids of the arbors that a part joins to its own. */
export const linksOf = (part: Part): string[] =>
  ((specOf(part).links ?? []) as readonly (keyof Part)[]).flatMap((key) => {
    const id = part[key];
    return typeof id === 'string' ? [id] : [];
  });
/** The same, without a part whose arbors stand side by side: these stand in one line with its own. */
export const inLineWithIt = (part: Part): string[] => (specOf(part).beside ? [] : linksOf(part));
/** The same part with other arbors, for a copy. */
export const relinked = (part: Part, ids: ReadonlyMap<string, string>): Part => {
  const change = ((specOf(part).links ?? []) as readonly (keyof Part)[]).map((key) => {
    const id = part[key] as string | undefined;
    return [key, id === undefined ? id : (ids.get(id) ?? id)];
  });
  return { ...part, ...Object.fromEntries(change) } as Part;
};

/** What a person does who types a value into the panel of a part, or picks one there. */
export function fillIn(design: Design, id: string, label: string, value: number | string | boolean): Design {
  const part = design.parts.find((p) => p.id === id);
  const field =
    part &&
    specOf(part)
      .fields?.(part, design)
      .find((f) => f.label === label);
  if (!field || field.type === 'fact') throw new Error(`No field "${label}"`);
  // The panel takes nothing else either.
  if (field.type === 'number') {
    const { min = -9999, max = 9999, whole } = field;
    if (Number(value) < min || Number(value) > max || (whole && !Number.isInteger(value)))
      throw new Error(`"${label}" cannot be ${value}`);
  }
  if (field.type === 'choice' && !field.options.some((o) => o.value === value))
    throw new Error(`"${label}" does not offer ${value}`);
  const change = field.to(value as never);
  return typeof change === 'function' ? change(design) : updatePart(design, id, change);
}

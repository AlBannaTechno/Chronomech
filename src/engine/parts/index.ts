import type { Part } from '../design';
import { brake } from './brake';
import { clutch } from './clutch';
import { crank } from './crank';
import { crown } from './crown';
import { date } from './date';
import { differential } from './differential';
import { escapement } from './escapement';
import { flywheel } from './flywheel';
import { freewheel } from './freewheel';
import { gear } from './gear';
import { hand } from './hand';
import { moon } from './moon';
import { motor } from './motor';
import { planetary } from './planetary';
import { reserve } from './reserve';
import { rotor } from './rotor';
import { shifter } from './shifter';
import { spring } from './spring';
import type { PartSpec, SpecOf } from './types';
import { weight } from './weight';

/**
 * Every kind of part. A new kind needs its type in the union in design.ts, a line here, one in
 * scene/parts and one in ui/parts.
 */
export const PARTS: { [K in Part['kind']]: SpecOf<K> } = {
  ...{ gear, planetary, differential, shifter, clutch, freewheel, flywheel },
  ...{ motor, crank, spring, weight, brake, escapement, hand },
  ...{ crown, rotor, date, moon, reserve },
};

/** The spec that belongs to a part. The kind of the part ties the two together, which the types cannot say. */
export const specOf = (part: Part) => PARTS[part.kind] as unknown as PartSpec<Part>;

/** Ids of the arbors that a part joins to its own. */
export const linksOf = (part: Part): string[] =>
  ((specOf(part).links ?? []) as readonly (keyof Part)[]).flatMap((key) => {
    const id = part[key];
    return typeof id === 'string' ? [id] : [];
  });
/** The same part with other arbors, for a copy. */
export const relinked = (part: Part, ids: ReadonlyMap<string, string>): Part => {
  const change = ((specOf(part).links ?? []) as readonly (keyof Part)[]).map((key) => {
    const id = part[key] as string | undefined;
    return [key, id === undefined ? id : (ids.get(id) ?? id)];
  });
  return { ...part, ...Object.fromEntries(change) } as Part;
};

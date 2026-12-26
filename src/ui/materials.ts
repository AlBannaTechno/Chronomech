import { type Arbor, type Kind, MATERIALS, type MaterialId } from '../engine/design';
import { usualSteel } from '../engine/strong/bearing';

/** Everything that a part can be made of, for a list to choose from. */
export const materials = (Object.keys(MATERIALS) as MaterialId[]).map((id) => ({
  value: id,
  label: MATERIALS[id].name,
}));

/** What shafts are made of. */
const RODS: MaterialId[] = ['carbon', 'alloy', 'case', 'steel', 'stainless', 'titanium', 'brass', 'oak'];

/** The material of an arbor, and what else it could be. */
export const rodOf = (arbor: Arbor, kind: Kind) => ({
  value: arbor.material ?? usualSteel(kind),
  options: materials.filter((m) => RODS.includes(m.value) || m.value === arbor.material),
});

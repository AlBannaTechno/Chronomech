import { standOf, withBase, withoutBase } from './base';
import { CASES } from './case';
import { fitHands, slimmed } from './compose';
import type { Design, Plate } from './design';
import { mainPlate } from './frame';
import { isOpen } from './openframe';

/** What the arbors turn in: solid plates, or bars from one bearing to the next. */
export type Held = 'plates' | 'frame';
/** How a design sits: on its back, upright on two plain legs, or upright on a base of its own. */
export type Seat = 'flat' | 'upright' | 'base';

/** What the buttons say. The player finds them by these words. */
export const HELD: Record<Held, string> = { plates: 'Plates', frame: 'Open frame' };
export const SEATS: Record<Seat, string> = { flat: 'Lying flat', upright: 'Standing', base: 'On a base' };
/** The side of a watch that its dial is on. */
export const FACES = { behind: 'Behind the plate', over: 'Over the wheels' };
/** What one plate, bridge or dial can be built as. */
export const BUILT: Record<Plate['role'], Record<Held, string>> = {
  plate: { plates: 'Solid plate', frame: 'Open frame' },
  bridge: { plates: 'Solid bridge', frame: 'Slim arms' },
  dial: { plates: 'Closed dial', frame: 'Open ring' },
};
/** Whether a button with these words belongs to the panel of the whole design. */
export const isOfDesign = (label: string) =>
  [HELD, SEATS, FACES, CASES].some((all) => Object.values(all).includes(label));

const framed = (design: Design) => design.plates.filter((p) => p.role !== 'dial');

/** Null when some are plates and some are frames, or when there is neither. */
export function heldBy(design: Design): Held | null {
  const own = framed(design);
  if (!own.some((p) => p.role === 'plate')) return null;
  if (own.every(isOpen)) return 'frame';
  return own.some(isOpen) ? null : 'plates';
}

export const seatOf = (design: Design): Seat =>
  design.pose === 'flat' ? 'flat' : design.base ? 'base' : 'upright';

/**
 * One plate as an open frame, a bridge as slim arms or a dial as a ring, or solid again. Its place and its size stay,
 * and so does all that it holds.
 */
export function opened(design: Design, id: string, open: boolean): Design {
  const plate = design.plates.find((p) => p.id === id);
  if (!plate || isOpen(plate) === open) return design;
  const { open: _open, ...solid } = plate;
  const next = {
    ...design,
    plates: design.plates.map((p) => (p.id === id ? (open ? { ...p, open } : solid) : p)),
  };
  if (plate.role === 'bridge') return slimmed(next, id, open);
  return plate.role === 'dial' ? fitHands(next) : next;
}

/** Every plate as an open frame, or every frame as a plate. */
export const buildAs = (design: Design, held: Held): Design =>
  heldBy(design) === held
    ? design
    : framed(design).reduce((made, p) => opened(made, p.id, held === 'frame'), design);

export function seatAs(design: Design, seat: Seat): Design {
  if (seatOf(design) === seat) return design;
  if (seat === 'base') return withBase(design);
  return { ...(design.base ? withoutBase(design) : design), pose: seat };
}

/** Why a design cannot get a base yet. */
export const noBase = (design: Design) =>
  mainPlate(design) ? null : 'Draw a plate or a frame first. The base goes under it.';

/** Why the dial of a watch cannot change sides: what is read on it other than hands would stay behind. */
export function noFace(design: Design): string | null {
  const read = design.parts.find((p) => p.kind !== 'hand' && 'faces' in p);
  return read
    ? `${read.name} is read on the side where the dial is now. Take it out first, and add it again afterwards.`
    : null;
}

/** Whether its feet and its parts stay over its base. Where they do not, it would tip over. */
export function tips(design: Design): boolean {
  const stand = standOf(design);
  if (!stand) return false;
  const { legs, foot, left, right, back, front, z } = stand;
  const inside = (v: number, low: number, high: number) =>
    v - foot.radius >= low - 1e-6 && v + foot.radius <= high + 1e-6;
  return !legs.every((l) => inside(l.x, left, right) && inside(z, back, front));
}

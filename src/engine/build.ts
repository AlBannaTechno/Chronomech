import { standOf, withBase, withoutBase } from './base';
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
/** Whether a button with these words belongs to the panel of the whole design. */
export const isOfDesign = (label: string) =>
  [...Object.values(HELD), ...Object.values(SEATS)].includes(label);

const framed = (design: Design) => design.plates.filter((p) => p.role === 'plate');

/** Null when some are plates and some are frames, or when there is neither. */
export function heldBy(design: Design): Held | null {
  const own = framed(design);
  if (own.length === 0) return null;
  if (own.every(isOpen)) return 'frame';
  return own.some(isOpen) ? null : 'plates';
}

export const seatOf = (design: Design): Seat =>
  design.pose === 'flat' ? 'flat' : design.base ? 'base' : 'upright';

/** One plate as an open frame, or solid again. Its place and its size stay, and so does all that it holds. */
export function opened(design: Design, id: string, open: boolean): Design {
  const change = (p: Plate): Plate => {
    if (p.id !== id || isOpen(p) === open || p.role !== 'plate') return p;
    if (open) return { ...p, open };
    const { open: _open, ...solid } = p;
    return solid;
  };
  return { ...design, plates: design.plates.map(change) };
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

/** Whether its feet and its parts stay over its base. Where they do not, it would tip over. */
export function tips(design: Design): boolean {
  const stand = standOf(design);
  if (!stand) return false;
  const { legs, foot, left, right, back, front, z } = stand;
  const inside = (v: number, low: number, high: number) =>
    v - foot.radius >= low - 1e-6 && v + foot.radius <= high + 1e-6;
  return !legs.every((l) => inside(l.x, left, right) && inside(z, back, front));
}

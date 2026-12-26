import {
  arborSpot,
  type Grip,
  lyingSpan,
  type MoveSpot,
  moveBy,
  movedBy,
  updateArbor,
  updatePart,
  updatePlate,
} from '../engine/compose';
import { type Design, KITS, nameOf, type Part, type Point } from '../engine/design';
import { type Staff, top } from '../engine/frame';
import type { Vec3 } from '../engine/space';
import { grounded } from '../engine/support';

/** The drags that the plan, the section and the 3D view share. Each only knows where its pointer is. */

// ---------------------------------------------------------------- in the plane of the plates

/** How near the pointer has to be to something that attracts it, in pixels. */
const PULL = 14;

/** The grid that snapping uses: finer when zoomed in. */
export function gridStep(k: number, base: number): number {
  let step = base;
  while (step * k < 7) step *= 2;
  while (step * k > 60) step /= 5;
  return step;
}

/** What attracts a pointer where a millimetre is `k` pixels long. */
export const gripAt = (design: Design, k: number, snap: boolean, free: boolean): Grip => ({
  ...{ reach: PULL / k, free },
  grid: snap ? gridStep(k, KITS[design.kind].grid) : 0,
});

/** An arbor near the pointer, or else the grid. */
export function settleAt(staffs: Staff[], p: Point, near: number, grid: number): Point {
  const staff = staffs.find((s) => Math.hypot(s.x - p.x, s.y - p.y) < near);
  if (staff) return { x: staff.x, y: staff.y };
  return grid > 0 ? { x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid } : p;
}

export interface Moving {
  ids: string[];
  from: Point;
  /** The arbor or plate that snaps. The others keep their distance to it. */
  lead: { id: string; x: number; y: number; arbor: boolean };
  moved: ReturnType<typeof movedBy>;
}

/** Takes hold of some things by one of them. Null when that is nothing that can be moved. */
export function takeHold(
  design: Design,
  ids: string[],
  grabbed: string,
  from: Point,
  follow: boolean,
): Moving | null {
  const arborId = design.parts.find((q) => q.id === grabbed)?.arborId ?? grabbed;
  const arbor = design.arbors.find((a) => a.id === arborId);
  const lead = arbor ?? design.plates.find((q) => q.id === grabbed);
  if (!lead) return null;
  return {
    ...{ ids, from, moved: movedBy(design, ids, follow) },
    lead: { id: lead.id, x: lead.x, y: lead.y, arbor: arbor !== undefined },
  };
}

/** Whether what is held is locked, so that a drag does nothing. */
export const isFixed = ({ lead, moved }: Moving) => !moved.arbors.has(lead.id) && !moved.plates.has(lead.id);

/** The design with the pointer at `p`, and where the lead comes to rest: in mesh, in line or on the grid. */
export function moveTo(
  design: Design,
  { lead, moved, from }: Moving,
  p: Point,
  grip: Grip,
  settle: (p: Point) => Point,
): { draft: Design; spot: MoveSpot } {
  const wish = { x: lead.x + p.x - from.x, y: lead.y + p.y - from.y };
  const spot: MoveSpot = lead.arbor
    ? arborSpot(design, lead.id, moved.arbors, wish, grip)
    : { ...settle(wish), mates: [] };
  // Back where it was is no change, whatever the rounding says.
  const [dx, dy] = [spot.x - lead.x, spot.y - lead.y];
  if (Math.hypot(dx, dy) < 1e-4) return { draft: design, spot };
  // The main plate reaches as far as what stands on it, so that nothing is pulled out into the air.
  return { draft: grounded(design, moveBy(design, moved, dx, dy)), spot };
}

export const sayMove = (design: Design, { mates }: MoveSpot) =>
  mates.length > 0 ? `In mesh with ${mates.map((m) => nameOf(design, m)).join(' and ')}` : 'Moving';

// ---------------------------------------------------------------- up and down

export interface Raising {
  id: string;
  what: 'plate' | 'part' | 'lying';
  /** Height it had when the drag began. Not a number for an arbor, which reaches from plate to plate. */
  at: number;
}

export function takeUp(design: Design, id: string): Raising {
  const plate = design.plates.find((p) => p.id === id);
  const part = design.parts.find((p) => p.id === id);
  const arbor = design.arbors.find((a) => a.id === (part?.arborId ?? id));
  // What sits on a lying arbor goes up and down with it.
  const what = plate ? 'plate' : arbor?.lying ? 'lying' : 'part';
  return { id, what, at: plate?.z ?? arbor?.lying?.z ?? part?.at ?? Number.NaN };
}

export const canRaise = (design: Design, { id, at }: Raising) =>
  !Number.isNaN(at) && !design.locked.includes(id);

/** The design with something raised by a distance, in steps that are easy to read. */
export function raiseBy(design: Design, raising: Raising, by: number, snap: boolean, follow: boolean) {
  const { id, what, at } = raising;
  const { step: least } = KITS[design.kind];
  const step = snap ? least * 5 : least;
  const z = Number((Math.round((at + by) / step) * step).toFixed(3));
  const to = (): Design => {
    if (Math.abs(by) < step / 2 || z === at) return design;
    if (what === 'plate') return updatePlate(design, id, { z });
    if (what === 'part') return updatePart(design, id, { at: z }, follow);
    const owner = design.parts.find((p) => p.id === id)?.arborId ?? id;
    const lying = design.arbors.find((a) => a.id === owner)?.lying;
    return lying ? updateArbor(design, owner, { lying: { ...lying, z } }) : design;
  };
  return to();
}

// ---------------------------------------------------------------- where something is held

/** The thing in a selection that leads a drag: the first one, or the first member of a group. */
export function leadOf(design: Design, selection: string[]): string | undefined {
  const [first] = selection;
  const members = design.groups.find((g) => g.id === first)?.members;
  if (!members) return first;
  return members.find((m) => design.arbors.some((a) => a.id === m)) ?? members[0];
}

/** The point at which something is held in the 3D view: its middle, on the side that is seen. */
export function holdOf(design: Design, staffs: Staff[], id: string, flipped: boolean): Vec3 | null {
  const plate = design.plates.find((p) => p.id === id);
  if (plate) return [plate.x, plate.y, flipped ? plate.z : top(plate)];
  const part: Part | undefined = design.parts.find((p) => p.id === id);
  const arbor = design.arbors.find((a) => a.id === (part?.arborId ?? id));
  if (!arbor) return null;
  if (!arbor.lying) {
    const staff = staffs.find((s) => s.id === arbor.id);
    return [arbor.x, arbor.y, part?.at ?? (flipped ? staff?.from : staff?.to) ?? 0];
  }
  const { from, to } = lyingSpan(design, arbor);
  const run = part?.at ?? (from + to) / 2;
  const turn = (arbor.lying.angle * Math.PI) / 180;
  return [arbor.x + run * Math.cos(turn), arbor.y + run * Math.sin(turn), arbor.lying.z];
}

/** The height of something as its panel says it, and how much it was moved. */
export function sayHeight(design: Design, raising: Raising, say: (mm: number) => string): string {
  const { at } = takeUp(design, raising.id);
  const by = at - raising.at;
  const what = raising.what === 'plate' ? 'Underside' : raising.what === 'lying' ? 'Axis' : 'Middle';
  const way = by > 0 ? 'higher' : 'lower';
  const now = `${what} at a height of ${say(at)}`;
  return Math.abs(by) < 1e-9 ? now : `${now}, ${say(Math.abs(by))} ${way} than before`;
}

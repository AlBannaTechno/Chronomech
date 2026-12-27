import type { Design, Plate } from './design';
import { discsOf, mainPlate, rangeOf, top } from './frame';
import type { Vec2 } from './gear';
import { plateDistance, plateOutline } from './outline';

/** Walls around the main plate, which with a plate of the same size on top make a closed housing. */
export interface Walls {
  plate: Plate;
  /** Edges, counted from the plate's own x and y. */
  outer: Vec2[];
  inner: Vec2[];
  thickness: number;
  low: number;
  high: number;
  /** The plate that lies on them, if there is one. */
  lid?: Plate;
}

const sizeOf = ({ shape }: Plate): [number, number] =>
  shape.type === 'round'
    ? [shape.radius * 2, shape.radius * 2]
    : shape.type === 'rect'
      ? [shape.width, shape.height]
      : [0, 0];

export function wallsOf(design: Design): Walls | null {
  const plate = mainPlate(design);
  // Walls need a floor and a lid without openings.
  if (!plate?.walls || plate.open || plate.shape.type === 'bridge') return null;
  const [w, h] = sizeOf(plate);
  const thickness = Math.min(plate.thickness * 0.8, w * 0.1, h * 0.1);
  const low = top(plate);
  const lid = design.plates
    .filter(
      (p) =>
        p.role === 'plate' && !p.open && p.id !== plate.id && p.z > low && p.shape.type === plate.shape.type,
    )
    .filter((p) => {
      const [pw, ph] = sizeOf(p);
      const off = Math.hypot(p.x - plate.x, p.y - plate.y);
      return Math.abs(pw - w) < w * 0.08 && Math.abs(ph - h) < h * 0.08 && off < w * 0.04;
    })
    .sort((a, b) => a.z - b.z)[0];
  // Without a lid they end above everything that stands inside.
  const tallest = Math.max(low + plate.thickness, ...discsOf(design).map((d) => d.high), low);
  const high = lid?.z ?? Math.min(tallest + plate.thickness * 0.5, rangeOf(design).high + plate.thickness);
  const { shape } = plate;
  const inside: Plate = {
    ...plate,
    shape:
      shape.type === 'round'
        ? { type: 'round', radius: shape.radius - thickness }
        : { type: 'rect', width: shape.width - 2 * thickness, height: shape.height - 2 * thickness },
  };
  return {
    ...{ plate, thickness, low, high, outer: plateOutline(plate), inner: plateOutline(inside) },
    ...(lid ? { lid } : {}),
  };
}

/** Where a section along the train cuts through the walls: at both ends of their plate. */
export function wallCuts(
  design: Design,
  bands: { plate: Plate; from: number; to: number }[],
): { from: number; to: number; low: number; high: number }[] {
  const walls = wallsOf(design);
  const own = bands.filter((b) => b.plate.id === walls?.plate.id);
  if (!walls || own.length === 0) return [];
  const { thickness, low, high } = walls;
  const [from, to] = [Math.min(...own.map((b) => b.from)), Math.max(...own.map((b) => b.to))];
  return [
    { from, to: from + thickness, low, high },
    { from: to - thickness, to, low, high },
  ];
}

/** Parts that stand in the way of the walls. */
export function wallClashes(design: Design): string[] {
  const walls = wallsOf(design);
  if (!walls) return [];
  return discsOf(design)
    .filter((d) => d.high > walls.low && d.low < walls.high)
    .filter((d) => {
      const edge = -plateDistance(walls.plate, d);
      // What stands outside as a whole is not in the way either.
      return edge < d.radius + walls.thickness && edge > -d.radius;
    })
    .map((d) => d.partId);
}

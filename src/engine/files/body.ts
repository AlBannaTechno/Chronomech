import { coneAngle, type GearPart, outerRadius, wormRadius } from '../design';
import { faceOf } from '../face';
import { pitchRadius, rootRadius, type Vec2 } from '../gear';
import { circle } from '../outline';

/** The solid that a gear is turned and cut from, as one piece without inner walls. */
export interface GearBody {
  bore: number;
  teeth: Vec2[];
  /** Heights to each side of the middle: of the rim with the teeth, of the web and of the hub. */
  half: number;
  web: number;
  /** Radii between which the web is thinner. Zero when the gear is a plain disc. */
  rim: number;
  hub: number;
  windows: Vec2[][];
}

export function bodyOf(gear: GearPart, arborRadius: number): GearBody {
  const root = gear.type === 'worm' ? wormRadius(gear) - 1.2 * gear.module : rootRadius(gear);
  const least = gear.type === 'bevel' ? root * coneOf(gear).small : root;
  const bore = gear.type === 'internal' ? 0 : Math.min(arborRadius, least * 0.9);
  const half = gear.width / 2;
  if (gear.type === 'worm') return { ...{ bore, teeth: [], half, web: half, rim: 0, hub: 0, windows: [] } };
  const face = faceOf(gear, bore);
  const plain = { bore, half, web: half, teeth: face.teeth, rim: 0, hub: 0, windows: face.windows };
  if (face.rim === 0 || gear.type === 'bevel') return plain;
  // The windows end a little before the rim, which leaves the corner that a cutter leaves as well.
  const inner = face.hub * 1.25;
  const shrink = 1 - (0.35 * gear.module) / (face.rim - inner);
  const windows = face.windows.map((w) =>
    w.map(([x, y]): Vec2 => {
      const r = Math.hypot(x, y);
      const k = (inner + (r - inner) * shrink) / r;
      return [x * k, y * k];
    }),
  );
  return { ...plain, web: Math.min(half * 0.55, 2.2 * gear.module), rim: face.rim, hub: face.hub, windows };
}

export const areaOf = (loop: Vec2[]) =>
  Math.abs(
    loop.reduce((sum, [x, y], i) => {
      const [nx, ny] = loop[(i + 1) % loop.length] as Vec2;
      return sum + x * ny - nx * y;
    }, 0),
  ) / 2;

/** Sizes of the cone of a bevel gear: how much smaller its small end is, and how far away. */
export function coneOf(gear: GearPart) {
  const cone = coneAngle(gear);
  const long = pitchRadius(gear) / Math.sin(cone);
  const small = Math.max(0.1, 1 - gear.width / long);
  return {
    height: gear.width * Math.cos(cone),
    small,
    back: Math.min(outerRadius(gear) * 0.62, rootRadius(gear) * 0.95),
    deep: gear.width * 0.35,
  };
}

/** Volume of the metal in a gear, mm³. */
export function volumeOf(gear: GearPart, arborRadius: number): number {
  const b = bodyOf(gear, arborRadius);
  if (gear.type === 'worm') return Math.PI * (wormRadius(gear) ** 2 - b.bore ** 2) * gear.width;
  const holes = b.windows.reduce((s, w) => s + areaOf(w), 0);
  const disc = (r: number) => areaOf(circle(r, 128));
  if (gear.type === 'bevel') {
    const { height, small, back, deep } = coneOf(gear);
    const mean = (1 + small + small * small) / 3;
    return areaOf(b.teeth) * mean * height + disc(back) * deep - disc(b.bore) * (height + deep);
  }
  if (b.rim === 0) return (areaOf(b.teeth) - holes - disc(b.bore)) * gear.width;
  const [rim, hub] = [disc(b.rim), disc(b.hub)];
  return (
    (areaOf(b.teeth) - rim) * 2 * b.half + (rim - hub - holes) * 2 * b.web + (hub - disc(b.bore)) * 2 * b.half
  );
}

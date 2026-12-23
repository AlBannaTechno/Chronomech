import type { Design, GearPart } from './design';
import { gearOutline, ringOutline, rootRadius, type Vec2 } from './gear';
import { circle, spokeWindows } from './outline';

/** A gear as seen along its arbor. The drawings and the 3D view are both made from this. */
export interface Face {
  teeth: Vec2[];
  /** Inner edge of the toothed rim. Zero when the gear has no web. */
  rim: number;
  hub: number;
  windows: Vec2[][];
}

const faces = new Map<string, Face>();

export function faceOf(gear: GearPart, bore: number): Face {
  const key = [
    ...[gear.type, gear.profile, gear.teeth, gear.module, gear.spokes, gear.worm, bore.toFixed(4)],
  ].join(' ');
  const known = faces.get(key);
  if (known) return known;
  const made = shape(gear, bore);
  faces.set(key, made);
  return made;
}

function shape(gear: GearPart, bore: number): Face {
  const m = gear.module;
  if (gear.type === 'internal') {
    const outer = (m * gear.teeth) / 2 + 3.4 * m;
    return { teeth: circle(outer, 180), rim: 0, hub: 0, windows: [ringOutline(gear, 0.04 * m)] };
  }
  // A whisper of backlash, as any real pair needs, so flanks never run through each other.
  const teeth = gearOutline(gear, 0.04 * m, gear.teeth > 100 ? 4 : 6);
  const root = rootRadius(gear);
  const rim = root - Math.max(1.4 * m, root * 0.07);
  const hub = Math.max(bore * 2, bore + 1.2 * m, root * 0.13);
  const open = gear.spokes > 1 && rim - hub > 3 * m;
  if (!open) return { teeth, rim: 0, hub: 0, windows: [] };
  const spoke = Math.max(1.6 * m, root * 0.075);
  return { teeth, rim, hub, windows: spokeWindows(hub * 1.25, rim, gear.spokes, spoke, 0) };
}

/** Radius of the hole in a part. */
export function boreOf(design: Design, arborId: string): number {
  const arbor = design.arbors.find((a) => a.id === arborId);
  return (arbor?.diameter ?? 1) / 2;
}

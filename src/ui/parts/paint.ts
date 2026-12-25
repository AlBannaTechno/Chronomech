import type { GearPart, MaterialId } from '../../engine/design';
import { faceOf } from '../../engine/face';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';

/** How things look on the drawings, as seen from above. Everything is in millimetres. */
export const FILL: Record<MaterialId, string> = {
  brass: '#e9d3a9',
  steel: '#d5d2cc',
  bronze: '#d8bd9c',
  nickel: '#dedacf',
  titanium: '#cbc8c3',
  polymer: '#e6e1da',
  iron: '#c4c0ba',
  oak: '#dcc3a0',
  carbon: '#cfcbc4',
  alloy: '#d1cec7',
  case: '#d8d5cf',
  stainless: '#dcdad5',
};
/** Cast iron, the lining of a clutch, and blued steel. */
export const CAST = '#c9c0b5';
export const LINING = '#cfa39b';
export const BLUED = '#5b7285';

export const path = (...loops: Vec2[][]) =>
  loops.map((points) => `M${points.map(([x, y]) => `${x.toFixed(4)} ${y.toFixed(4)}`).join('L')}Z`).join('');

const paths = new Map<string, string>();
const keep = (key: string, make: () => string) => {
  const known = paths.get(key);
  if (known) return known;
  const made = make();
  paths.set(key, made);
  return made;
};

/** Outline of a gear with its spokes, for a gear in the plane of the drawing. */
export const facePath = (g: GearPart, bore: number) =>
  keep([g.type, g.profile, g.teeth, g.module, g.spokes, bore].join(' '), () => {
    const face = faceOf(g, bore);
    const hole = g.type === 'internal' ? [] : [circle(bore, 40)];
    return path(face.teeth, ...face.windows, ...hole);
  });

/**
 * Turns with several bodies at once: its angle is `start` plus the angle of each body, times its number.
 * Goes into `data-geared`.
 */
export const geared = (start: number, ...bodies: [id: string, times: number][]) =>
  [start, ...bodies.flat()].join(' ');

/** The spring of a balance, whose inner end turns with it while the outer one is held. */
export const hairspring = (radius: number, turned: number): string => {
  const breathe = 1 - 0.05 * Math.sin(turned);
  return Array.from({ length: 220 }, (_, i) => {
    const t = i / 219;
    const r = radius * (0.14 + 0.86 * t * (1 - (1 - breathe) * 4 * (1 - t)));
    const a = turned * (1 - t) + t * 7 * 2 * Math.PI;
    return `${i === 0 ? 'M' : 'L'}${(r * Math.cos(a)).toFixed(3)} ${(r * Math.sin(a)).toFixed(3)}`;
  }).join('');
};

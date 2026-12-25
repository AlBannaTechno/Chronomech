import type { Arbor, Design, Part, Point } from '../design';
import { faceOf } from '../face';
import type { Disc } from '../frame';
import type { Vec2 } from '../gear';
import { circle } from '../outline';
import { placed } from './bodies';
import { innerWheel } from './calendar';
import type { Body } from './types';

export type Tone = 'steel' | 'brass' | 'blued' | 'gold' | 'cast' | 'bell' | 'enamel' | 'red' | 'jewel';

/** What is printed on a piece: marks around its middle, and words. Lengths in mm. */
export interface Print {
  ticks?: { count: number; from: number; to: number; wide?: boolean }[];
  words?: { text: string; x: number; y: number; size: number; turn?: number }[];
}

/**
 * One flat piece of a mechanism that is made of many. The plan, the section, the 3D model, the clashes and
 * the files are all made from the same list, so they agree. Places count from the arbor of the part as it is
 * read, with x to the right, and angles anticlockwise in rad.
 */
export interface Flat {
  /** Middle of its thickness, from the middle of the part towards the reader. */
  up: number;
  thick: number;
  /** Its edge, and then its holes. Worked out only when it is drawn. */
  loops: () => Vec2[][];
  tone: Tone;
  x?: number;
  y?: number;
  turn?: number;
  /** Name of the motion that turns it around its own place, or moves it by `slide` for each 1. */
  motion?: string;
  slide?: Vec2;
  /** A lever that carries it along, with its pivot. */
  on?: { x: number; y: number; motion: string };
  /** Circles that together fill it, as x, y and radius, to find clashes. Left out, it is in nobody's way. */
  fills?: [x: number, y: number, r: number][];
  /** In front of the dial, where it is read. */
  front?: boolean;
  /** Not flat after all: a bell open to the back, or a hand with a ridge along its middle. */
  form?: 'bell' | 'needle';
  print?: Print;
}

const TAU = Math.PI * 2;

/** A wheel with teeth. */
export const cogwheel = (teeth: number, module: number, bore: number, spokes = 0) => ({
  loops: () => {
    const face = faceOf(innerWheel(teeth, module, 1, spokes), bore);
    return [face.teeth, ...face.windows, circle(bore, 32)];
  },
  fills: [[0, 0, module * (teeth / 2 + 1)]] as Flat['fills'],
});

export const round = (radius: number, bore = 0, x = 0, y = 0) => ({
  loops: () => [
    circle(radius, 72).map(([u, v]): Vec2 => [u + x, v + y]),
    ...(bore > 0 ? [circle(bore, 40).map(([u, v]): Vec2 => [u + x, v + y])] : []),
  ],
  fills: [[x, y, radius]] as Flat['fills'],
});

/** A wheel with pointed teeth. They lean when `lean` is not half. */
export const star = (count: number, radius: number, inner: number, bore: number, lean = 0.5) => ({
  loops: () => [
    Array.from({ length: count * 2 }, (_, i): Vec2 => {
      const a = ((Math.floor(i / 2) + (i % 2 === 0 ? 0 : lean)) / count) * TAU;
      const r = i % 2 === 0 ? radius : inner;
      return [r * Math.cos(a), r * Math.sin(a)];
    }),
    circle(bore, 24),
  ],
  fills: [[0, 0, radius]] as Flat['fills'],
});

/** A lever: a strip along some points with round ends, as wide on each side as is said at each point. */
export function lever(points: Vec2[], half: number | number[]) {
  const wide = (i: number) => (typeof half === 'number' ? half : (half[i] ?? half.at(-1) ?? 0));
  const loops = () => {
    const last = points.length - 1;
    const way = (i: number, j: number) => {
      const [a, b] = [points[i] as Vec2, points[j] as Vec2];
      return Math.atan2(b[1] - a[1], b[0] - a[0]);
    };
    const side = (i: number, sign: 1 | -1): Vec2 => {
      const [x, y] = points[i] as Vec2;
      const [before, after] = [
        way(Math.max(0, i - 1), Math.max(1, i)),
        way(Math.min(i, last - 1), Math.min(i + 1, last)),
      ];
      const bend = Math.atan2(Math.sin(after - before), Math.cos(after - before)) / 2;
      const a = before + bend + (sign * Math.PI) / 2;
      const r = wide(i) / Math.max(0.5, Math.cos(bend));
      return [x + r * Math.cos(a), y + r * Math.sin(a)];
    };
    const cap = (i: number, from: number): Vec2[] => {
      const [x, y] = points[i] as Vec2;
      return Array.from({ length: 11 }, (_, n) => {
        const a = from + ((n + 1) / 12) * Math.PI;
        return [x + wide(i) * Math.cos(a), y + wide(i) * Math.sin(a)];
      });
    };
    const inner = points.map((_, i) => i);
    return [
      [
        ...inner.map((i) => side(i, -1)),
        ...cap(last, way(last - 1, last) - Math.PI / 2),
        ...inner.reverse().map((i) => side(i, 1)),
        ...cap(0, way(0, 1) + Math.PI / 2),
      ],
    ];
  };
  const fills = points.slice(1).flatMap(([x, y], i): [number, number, number][] => {
    const [u, v] = points[i] as Vec2;
    const [a, b] = [wide(i), wide(i + 1)];
    const steps = Math.max(1, Math.ceil(Math.hypot(x - u, y - v) / Math.max(a + b, 1e-6)));
    return Array.from({ length: steps + 1 }, (_, n) => {
      const t = n / steps;
      return [u + (x - u) * t, v + (y - v) * t, a + (b - a) * t];
    });
  });
  return { loops, fills };
}

/** Part of a ring between two angles, rad. */
export const arc = (inner: number, outer: number, from: number, to: number, steps = 48): Vec2[] => {
  const run = (r: number, a: number, b: number) =>
    Array.from({ length: steps + 1 }, (_, i): Vec2 => {
      const t = a + ((b - a) * i) / steps;
      return [r * Math.cos(t), r * Math.sin(t)];
    });
  return [...run(outer, from, to), ...run(inner, to, from)];
};

/** The heart of a stopwatch: wherever it is pressed from below, it turns until its notch points down. */
export const heart = (least: number, most: number, bore: number) => ({
  loops: () => [
    Array.from({ length: 96 }, (_, i): Vec2 => {
      const a = (i / 96) * TAU;
      const r = least + (most - least) * (1 - Math.abs(a / Math.PI - 1));
      return [r * Math.sin(a), -r * Math.cos(a)];
    }),
    circle(bore, 32),
  ],
  fills: [[0, 0, most]] as Flat['fills'],
});

/** Every piece with a motion turns the way its part says, and the others stand still. */
const facing = (part: Part) => ('faces' in part && part.faces === 'down' ? -1 : 1);

/** Shapes at rest for paper, DXF and STL, as drawn. */
export const bodiesFrom = (part: Part, flats: Flat[]): Body[] =>
  flats.map((f) => {
    const side = facing(part);
    const own = (loop: Vec2[]) =>
      placed(loop, f.x ?? 0, f.y ?? 0, f.turn ?? 0).map(([x, y]): Vec2 => [side * x, y]);
    const [outline = [], ...holes] = f.loops().map(own);
    const at = part.at + side * f.up;
    return { outline, holes, low: at - f.thick / 2, high: at + f.thick / 2 };
  });

/** Room that the pieces take, one disc for each circle that fills them. */
export function discsFrom(part: Part, home: Point, flats: Flat[]): Disc[] {
  const side = facing(part);
  return flats.flatMap((f, n) => {
    const [c, s] = [Math.cos(f.turn ?? 0), Math.sin(f.turn ?? 0)];
    const at = part.at + side * f.up;
    // What goes round with the arbor may pass through its axis, with a hole for whatever is inside.
    const own = Math.hypot(f.x ?? 0, f.y ?? 0) < 1e-6;
    const hub = 2 * (f.fills?.[0]?.[2] ?? 0);
    return (f.fills ?? []).map(([x, y, r], i): Disc => {
      const inward = own && Math.hypot(x, y) - r < hub;
      const radius = inward ? r + Math.hypot(x, y) : r;
      const [px, py] = inward ? [0, 0] : [(f.x ?? 0) + x * c - y * s, (f.y ?? 0) + x * s + y * c];
      return {
        ...{ partId: part.id, staffId: inward ? part.arborId : `${part.id}/${n}.${i}`, gear: false, radius },
        ...{ x: home.x + side * px, y: home.y + py, low: at - f.thick / 2, high: at + f.thick / 2 },
      };
    });
  });
}

/** Another arbor as it is read from the arbor of a part. */
export const readFrom = (home: Point, to: Point, faces: 'up' | 'down'): Point => ({
  x: (faces === 'down' ? -1 : 1) * (to.x - home.x),
  y: to.y - home.y,
});

/** Turns the places of pieces around the arbor, for a mechanism that can stand any way round. */
export const swung = (flats: Flat[], by: number): Flat[] => {
  const [c, s] = [Math.cos(by), Math.sin(by)];
  const go = (x: number, y: number) => ({ x: x * c - y * s, y: x * s + y * c });
  return flats.map((f) => ({
    ...f,
    ...go(f.x ?? 0, f.y ?? 0),
    turn: (f.turn ?? 0) + by,
    ...(f.slide ? { slide: Object.values(go(...f.slide)) as Vec2 } : {}),
    ...(f.on ? { on: { ...f.on, ...go(f.on.x, f.on.y) } } : {}),
  }));
};

/** The dial, and the height of its face, where it is read. Without a dial, that of the main plate. */
export function faceOfDial(design: Design, faces: 'up' | 'down') {
  const dial = design.plates.find((p) => p.role === 'dial');
  const plate = dial ?? design.plates.filter((p) => p.role === 'plate').sort((a, b) => a.z - b.z)[0];
  return { dial, plate, z: plate ? (faces === 'down' ? plate.z : plate.z + plate.thickness) : 0 };
}

/** Posts end right above what they carry, so that something can move over them. */
export const trimPosts = (design: Design, low: number, high: number): Design => ({
  ...design,
  arbors: design.arbors.map((a): Arbor => {
    if (a.hold !== 'post' || a.lying || a.to !== undefined || a.from !== undefined) return a;
    const own = design.parts.filter((p) => p.arborId === a.id && p.kind === 'gear');
    if (own.length === 0) return a;
    const ends = own.map((p) => ('width' in p ? [p.at - p.width / 2, p.at + p.width / 2] : [p.at, p.at]));
    const [least, most] = [
      Math.min(...ends.map((e) => e[0] as number)),
      Math.max(...ends.map((e) => e[1] as number)),
    ];
    if (low >= most - 1e-6) return { ...a, to: Number(most.toFixed(4)) };
    return high <= least + 1e-6 ? { ...a, from: Number(least.toFixed(4)) } : a;
  }),
});

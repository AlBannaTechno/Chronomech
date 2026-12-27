import { addPart, settleOutside } from '../compose';
import { arborOf, type Design, type Plate } from '../design';
import { mainPlate } from '../frame';
import type { Vec2 } from '../gear';
import type { Solid } from '../solids';
import type { Vec3 } from '../space';
import { box, placed, slab } from './bodies';
import { faceOf, midOf, railsOf } from './rails';
import { fine, plain, sizeOf, tidy } from './size';
import { type Body, MACHINES, type OnArbor, type SpecOf } from './types';
import { beamBodies } from './wagons';

/** What makes the steam: a long drum on the frame, with a chimney at one end and a cab at the other. */
export interface BoilerPart extends OnArbor {
  kind: 'boiler';
  /** Of the drum, from the front of the chimney end to the cab. */
  length: number;
  radius: number;
  /** Middle of the drum, counted from its arbor. */
  x: number;
  y: number;
  /** The end that the chimney is at. */
  front: 'left' | 'right';
  cab: boolean;
}

/** Everything about it that follows from the sizes of its drum, counted from its arbor, mm. */
export function boilerSizes(p: BoilerPart) {
  const way = p.front === 'left' ? -1 : 1;
  const r = p.radius;
  const [ahead, behind] = [p.x + (way * p.length) / 2, p.x - (way * p.length) / 2];
  const cab = { long: r * 2.1, half: r * 1.32, low: p.y - r * 0.62, high: p.y + r * 1.75 };
  return {
    ...{ way, ahead, behind, cab },
    smoke: r * 1.35,
    chimney: { x: ahead - way * r * 0.68, top: p.y + r * 2.15, r: r * 0.3 },
    dome: { x: p.x - way * p.length * 0.04, top: p.y + r * 1.55, r: r * 0.42 },
    /** Where it stands on the frame. */
    saddles: [ahead - way * r * 0.68, behind + way * r * 0.5],
  };
}

const edge = (plate: Plate | undefined, x: number): number | null => {
  if (!plate || plate.shape.type === 'bridge') return null;
  const { shape } = plate;
  const dx = Math.abs(x - plate.x);
  if (shape.type === 'rect') return dx > shape.width / 2 ? null : plate.y + shape.height / 2;
  return dx > shape.radius ? null : plate.y + Math.sqrt(shape.radius ** 2 - dx ** 2);
};
/** The upper edge of the frame below a place, in a design that stands. Null beside it. */
export const frameTop = (design: Design, x: number) => edge(mainPlate(design), x);

export const boiler: SpecOf<'boiler'> = {
  label: 'Boiler',
  tool: {
    label: 'Boiler and cab',
    shelf: 'On rails',
    kinds: MACHINES,
    text: 'The drum that makes the steam, with its chimney and the cab. It stands on the frame',
    words: 'locomotive chimney funnel smoke firebox kettle cab driver body steam dome train',
  },
  add: (all, arborId) => {
    const design = { ...all, parts: all.parts.filter((p) => p.kind !== 'boiler') };
    const arbor = arborOf(design, arborId);
    const plate = mainPlate(design);
    const u = sizeOf(design);
    const wide = plate?.shape.type === 'rect' ? plate.shape.width : 400 * u;
    const room = faceOf(design, 'front') - faceOf(design, 'back');
    const radius = tidy(Math.max(15 * u, Math.min(room * 0.45, wide * 0.1)));
    const steam = design.parts.find((p) => p.kind === 'steam' && p.side);
    const front = steam?.kind === 'steam' && Math.cos((steam.direction * Math.PI) / 180) > 0.5 ? 1 : -1;
    // The cab takes the other end of the frame.
    const cab = radius * 2.1;
    const long = tidy(Math.max(radius * 3, wide * 0.96 - cab));
    const top = plate ? (frameTop(design, plate.x) ?? 0) : arbor.y;
    const rails = railsOf(design);
    // Low enough to stand between the wheels, and high enough for the cab to clear them.
    const clear = rails ? rails.level + rails.size * 2.08 + radius * 0.62 : top + radius * 1.1;
    const made = addPart(design, 'Boiler', arborId, {
      ...{ kind: 'boiler', at: midOf(design), length: long, radius, cab: true },
      x: tidy((plate?.x ?? arbor.x) - arbor.x + (front * cab) / 2),
      y: tidy(Math.max(top + radius * 1.1, clear) - arbor.y),
      front: front > 0 ? 'right' : 'left',
    });
    return { ...made, design: settleOutside(made.design) };
  },
  numbers: { length: [1e-3, 1e5], radius: [1e-3, 1e5], x: [-1e6, 1e6], y: [-1e6, 1e6] },
  choices: () => ({ front: ['left', 'right'] }),
  size: (p) => `Ø ${plain(p.radius * 2)} × ${plain(p.length)}`,
  outside: true,
  follows: () => true,
  hangs: () => true,
  settle: (p, design) => {
    const at = midOf(design);
    return at === p.at ? p : { ...p, at };
  },
  halfHeight: () => 0,
  reach: (p) => p.radius,
  discs: () => [],
  // Round things that lie or stand along the frame are cut in slices, as thick boards would make them.
  bodies: (p, design) => {
    const { ahead, behind, way, cab, chimney, dome } = boilerSizes(p);
    const [left, right] = [Math.min(ahead, behind), Math.max(ahead, behind)];
    const slices = (r: number, shape: (half: number) => Vec2[], n = 25): Body[] =>
      Array.from({ length: n }, (_, i) => {
        const z = r * (-1 + (2 * i + 1) / n);
        return { ...slab(shape(Math.sqrt(r * r - z * z)), [], p.at + z, (2 * r) / n), slice: true };
      });
    const post = (x: number, r: number, top: number) =>
      slices(r, (h) => placed(box(x - h, x + h, (top - p.y) / 2), 0, (top + p.y) / 2), 15);
    const block = (x0: number, x1: number, low: number, high: number) =>
      placed(box(Math.min(x0, x1), Math.max(x0, x1), (high - low) / 2), 0, (high + low) / 2);
    const end = behind - way * cab.long;
    const inside = Math.max(p.radius * 0.4, (faceOf(design, 'front') - faceOf(design, 'back')) * 0.46);
    const arbor = arborOf(design, p.arborId);
    const foot = (x: number) => {
      const floor = frameTop(design, arbor.x + x);
      const low = floor === null ? p.y - p.radius * 1.2 : floor - arbor.y - p.radius * 0.2;
      return slab(
        block(x - p.radius * 0.5, x + p.radius * 0.5, Math.min(low, p.y - p.radius), p.y - p.radius * 0.5),
        [],
        p.at,
        2 * Math.min(inside, p.radius * 0.8),
      );
    };
    const wall = p.radius * 0.06;
    return [
      ...slices(p.radius, (h) => placed(box(left, right, h), 0, p.y)),
      ...post(chimney.x, chimney.r, chimney.top),
      ...post(dome.x, dome.r, dome.top),
      ...boilerSizes(p).saddles.map(foot),
      ...(p.cab
        ? [
            ...[-1, 1].map((s) =>
              slab(block(behind, end, cab.low, cab.high - wall), [], p.at + s * (cab.half - wall / 2), wall),
            ),
            slab(
              block(behind, behind - way * wall, cab.low, cab.high - wall),
              [],
              p.at,
              2 * (cab.half - wall),
            ),
            slab(
              block(behind + way * wall, end - way * wall, cab.high - wall, cab.high),
              [],
              p.at,
              cab.half * 2.1,
            ),
          ]
        : []),
      ...beamBodies(design, { ...p, end: p.front }),
    ];
  },
  still: (p, arbor): Solid[] => {
    const { ahead, behind, way, cab, chimney } = boilerSizes(p);
    const bar = (what: string, o: Vec3, d: Vec3, high: number, r: number): Solid => ({
      ...{ id: p.id, arborId: `${p.id}/${what}`, shaft: false, lying: true, low: 0, high, wide: [r, r] },
      axis: { o: [arbor.x + o[0], arbor.y + o[1], p.at], u: [0, 0, 1], v: [d[1], d[0], 0], d },
    });
    return [
      bar('drum', [Math.min(ahead, behind), p.y, 0], [1, 0, 0], p.length, p.radius),
      bar('chimney', [chimney.x, p.y, 0], [0, 1, 0], chimney.top - p.y, chimney.r),
      ...(p.cab
        ? [
            bar(
              'cab',
              [behind - (way * cab.long) / 2, cab.low, 0],
              [0, 1, 0],
              cab.high - cab.low,
              cab.long / 2,
            ),
          ]
        : []),
    ];
  },
  review: (p, { design, say }) => {
    const arbor = arborOf(design, p.arborId);
    if (arbor.lying || design.pose !== 'upright') {
      say('warning', `${p.name} stands on a frame that stands up. Stand the design up.`, p.id);
      return;
    }
    const seats = boilerSizes(p).saddles.map((x) => frameTop(design, arbor.x + x));
    if (seats.some((y) => y === null))
      say('warning', `${p.name} reaches past the frame. Make the frame longer, or the boiler shorter.`, p.id);
    else if (seats.some((y) => arbor.y + p.y - p.radius * 0.8 < (y as number)))
      say('warning', `${p.name} is in the frame. Lift it higher.`, p.id);
  },
  fields: (p, design) => {
    const mm = { ...fine(design), step: fine(design).step * 2 };
    const far = { min: -20000, max: 20000 };
    return [
      { type: 'number', ...mm, label: 'Length', value: p.length, to: (length) => ({ length }) },
      {
        type: 'number',
        ...{ ...mm, label: 'Diameter', value: tidy(p.radius * 2) },
        to: (d) => ({ radius: tidy(d / 2) }),
      },
      { type: 'number', ...mm, ...far, label: 'Height above its axle', value: p.y, to: (y) => ({ y }) },
      { type: 'check', label: 'With a cab', value: p.cab, to: (cab) => ({ cab }) },
      {
        type: 'number',
        ...{ ...mm, ...far, label: 'Middle beside its axle', value: p.x, deep: true },
        to: (x) => ({ x }),
      },
      {
        type: 'choice',
        ...{ label: 'Chimney at', value: p.front, deep: true },
        options: [
          { value: 'left', label: 'The left end' },
          { value: 'right', label: 'The right end' },
        ],
        to: (front) => ({ front: front as BoilerPart['front'] }),
      },
    ];
  },
};

import { arborOf, type Design, KITS, type Part, type Point } from '../design';
import { mainPlate, top } from '../frame';
import { innerOf } from '../inner';
import { plateDistance } from '../outline';
import { storeTurns } from '../regulator';
import { type Cog, cogRadius, crossings, type InnerTrain, inWords, type Room, type Round } from './inner';
import { type ReservePart, SWEEP } from './reserve';

type StorePart = Extract<Part, { kind: 'spring' | 'weight' }>;
const isStore = (p: Part): p is StorePart => p.kind === 'spring' || p.kind === 'weight';
/** The mainspring or weight that a power reserve looks at, in the same order as the simulation. */
export const watched = (design: Design, p: Pick<ReservePart, 'arborId'>): StorePart | undefined =>
  design.parts.filter(isStore).find((q) => q.arborId === p.arborId) ??
  design.parts.find((q): q is StorePart => q.kind === 'spring') ??
  design.parts.find(isStore);

interface Teeth {
  /** From the cage of the differential to the wheel in between, and from its pinion to the hand. */
  first: [number, number];
  second: [number, number];
}
const found = new Map<number, Teeth>();

/**
 * Teeth that let the hand swing over its scale while the barrel makes all its turns. The differential halves
 * them: one side of it follows the barrel, the other one the winding, and its cage the mean of both.
 */
export function gaugeTeeth(turns: number): Teeth {
  const known = found.get(turns);
  if (known) return known;
  const want = turns / 2 / ((2 * SWEEP) / 360);
  let best = { score: Number.POSITIVE_INFINITY, first: [16, 40], second: [10, 30] } as Teeth & {
    score: number;
  };
  for (const a of [16, 18, 20, 24, 28, 36])
    for (const c of [10, 12, 14, 18, 24, 36])
      for (let b = 16; b <= 80; b++) {
        const d = Math.min(90, Math.max(16, Math.round((want * a * c) / b)));
        const off = Math.abs((b * d) / (a * c) / want - 1);
        // A tenth of a percent is worth ten teeth. Two wheels of like size take the least room.
        const score = off * 1e4 + a + b + c + d + Math.abs(b - d);
        if (score < best.score) best = { score, first: [a, b], second: [c, d] };
      }
  found.set(turns, best);
  return best;
}

/** Size of the wheels and how far the levels are apart, mm. */
const sizes = (design: Design) => ({
  width: design.kind === 'watch' ? 0.2 : 2,
  least: design.kind === 'watch' ? 0.07 : 0.4,
  pin: KITS[design.kind].arbor * 0.33,
});

/** Heights between the plate and the dial, or the hand where there is no dial. */
function between(design: Design, p: ReservePart): { from: number; to: number; out: 1 | -1 } | null {
  const plate = mainPlate(design);
  const home = arborOf(design, p.arborId);
  const out = p.faces === 'down' ? -1 : 1;
  const dial = design.plates.find((q) => q.role === 'dial' && plateDistance(q, home) < 0);
  const to = dial ? (out < 0 ? top(dial) : dial.z) : p.at;
  if (out < 0) return plate && plate.z > to ? { from: plate.z, to, out } : null;
  const fronts = design.plates.filter((q) => q.role !== 'dial' && top(q) <= to + 1e-6).map(top);
  return { from: Math.max(plate ? top(plate) : 0, ...fronts), to, out };
}

export function gaugeTrain(p: ReservePart, design: Design, room: Room): InnerTrain | null {
  const store = watched(design, p);
  const space = between(design, p);
  if (!store || !space) return null;
  const [home, barrel] = [arborOf(design, p.arborId), arborOf(design, store.arborId)];
  if (home.lying || barrel.lying) return null;
  const [hand, start] = [home, barrel].map(({ x, y }) => ({ x, y })) as [Point, Point];
  const far = Math.hypot(hand.x - start.x, hand.y - start.y);
  const { width, least, pin } = sizes(design);
  const { first, second } = gaugeTeeth(storeTurns(store));
  const [near, late] = [(first[0] + first[1]) / 2, (second[0] + second[1]) / 2];
  const { from, to, out } = space;
  const step = width + room.air;
  const depth = Math.abs(to - from);
  const shaft = (barrel.diameter / 2) * 0.7;
  const disc = (q: Point, teeth: number, module: number, at: number): Round => ({
    ...{ ...q, radius: cogRadius({ teeth, module }), low: at - width / 2, high: at + width / 2 },
  });

  const tried = new Set<number>();
  // The nearer the wheels stand to the straight line, the smaller they are.
  for (const bend of [1.02, 1.08, 1.18, 1.32, 1.5, 1.75, 2.1]) {
    const module = Math.max(least, (far * bend) / (near + late));
    if (tried.has(module)) continue;
    tried.add(module);
    const side = sidesOf(first[0], module);
    if (cogRadius({ teeth: first[0], module: side.module }) < shaft) continue;
    for (const middle of crossings(start, near * module, hand, late * module)) {
      if (!room.inside(middle, (Math.max(first[1], second[0]) * module) / 2)) continue;
      for (let deep = room.air * 2 + width; deep + step + width / 2 + room.air <= depth; deep += step / 3)
        for (const [one, two] of [
          [from + out * deep, from + out * (deep + step)],
          [from + out * (deep + step), from + out * deep],
        ] as const) {
          const all = [
            disc(start, first[0], module, one),
            disc(middle, first[1], module, one),
            disc(middle, second[0], module, two),
            disc(hand, second[1], module, two),
          ];
          // The two sides of the differential lie above and below its cage.
          const stack = {
            ...{ ...start, radius: cogRadius({ teeth: side.teeth, module: side.module }) },
            ...{ low: one - width * 1.2, high: one + width * 1.2 },
          };
          if (all.every((r) => room.free(r)) && room.free(stack)) return build(module, middle, one, two);
        }
    }
  }
  return null;

  function build(module: number, middle: Point, one: number, two: number): InnerTrain {
    const side = sidesOf(first[0], module);
    const thin = { width: width * 0.6, bore: shaft, teeth: side.teeth, module: side.module };
    const [towards, off] = [-out, width * 0.85];
    const cogs: Cog[] = [
      {
        ...{ name: 'cage', label: 'Cage of the differential', ...start, at: one, width, bore: shaft },
        ...{ teeth: first[0], module, after: { name: 'middle', how: 'meshes' } },
      },
      {
        ...{ name: 'barrel side', label: 'Differential, side of the barrel', ...start, ...thin },
        ...{ at: one + towards * off, material: 'steel' },
      },
      {
        ...{ name: 'winding side', label: 'Differential, side of the winding', ...start, ...thin },
        ...{ at: one - towards * off, material: 'steel' },
      },
      {
        ...{ name: 'middle', label: 'Reserve wheel', ...middle, at: one, width, bore: pin },
        ...{ teeth: first[1], module, spokes: 4, after: { name: 'pinion', how: 'with' } },
      },
      {
        ...{ name: 'pinion', label: 'Reserve pinion', ...middle, at: two, width, bore: pin },
        ...{ teeth: second[0], module, material: 'steel', after: { name: 'hand', how: 'meshes' } },
      },
      {
        ...{ name: 'hand', label: 'Wheel of the reserve hand', ...hand, at: two, width },
        ...{ bore: home.diameter / 2, teeth: second[1], module, spokes: 4 },
      },
    ];
    const outer = cogs[2] as Cog;
    const ends = [outer.at - towards * width * 0.3, from + towards * room.air * 0.5];
    const r = side.radius * 0.3;
    return {
      cogs,
      pins: [
        {
          // From the barrel through the plate.
          ...{ name: 'cage', label: 'Differential', ...start, radius: shaft },
          ...reaching(Math.min(...ends), Math.max(...ends)),
        },
        room.pin(cogs.slice(3, 5), pin),
      ],
      rollers: [0, Math.PI].map((angle) => ({
        ...{ on: 'cage', from: (shaft + side.radius) / 2 + r * 0.2, angle, radius: Math.min(r, width * 0.8) },
        half: (side.radius - shaft) * 0.32,
      })),
      lead: ({ left, wound }) => {
        const swing = ((SWEEP - 2 * SWEEP * left) * Math.PI) / 180;
        const hand = p.faces === 'down' ? -swing : swing;
        const cage = (hand * second[1] * first[1]) / (second[0] * first[0]);
        // Winding lifts the hand and running lets it down, so the two sides go opposite ways.
        const winding = Math.abs(wound) * (p.faces === 'down' ? 1 : -1);
        return { hand, 'winding side': winding, 'barrel side': 2 * cage - winding };
      },
    };
  }

  /** From the wheels to the arbor of the barrel, wherever that ends. */
  function reaching(low: number, high: number) {
    const plate = mainPlate(design);
    if (!plate) return { low, high };
    return out < 0
      ? { low, high: Math.max(high, plate.z + plate.thickness * 0.5) }
      : { low: Math.min(low, from), high };
  }
}

/** The two sun wheels of the differential: as large as the solid part of its cage. */
function sidesOf(cage: number, module: number) {
  const teeth = 16;
  const radius = (cage / 2 - 2.6) * module;
  return { teeth, radius, module: radius / (teeth / 2 + 1.3) };
}

/** The train in words, or why there is none. */
export function gaugeWords(design: Design, p: ReservePart): { text: string; bad: boolean } {
  const store = watched(design, p);
  if (!store) return { text: 'There is nothing to look at yet', bad: false };
  const { first, second } = gaugeTeeth(storeTurns(store));
  const slows = (2 * first[1] * second[1]) / (first[0] * second[0]);
  const text = `A differential, then ${inWords([first, second])}. ${Number(slows.toPrecision(3))} to 1`;
  return innerOf(design, p.id)
    ? { text, bad: false }
    : { text: `${text}. There is no room for them`, bad: true };
}

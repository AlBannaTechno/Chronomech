import { addArbor, defaultMaterial, defaultWidth, freeHeight, placeGear, rename, shapeGear } from './compose';
import { arborOf, type Design, KITS, type Point } from './design';
import type { Pair } from './finder';
import {
  boundsOf,
  cover,
  type Disc,
  discsOf,
  floorOf,
  mainPlate,
  overlap,
  solidPlates,
  staffsOf,
  top,
} from './frame';
import { pitchRadius, rootRadius, tipRadius } from './gear';
import { plateDistance, plateReach } from './outline';

export interface Laying {
  pairs: Pair[];
  /** Tooth size of each pair, mm. The last one counts for all that follow. */
  modules: number[];
  /** An arbor to continue from. */
  from?: string;
  /** The last arbor stands in line with the first. */
  inLine?: boolean;
  /** Which arbor of the train is put down first, in the middle of the plate. */
  start?: number;
  /** Names of the arbors. */
  names?: string[];
}

const DEG = Math.PI / 180;
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
type Shape = ReturnType<typeof shapeGear>;

/**
 * Puts a whole train on a drawing: each pair of gears in mesh, on arbors of their own, turned to where there
 * is room. Returns the new design and its arbors, in the order of the train.
 */
export function layTrain(design: Design, plan: Laying): { design: Design; arbors: string[] } {
  const kit = KITS[design.kind];
  const { pairs, start = 0 } = plan;
  let next = design;

  const moduleOf = (i: number) => plan.modules[Math.min(i, plan.modules.length - 1)] ?? kit.module;
  const shape = (teeth: number, i: number): Shape => {
    const module = moduleOf(i);
    // Larger teeth carry more, so the gear is made wider with them.
    const width = defaultWidth(next, 'spur', teeth, module) * Math.max(0.5, module / kit.module);
    const small = design.kind === 'watch' || design.kind === 'clock';
    return shapeGear(next, {
      ...{ type: 'spur', teeth, module, match: false },
      width: small ? defaultWidth(next, 'spur', teeth, module) : Number(width.toFixed(1)),
      material: design.kind === 'large' ? 'iron' : defaultMaterial(next, 'spur', teeth),
    });
  };
  /** An arbor that fits through every gear it is going to carry. */
  const stand = (at: Point, i: number): string => {
    const gears = [pairs[i - 1] && shape(pairs[i - 1]?.driven ?? 0, i - 1)];
    gears.push(pairs[i] && shape(pairs[i]?.driver ?? 0, i));
    const roots = gears.filter((g): g is Shape => g !== undefined).map((g) => rootRadius(g));
    const diameter = Number(Math.min(kit.arbor, ...roots.map((r) => r * 1.4)).toFixed(2));
    const made = addArbor(next, at, { diameter });
    const name = plan.names?.[i];
    next = name ? rename(made.design, made.id, name) : made.design;
    return made.id;
  };

  const arbors: string[] = [];
  arbors[start] = plan.from ?? stand(beginning(next, plan), start);

  /** Adds pair `i` from the arbor that is there to the one that is not. */
  const lay = (i: number, back: boolean) => {
    const pair = pairs[i] as Pair;
    const home = arborOf(next, arbors[back ? i + 1 : i] as string);
    const [near, far] = [
      shape(back ? pair.driven : pair.driver, i),
      shape(back ? pair.driver : pair.driven, i),
    ];
    const distance = pitchRadius(near) + pitchRadius(far);
    const before = arbors[back ? i + 2 : i - 1];
    const folded = plan.inLine && i % 2 === 1 && before ? arborOf(next, before) : null;
    const spot = folded
      ? { ...place(next, near, far, home, folded) }
      : roomFor(next, near, far, home, distance);
    const put = (gear: Shape, arborId: string, mates: string[]) => {
      const { x, y } = arborOf(next, arborId);
      const made = placeGear(next, {
        x,
        y,
        gear: { ...gear, at: spot.at },
        arborId,
        mates,
        cuts: {},
        clash: false,
      });
      next = made.design;
      return made.id;
    };
    const first = put(near, home.id, []);
    const id = stand(spot, back ? i : i + 1);
    arbors[back ? i : i + 1] = id;
    put(far, id, [first]);
  };
  for (let i = start; i < pairs.length; i++) lay(i, false);
  for (let i = start - 1; i >= 0; i--) lay(i, true);
  return { design: next, arbors };
}

/** Where the first arbor goes: in the middle of a watch, or beside what is there. */
function beginning(design: Design, plan: Laying): Point {
  const plate = mainPlate(design);
  const box = boundsOf(design);
  if (design.arbors.length > 0 && box) {
    const first = plan.pairs[0] as Pair;
    const { extent } = KITS[design.kind];
    const r = ((plan.modules[0] ?? 1) * first.driver) / 2;
    return { x: box.right + r + extent * 0.05, y: (box.top + box.bottom) / 2 };
  }
  if (!plate || (plan.start ?? 0) > 0) return { x: plate?.x ?? 0, y: plate?.y ?? 0 };
  // From the left edge of the plate, so that the train runs across it.
  const first = plan.pairs[0] as Pair;
  const r = ((plan.modules[0] ?? 1) * Math.max(first.driver, first.driven)) / 2;
  const wide = plate.shape.type === 'rect' ? plate.shape.width / 2 : plateReach(plate);
  return { x: plate.x - Math.max(0, wide - r * 1.6), y: plate.y };
}

/** The height at which two gears in mesh both turn freely, and whether there is one at all. */
function place(design: Design, near: Shape, far: Shape, home: { id: string } & Point, at: Point) {
  const { gap } = KITS[design.kind];
  const discs = discsOf(design);
  const plates = solidPlates(design);
  const staffs = staffsOf(design);
  const half = Math.max(near.width, far.width) / 2;
  const disc = (g: Shape, p: Point, z: number): Disc => ({
    ...{ partId: '', staffId: '', x: p.x, y: p.y, gear: true, radius: tipRadius(g) },
    ...{ low: z - g.width / 2 - gap * 0.9, high: z + g.width / 2 + gap * 0.9 },
  });
  const free = (z: number) =>
    [disc(near, home, z), disc(far, at, z)].every(
      (d) =>
        !discs.some((o) => overlap(d, o) > 0 && cover(d, o, gap / 2)) &&
        !plates.some((p) => overlap(d, { low: p.z, high: top(p) }) > 0 && plateDistance(p, d) < d.radius) &&
        !staffs.some(
          (s) =>
            s.id !== home.id &&
            apart(s, d) > 1e-6 &&
            apart(s, d) < d.radius + s.diameter / 2 &&
            overlap(d, { low: s.from, high: s.to }) > 0,
        ),
    );
  const lowest = floorOf(design) + gap + half;
  const levels = [lowest, ...discs.map((d) => d.high + gap + half), ...plates.map((p) => top(p) + gap + half)]
    .filter((z) => z >= lowest - 1e-9)
    .sort((a, b) => a - b);
  const found = levels.find(free);
  const z = found ?? freeHeight(design, home, tipRadius(near), near.width, home.id);
  return { x: at.x, y: at.y, at: Number(z.toFixed(4)), rise: z - lowest, fits: found !== undefined };
}

/** Tries every direction from an arbor and takes the one with the most room. */
function roomFor(design: Design, near: Shape, far: Shape, home: { id: string } & Point, distance: number) {
  const plate = mainPlate(design);
  const discs = discsOf(design);
  const staffs = staffsOf(design).filter((s) => s.id !== home.id);
  const middle = plate ?? home;
  const small = KITS[design.kind].arbor;
  const spots = Array.from({ length: 24 }, (_, i) => {
    const angle = i * 15 * DEG;
    const p = { x: home.x + distance * Math.cos(angle), y: home.y + distance * Math.sin(angle) };
    const spot = place(design, near, far, home, p);
    // The new arbor has to pass beside the wheels that are there, whatever their height.
    const inside = Math.max(0, ...discs.map((d) => d.radius + small - apart(d, p)));
    const close = Math.max(0, ...staffs.map((s) => small * 3 - apart(s, p)));
    const outside = plate ? Math.max(0, plateDistance(plate, p) + tipRadius(far) * 0.6) : 0;
    const bend = Math.min(i, 24 - i) * 0.04;
    const score =
      (spot.fits ? 0 : 50) +
      (20 * (inside + close)) / distance +
      (8 * outside) / distance +
      spot.rise / distance +
      // On a plate the train stays near the middle. Without one it runs straight on, which is easy to read.
      (plate ? (0.5 * apart(p, middle)) / distance : bend);
    return { ...spot, score };
  });
  return spots.sort((a, b) => a.score - b.score)[0] as (typeof spots)[number];
}

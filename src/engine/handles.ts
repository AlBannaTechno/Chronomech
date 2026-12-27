import { standOf, updateBase } from './base';
import { caseOf, updateCase } from './case';
import { meshPlaces, spanOf, stretchTo, updateArbor, updatePart, updatePlate } from './compose';
import {
  type Arbor,
  BASE,
  type BoilerPart,
  CASE,
  type Design,
  type GearPart,
  halfHeight,
  isGear,
  KITS,
  outerRadius,
  type Part,
  type Plate,
  reach,
  wormRadius,
} from './design';
import { top } from './frame';
import { armOf, isOpen } from './openframe';
import { fillIn, linksOf, specOf } from './parts';
import { boilerSizes } from './parts/boiler';
import type { Field } from './parts/types';
import { add, along, axisOf, type Vec3 } from './space';
import { grounded, twins } from './support';

/**
 * What can be taken hold of on a thing that is selected, besides moving it: its ends, its rim, its sides. Every
 * view draws the same ones. A handle knows where it sits and which way it goes, and nothing about pixels.
 */
export interface Handle {
  key: string;
  /** `slide` moves it along its arbor, `end` is an edge or an end, `rim` makes it larger, `side` thicker. */
  what: 'slide' | 'end' | 'rim' | 'side';
  /** What it does, for a note beside it. */
  label: string;
  /** Places for it, the best one first. The next one is for a view that looks along the way of the first. */
  spots: Spot[];
  /**
   * The design after a pull of some millimetres, rounded to steps of `step`. With `follow`, what slides takes the
   * gears in mesh along.
   */
  pull: (by: number, step: number, follow?: boolean) => Design;
  /** The numbers behind it, to be typed. The first one is shown while it is pulled. */
  numbers: Amount[];
}

export interface Spot {
  at: Vec3;
  way: Vec3;
}

export interface Amount {
  label: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  whole?: boolean;
  to: (value: number) => Design;
}

const neat = (v: number) => Number(v.toFixed(4)) || 0;
const steps = (v: number, step: number) => (step > 0 ? Math.round(v / step) * step : v);
const within = (v: number, min = -1e9, max = 1e9) => Math.min(max, Math.max(min, v));
const flip = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];

/** All handles of a plate, an arbor or a part. None when it is locked, or when it is a group. */
export function handlesOf(design: Design, id: string): Handle[] {
  if (id === BASE) return design.locked.includes(id) ? [] : ofBase(design);
  if (id === CASE) return design.locked.includes(id) ? [] : ofCase(design);
  const part = design.parts.find((p) => p.id === id);
  if ([id, part?.arborId ?? id].some((i) => design.locked.includes(i))) return [];
  const plate = design.plates.find((p) => p.id === id);
  if (plate) return ofPlate(design, plate);
  const arbor = design.arbors.find((a) => a.id === (part?.arborId ?? id));
  if (!arbor) return [];
  return part ? ofPart(design, part, arbor) : ofArbor(design, arbor);
}

/** The design that a pull leads to, with the ground under it. */
export const pulled = (design: Design, handle: Handle, by: number, step: number, follow = true) =>
  grounded(design, handle.pull(by, step, follow));

/** One step more or less of what a thing is most asked for: the teeth of a gear, else how large it is. */
export function sized(design: Design, id: string, by: number): Design {
  const list = handlesOf(design, id);
  const [n] = (list.find((h) => h.what === 'rim') ?? list.find((h) => h.what === 'end'))?.numbers ?? [];
  return n ? n.to(within(neat(n.value + by * (n.step ?? 1)), n.min, n.max)) : design;
}

/** Slides a part on a lying arbor along it by a step in the plan. Null when the step goes across, or it stands. */
export function slid(design: Design, id: string, [x, y]: [number, number], follow: boolean): Design | null {
  const part = design.parts.find((p) => p.id === id);
  const arbor = design.arbors.find((a) => a.id === part?.arborId);
  if (!part || !arbor?.lying || [id, arbor.id].some((i) => design.locked.includes(i))) return null;
  const { d } = axisOf(arbor);
  const by = x * d[0] + y * d[1];
  if (Math.abs(by) < Math.hypot(x, y) * 0.7) return null;
  return updatePart(design, id, { at: neat(part.at + by) }, follow);
}

// ---------------------------------------------------------------- arbors

function ofArbor(design: Design, arbor: Arbor): Handle[] {
  const span = spanOf(design, arbor.id);
  if (!span) return [];
  const axis = axisOf(arbor);
  const kit = KITS[design.kind];
  const long = { unit: 'mm', step: kit.step * 5 };
  const change = (patch: Partial<Arbor>) => updateArbor(design, arbor.id, patch);
  const ends = (['from', 'to'] as const).map((end): Handle => {
    const place = span[end];
    return {
      ...{ key: end, what: 'end', label: 'Stretch this end' },
      spots: [{ at: along(axis, place), way: end === 'from' ? flip(axis.d) : axis.d }],
      pull: (by, step) =>
        stretchTo(design, arbor.id, end, steps(end === 'from' ? place - by : place + by, step), step * 0.51),
      numbers: [
        {
          ...{ label: 'Length', value: neat(span.to - span.from), min: kit.step, ...long },
          to: (length) =>
            stretchTo(design, arbor.id, end, end === 'from' ? span.to - length : span.from + length),
        },
        {
          ...{ label: arbor.lying ? 'This end at' : 'Height of this end', value: neat(place), ...long },
          to: (at) => stretchTo(design, arbor.id, end, at),
        },
      ],
    };
  });
  // Off the middle, where the handle that moves it sits.
  const spot = along(axis, span.from + (span.to - span.from) * 0.8);
  const r = arbor.diameter / 2;
  return [
    ...ends,
    {
      ...{ key: 'rim', what: 'rim', label: 'Make it thicker' },
      spots: [axis.v, axis.u].map((way) => ({ at: add(spot, way, r), way })),
      pull: (by, step) => {
        const fine = Math.max(kit.step, Math.min(step, arbor.diameter / 6));
        return change({ diameter: neat(Math.max(kit.step, steps(2 * (r + by), fine))) });
      },
      numbers: [
        {
          ...{ label: 'Diameter', value: arbor.diameter, unit: 'mm', min: kit.step, step: kit.step },
          to: (diameter) => change({ diameter }),
        },
      ],
    },
  ];
}

// ---------------------------------------------------------------- plates

/** Changes the outline of a plate, and that of its twin, or a housing would lose its lid. */
export function reshape(design: Design, plate: Plate, patch: Partial<Plate>): Design {
  const pair = design.plates.filter((p) => p !== plate && twins(plate, p) && !design.locked.includes(p.id));
  return {
    ...design,
    plates: design.plates.map((p) => (p === plate || pair.includes(p) ? { ...p, ...patch } : p)),
  };
}

function ofPlate(design: Design, plate: Plate): Handle[] {
  const kit = KITS[design.kind];
  const { shape, x, y } = plate;
  const least = kit.step * 5;
  const long = { unit: 'mm', step: kit.grid / 5, min: least };
  const level = top(plate);
  const list: Handle[] = [];
  if (shape.type === 'rect') {
    const { width, height } = shape;
    for (const [key, sx, sy] of [
      ['left', -1, 0],
      ['right', 1, 0],
      ['front', 0, -1],
      ['back', 0, 1],
    ] as const) {
      const size = sx === 0 ? height : width;
      /** The edge across from it stays where it is. */
      const grow = (to: number) => {
        const next = neat(Math.max(least, to));
        const by = (next - size) / 2;
        return reshape(design, plate, {
          ...{ x: neat(x + sx * by), y: neat(y + sy * by) },
          shape: { type: 'rect', width: sx === 0 ? width : next, height: sx === 0 ? next : height },
        });
      };
      list.push({
        ...{ key, what: 'end', label: 'Move this edge' },
        spots: [{ at: [x + (sx * width) / 2, y + (sy * height) / 2, level], way: [sx, sy, 0] }],
        pull: (by, step) => grow(size + steps(by, step)),
        numbers: [{ label: sx === 0 ? 'Depth' : 'Width', value: size, ...long, to: grow }],
      });
    }
  } else {
    const r = shape.radius;
    const grow = (radius: number) => {
      const next = { shape: { ...shape, radius: neat(Math.max(least / 2, radius)) } };
      return shape.type === 'round' ? reshape(design, plate, next) : updatePlate(design, plate.id, next);
    };
    const [first] = shape.type === 'bridge' ? shape.points : [];
    const middle: Vec3 = [x + (first?.x ?? 0), y + (first?.y ?? 0), level];
    list.push({
      ...{ key: 'rim', what: 'rim', label: shape.type === 'round' ? 'Make it larger' : 'Make it wider' },
      spots: [[1, 0, 0] as Vec3, [0, 1, 0] as Vec3].map((way) => ({ at: add(middle, way, r), way })),
      pull: (by, step) => grow(steps(r + by, step / 2)),
      numbers: [
        {
          ...{ label: shape.type === 'round' ? 'Diameter' : 'Arm width', value: neat(2 * r), ...long },
          to: (d) => grow(d / 2),
        },
      ],
    });
  }
  if (plate.role === 'dial' && shape.type === 'round' && isOpen(plate)) {
    const [r, arm] = [shape.radius, armOf(design, plate)];
    const widen = (to: number) => updatePlate(design, plate.id, { arm: neat(within(to, least, r - least)) });
    const way: Vec3 = [-Math.SQRT1_2, Math.SQRT1_2, 0];
    list.push({
      ...{ key: 'ring', what: 'end', label: 'Make the ring wider' },
      spots: [{ at: add([x, y, level], way, r - arm), way: flip(way) }],
      pull: (by, step) => widen(steps(arm + by, step / 2)),
      numbers: [{ label: 'Width of the ring', value: neat(arm), ...long, max: r - least, to: widen }],
    });
  }
  const thick = (t: number) => updatePlate(design, plate.id, { thickness: neat(Math.max(kit.step, t)) });
  const [w, h] =
    shape.type === 'round'
      ? [shape.radius * 0.7, -shape.radius * 0.7]
      : shape.type === 'rect'
        ? [shape.width * 0.4, -shape.height * 0.5]
        : [(shape.points.at(-1)?.x ?? 0) - 0, shape.points.at(-1)?.y ?? 0];
  list.push({
    ...{ key: 'side', what: 'side', label: 'Make it thicker' },
    spots: [{ at: [x + w, y + h, level], way: [0, 0, 1] }],
    pull: (by, step) => thick(steps(plate.thickness + by, step)),
    numbers: [
      {
        ...{ label: 'Thickness', value: plate.thickness, unit: 'mm', min: kit.step, step: kit.step * 5 },
        to: thick,
      },
    ],
  });
  return list;
}

// ---------------------------------------------------------------- the base

function ofBase(design: Design): Handle[] {
  const stand = standOf(design);
  if (!stand) return [];
  const kit = KITS[design.kind];
  const { left, right, bottom, top: high, back, front, air, base } = stand;
  const [x, y, z] = [(left + right) / 2, (bottom + high) / 2, (back + front) / 2];
  const long = { unit: 'mm', step: kit.grid / 5 };
  const least = kit.step * 5;
  const to = (key: 'width' | 'depth' | 'air' | 'thickness', min: number) => (v: number) =>
    updateBase(design, { [key]: neat(Math.max(min, v)) });
  const size = (key: 'width' | 'depth', label: string, value: number, at: Vec3, way: Vec3): Handle => ({
    ...{ key, what: 'end', label: `Change the ${key} of the base` },
    spots: [{ at, way }],
    // It stays in the middle under the machine, so both edges go out.
    pull: (by, step) => to(key, least)(value + 2 * steps(by, step)),
    numbers: [{ label, value: neat(value), ...long, min: least, to: to(key, least) }],
  });
  return [
    size('width', base.round ? 'Diameter' : 'Width', right - left, [right, y, z], [1, 0, 0]),
    ...(base.round ? [] : [size('depth', 'Depth', front - back, [x, y, front], [0, 0, 1])]),
    {
      ...{
        key: 'air',
        what: 'end',
        label: stand.board ? 'Higher or lower over the slab' : 'Longer or shorter legs',
      },
      spots: [{ at: [x, bottom, z], way: [0, -1, 0] }],
      pull: (by, step) => to('air', 0)(air + steps(by, step)),
      numbers: [
        { label: 'Gap to the machine', value: neat(air), ...long, min: 0, to: to('air', 0) },
        { label: 'Thickness', value: base.thickness, ...long, min: least, to: to('thickness', least) },
      ],
    },
  ];
}

// ---------------------------------------------------------------- the case

function ofCase(design: Design): Handle[] {
  const shell = caseOf(design);
  if (!shell) return [];
  const kit = KITS[design.kind];
  const { x, y, middle, inner, outer } = shell;
  const least = kit.step * 5;
  const to = (wall: number) => updateCase(design, { wall: neat(Math.max(least, wall)) });
  const way: Vec3 = [-Math.SQRT1_2, Math.SQRT1_2, 0];
  return [
    {
      ...{ key: 'wall', what: 'rim', label: 'Make the case thicker' },
      spots: [way, flip(way)].map((w) => ({ at: add([x, y, middle], w, outer), way: w })),
      pull: (by, step) => to(steps(outer - inner + by, step / 2)),
      numbers: [
        {
          ...{ label: 'Thickness', value: neat(outer - inner), unit: 'mm' },
          ...{ step: kit.grid / 5, min: least, to },
        },
      ],
    },
  ];
}

// ---------------------------------------------------------------- parts

function ofPart(design: Design, part: Part, arbor: Arbor): Handle[] {
  const axis = axisOf(arbor);
  const kit = KITS[design.kind];
  const middle = along(axis, part.at);
  const half = halfHeight(part);
  const list: Handle[] = [];
  // A standing arbor has the handle for heights already.
  if (arbor.lying) {
    const go = (at: number, follow = true) => updatePart(design, part.id, { at: neat(at) }, follow);
    // A gear that turns nothing yet is drawn to the places where it would.
    const places = isGear(part) ? meshPlaces(design, part) : [];
    const near = isGear(part) ? part.width * 0.3 : 0;
    list.push({
      ...{ key: 'slide', what: 'slide', label: `Slide it along ${arbor.name}` },
      spots: [{ at: middle, way: axis.d }],
      pull: (by, step, follow) => {
        if (Math.abs(by) < step / 2) return design;
        const at = part.at + by;
        return go(places.find((p) => Math.abs(p - at) < near) ?? steps(at, step), follow);
      },
      numbers: [
        {
          label: 'Along its arbor',
          value: part.at,
          unit: 'mm',
          step: kit.step * 5,
          min: -1e6,
          max: 1e6,
          to: (at) => go(at),
        },
      ],
    });
  }
  if (part.kind === 'boiler') return [...list, ...ofBoiler(design, part, arbor)];
  const { rims, side } = isGear(part) ? ofGear(design, part) : sizesOf(design, part);
  for (const rim of rims) {
    const home = design.arbors.find((a) => a.id === rim.arborId) ?? arbor;
    const own = axisOf(home);
    const from = along(own, part.at);
    const across = home.lying ? [flip(own.v), own.u] : [own.u, own.v];
    list.push({
      ...{ key: `rim ${rim.numbers[0]?.label}`, what: 'rim', label: rim.label },
      spots: across.map((way) => ({ at: add(from, way, rim.r), way })),
      ...{ pull: rim.pull, numbers: rim.numbers },
    });
  }
  if (side) {
    const r = reach(part);
    const out = arbor.lying ? [axis.v, flip(axis.u)] : [flip(axis.u), flip(axis.v)];
    list.push({
      ...{ key: 'side', what: 'side', label: side.label },
      // The far side, near the rim, away from the handles in the middle.
      spots: out.map((way) => ({ at: add(along(axis, part.at + half), way, r * 0.7), way: axis.d })),
      ...{ pull: side.pull, numbers: side.numbers },
    });
  }
  return list;
}

/** The front end of the drum, and its top. The cab stays where it is. */
function ofBoiler(design: Design, p: BoilerPart, arbor: Arbor): Handle[] {
  const { step } = KITS[design.kind];
  const { way, ahead } = boilerSizes(p);
  const [x, y] = [arbor.x + p.x, arbor.y + p.y];
  const change = (patch: Partial<BoilerPart>) => updatePart(design, p.id, patch);
  const long = (v: number) => {
    const length = neat(Math.max(p.radius * 2, v));
    return change({ length, x: neat(p.x + (way * (length - p.length)) / 2) });
  };
  const wide = (v: number) => change({ radius: neat(Math.max(step * 2, v)) });
  const mm = { unit: 'mm', step: step * 10 };
  return [
    {
      ...{ key: 'end', what: 'end', label: 'Make the drum longer' },
      spots: [{ at: [arbor.x + ahead, y, p.at], way: [way, 0, 0] }],
      pull: (by, fine) => long(steps(p.length + by, fine)),
      numbers: [{ label: 'Length', value: p.length, ...mm, min: neat(p.radius * 2), to: long }],
    },
    {
      ...{ key: 'rim', what: 'rim', label: 'Make it larger' },
      spots: [{ at: [x, y + p.radius, p.at], way: [0, 1, 0] }],
      pull: (by, fine) => wide(steps(p.radius + by, fine / 2)),
      numbers: [
        { label: 'Diameter', value: neat(p.radius * 2), ...mm, min: step * 4, to: (d) => wide(d / 2) },
      ],
    },
  ];
}

interface Size {
  label: string;
  pull: Handle['pull'];
  numbers: Amount[];
}
interface Rim extends Size {
  /** How far out it sits, and around which arbor. */
  r: number;
  arborId: string;
}

function ofGear(design: Design, gear: GearPart): { rims: Rim[]; side: Size | null } {
  const kit = KITS[design.kind];
  const change = (patch: Partial<GearPart>) => updatePart(design, gear.id, patch);
  const worm = gear.type === 'worm';
  const width = (v: number) => change({ width: neat(Math.max(kit.step, v)) });
  const thread = (v: number) => change({ worm: within(neat(v), 6, 20) });
  const teeth = (v: number) => {
    const next = within(Math.round(v), 6, 400);
    return next === gear.teeth ? design : change({ teeth: next });
  };
  const size = gear.module * gear.teeth;
  const rim: Rim = {
    ...{ r: outerRadius(gear), arborId: gear.arborId },
    ...(worm
      ? {
          label: 'Make it thicker',
          pull: (by: number) => thread(Math.round((2 * (wormRadius(gear) + by)) / gear.module)),
          numbers: [
            { label: 'Diameter in modules', value: gear.worm ?? 10, min: 6, max: 20, step: 1, to: thread },
            {
              label: 'Starts',
              value: gear.teeth,
              whole: true,
              min: 1,
              max: 8,
              to: (n) => change({ teeth: n }),
            },
          ],
        }
      : {
          label: 'More or fewer teeth',
          pull: (by: number) => teeth(gear.teeth + (2 * by) / gear.module),
          numbers: [
            { label: 'Teeth', value: gear.teeth, whole: true, min: 6, max: 400, to: teeth },
            {
              ...{ label: 'Pitch diameter', value: neat(size), unit: 'mm' },
              ...{ min: 6 * gear.module, max: 400 * gear.module, step: gear.module },
              to: (d) => teeth(d / gear.module),
            },
          ],
        }),
  };
  return {
    rims: [rim],
    side: {
      label: worm ? 'Make it longer' : 'Make it wider',
      // It grows to both sides, so that it stays in the middle of its mate.
      pull: (by, step) => width(Math.max(kit.step, steps(gear.width + 2 * by, step))),
      numbers: [
        {
          ...{ label: worm ? 'Length' : 'Width', value: gear.width, unit: 'mm', step: kit.step * 5 },
          ...{ min: kit.step, to: width },
        },
      ],
    },
  };
}

type Line = Extract<Field<Part>, { type: 'number' }>;
/** Sizes that change the whole shape at once, and are chosen from a list of usual ones. */
const COARSE = ['Module', 'Pitch', 'Radius of a pin', 'Weight at the end', 'Mass of a ball'];

/**
 * The lines of a panel that make a part larger or thicker. They are found by trying: what a little more of a
 * number does to the space that the part takes. So a new kind of part has its handles without a word about them.
 */
function sizesOf(design: Design, part: Part): { rims: Rim[]; side: Size | null } {
  const lines = (specOf(part).fields?.(part, design) ?? []).filter(
    (f): f is Line => f.type === 'number' && !COARSE.includes(f.label),
  );
  const [r, half] = [reach(part), halfHeight(part)];
  const tried = lines.flatMap((line) => {
    const long = line.unit === 'mm' || line.unit === 'm';
    if (!long && !(line.whole && /teeth|pins/i.test(line.label))) return [];
    const more = line.whole ? 2 : Math.max(Math.abs(line.value) * 0.02, 1e-3);
    const by = line.max !== undefined && line.value + more > line.max ? -more : more;
    const next = fillIn(design, part.id, line.label, line.value + by).parts.find((p) => p.id === part.id);
    if (!next) return [];
    const scale = line.unit === 'm' ? 1000 : 1;
    const [out, thick] = [(reach(next) - r) / by, (halfHeight(next) - half) / by];
    return [{ line, long, out, thick, wide: Math.abs(out) / scale, high: Math.abs(thick) / scale }];
  });
  const size = (line: Line, slope: number, label: string): Size => {
    const to = (v: number) => {
      const value = within(line.whole ? Math.round(v) : neat(v), line.min, line.max);
      return Math.abs(value - line.value) < 1e-6 ? design : fillIn(design, part.id, line.label, value);
    };
    const { type: _type, deep: _deep, buttons: _buttons, ...rest } = line;
    return {
      label,
      pull: (by, step) => {
        const fine = line.whole ? (line.step ?? 1) : neat(step / Math.max(1, Math.abs(slope)));
        return to(line.value + steps(by / slope, fine));
      },
      numbers: [{ ...rest, to }],
    };
  };
  // A belt or a chain has a wheel on each of its two arbors, and each its own handle.
  if (part.kind === 'belt' || part.kind === 'chain') {
    const homes = [part.arborId, ...linksOf(part)];
    const round = (line: Line) =>
      part.kind === 'belt' ? line.value : part.pitch / (2 * Math.sin(Math.PI / line.value));
    const rims = lines
      .filter((l) => / on /.test(l.label) && !l.deep)
      .slice(0, 2)
      .map((line, i): Rim => {
        const slope = part.kind === 'belt' ? 1 : part.pitch / (2 * Math.PI);
        const label = part.kind === 'belt' ? 'Make this pulley larger' : 'More or fewer teeth';
        return { ...size(line, slope, label), r: round(line), arborId: homes[i] ?? part.arborId };
      });
    const wide = tried.find((t) => t.long && t.high >= 0.25 && t.wide < 0.25);
    return { rims, side: wide ? size(wide.line, wide.thick, 'Make it wider') : null };
  }
  const usual = tried.filter((t) => t.wide >= 0.25);
  const rim = usual.find((t) => t.long) ?? usual[0];
  const side = tried.find((t) => t !== rim && t.long && t.high >= 0.25 && t.wide < 0.25);
  const at = { r, arborId: part.arborId };
  return {
    rims: rim
      ? [{ ...size(rim.line, rim.out, rim.long ? 'Make it larger' : 'More or fewer teeth'), ...at }]
      : [],
    side: side ? size(side.line, side.thick, 'Make it thicker') : null,
  };
}

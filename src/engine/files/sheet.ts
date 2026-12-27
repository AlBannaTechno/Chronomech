import { type Design, isGear, isMachine } from '../design';
import { mainPlate, type Staff, solidPlates, top } from '../frame';
import type { Vec2 } from '../gear';
import { plateReach } from '../outline';
import type { Train } from '../train';
import { extentOf, INK, line, type Mark, placed, QUIET } from './drawing';
import { partsList, plain, type Row } from './parts';
import { fitted, type Page, textWidth } from './pdf';
import { planMarks } from './plan';
import { sectionMarks } from './section';

/** The drawing sheet: plan, section, parts list, gear data and title block, on paper of a standard size. */
export type Paper = 'A3' | 'A4';
export const PAPER: Record<Paper, { width: number; height: number; columns: number; rows: number }> = {
  A3: { width: 420, height: 297, columns: 8, rows: 6 },
  A4: { width: 297, height: 210, columns: 6, rows: 4 },
};
/** The scales of ISO 5455, with the step of 2.5 that workshops use between them. */
const SCALES = [50, 20, 10, 5, 2.5, 2, 1, 1 / 2, 1 / 2.5, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200];
export const scaleName = (s: number) => (s >= 1 ? `${s}:1` : `1:${Number((1 / s).toFixed(1))}`);

export interface SheetOptions {
  paper: Paper;
  /** Left out, the largest one that fits. */
  scale?: number | undefined;
  date: string;
  /** Seen from the other side. */
  flipped: boolean;
}
export interface Sheets {
  pages: Page[];
  scale: number;
  /** Scales at which the drawing fits this paper. */
  scales: number[];
}

/** Lines of a drawing: thin, and thick for edges and frames. */
const [THIN, FINE, THICK] = [0.13, 0.18, 0.6];
/** Lines of a table move closer together when that saves a sheet. */
const LINE_HEIGHTS = [4.3, 4, 3.7] as const;
const TITLE = { width: 180, height: 28 };
const BALLOON = 3;
/** Numbers side by side for one place. */
const LONGEST = 11;
const EDGE = { left: 20, other: 10 };

export function sheetsOf(design: Design, train: Train, staffs: Staff[], options: SheetOptions): Sheets {
  const paper = PAPER[options.paper];
  const rows = partsList(design);
  const wide = options.paper === 'A3';
  const [right, ceiling] = [paper.width - EDGE.other, paper.height - EDGE.other];
  const region = wide
    ? { left: EDGE.left, right: right - TITLE.width, bottom: EDGE.other, top: ceiling }
    : { left: EDGE.left, right, bottom: EDGE.other + TITLE.height, top: ceiling };
  const views = viewsOf(design, train, staffs, rows, region, options);

  const slots = wide
    ? [{ page: 0, left: right - TITLE.width, right, top: ceiling, bottom: EDGE.other + TITLE.height + 4 }]
    : [];
  const ways = LINE_HEIGHTS.flatMap((high) => [true, false].map((whole) => ({ high, whole })));
  const tried = ways.map(({ high, whole }) => {
    const pages: Mark[][] = [[...views.marks]];
    const slotAt = (index: number) => {
      const known = slots[index];
      if (known) return known;
      // More sheets, each with two columns side by side.
      const later = index - slots.length;
      const page = 1 + Math.floor(later / 2);
      while (pages.length <= page) pages.push([]);
      const middle = (EDGE.left + right) / 2;
      const bottom = EDGE.other + TITLE.height + 4;
      return later % 2 === 0
        ? { page, left: EDGE.left, right: middle - 3, top: ceiling, bottom }
        : { page, left: middle + 3, right, top: ceiling, bottom };
    };
    tablesOf(design, staffs, rows, slotAt, pages, high, whole);
    return pages;
  });
  const pages = tried.reduce((best, p) => (p.length < best.length ? p : best));

  return {
    ...{ scale: views.scale, scales: views.scales },
    pages: pages.map((marks, i) => ({
      ...{ width: paper.width, height: paper.height },
      marks: [
        ...marks,
        ...frame(options.paper),
        ...titleBlock(design, rows, options, views.scale, i + 1, pages.length, right),
      ],
    })),
  };
}

// ---------------------------------------------------------------- frame and title

const text = (
  x: number,
  y: number,
  size: number,
  words: string,
  extra: Partial<Extract<Mark, { type: 'text' }>> = {},
): Mark => ({ type: 'text', layer: 'NOTES', x, y, size, text: words, ...extra });
const rect = (x0: number, y0: number, x1: number, y1: number, weight: number): Mark => ({
  ...{ type: 'path', layer: 'NOTES', weight },
  loops: [
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
  ],
});

/** The frame with its fields, by which a place on the sheet can be named. */
function frame(name: Paper): Mark[] {
  const { width, height, columns, rows } = PAPER[name];
  const [x0, x1, y0, y1] = [EDGE.left, width - EDGE.other, EDGE.other, height - EDGE.other];
  const strip = 5;
  const marks: Mark[] = [
    rect(x0, y0, x1, y1, THICK),
    rect(x0 - strip, y0 - strip, x1 + strip, y1 + strip, THIN),
  ];
  const ticks: Vec2[][] = [];
  for (let i = 0; i < columns; i++) {
    const at = (k: number) => x0 + ((x1 - x0) * k) / columns;
    if (i > 0)
      ticks.push(
        [
          [at(i), y0],
          [at(i), y0 - strip],
        ],
        [
          [at(i), y1],
          [at(i), y1 + strip],
        ],
      );
    for (const y of [y0 - strip + 1.5, y1 + 1.5])
      marks.push(text(at(i + 0.5), y, 2.5, String(i + 1), { align: 'middle', ink: QUIET }));
  }
  for (let i = 0; i < rows; i++) {
    const at = (k: number) => y1 - ((y1 - y0) * k) / rows;
    if (i > 0)
      ticks.push(
        [
          [x0, at(i)],
          [x0 - strip, at(i)],
        ],
        [
          [x1, at(i)],
          [x1 + strip, at(i)],
        ],
      );
    for (const x of [x0 - strip / 2, x1 + strip / 2])
      marks.push(
        text(x, at(i + 0.5) - 0.9, 2.5, String.fromCharCode(65 + i), { align: 'middle', ink: QUIET }),
      );
  }
  return [...marks, { type: 'path', layer: 'NOTES', loops: ticks, open: true, weight: THIN }];
}

const LABELS = {
  watch: 'Watch movement',
  clock: 'Clock movement',
  machine: 'Gearbox',
  large: 'Large machine',
} as const;
/** A mass in grams with its unit. */
export const weighed = (grams: number) =>
  grams >= 1000 ? `${Number((grams / 1000).toPrecision(3))} kg` : `${Number(grams.toPrecision(3))} g`;

function titleBlock(
  design: Design,
  rows: Row[],
  { paper, date }: SheetOptions,
  scale: number,
  page: number,
  pages: number,
  right: number,
): Mark[] {
  const { width, height } = TITLE;
  const [x, y] = [right - width, EDGE.other];
  const marks: Mark[] = [
    { ...rect(x, y, right, y + height, THICK), fill: '#ffffff' } as Mark,
    text(x + 4, y + height - 5, 2, 'Name', { ink: QUIET }),
    text(x + 4, y + height - 12.5, 5.4, fitted(design.name, 5.6, 88), { strong: true }),
    text(x + 4, y + 9, 2.6, LABELS[design.kind]),
    text(x + 4, y + 4, 2.2, 'Drawn with Chronomech', { ink: QUIET }),
  ];
  const mass = rows.reduce((sum, r) => sum + (r.mass ?? 0) * r.count, 0);
  const cells: [string, string][] = [
    ['Scale', scaleName(scale)],
    ['Date', date],
    ['Units', 'mm'],
    ['Made parts weigh', weighed(mass)],
    ['Paper', paper],
    ['Sheet', `${page} of ${pages}`],
  ];
  const wide = 28;
  const from = right - wide * 3;
  cells.forEach(([label, value], i) => {
    const [cx, cy] = [from + (i % 3) * wide, y + (i < 3 ? height / 2 : 0)];
    marks.push(rect(cx, cy, cx + wide, cy + height / 2, FINE));
    marks.push(text(cx + 2.5, cy + 9.6, 2, label, { ink: QUIET }), text(cx + 2.5, cy + 3.4, 3.4, value));
  });
  return marks;
}

// ---------------------------------------------------------------- views

interface Region {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

/** Numbers of the parts list that belong to one place in the plan. */
interface Stack {
  numbers: number[];
  at: Vec2;
}

function viewsOf(
  design: Design,
  train: Train,
  staffs: Staff[],
  rows: Row[],
  region: Region,
  { scale: wish, flipped }: SheetOptions,
) {
  const side = flipped ? -1 : 1;
  const whole = extentOf(planMarks(design, train, { weight: 0, filled: false }, flipped));
  const box = flipped ? { ...whole, left: -whole.right, right: -whole.left } : whole;
  const side1 = sectionMarks(design, train, staffs, { weight: 0, filled: true }, 1);
  const cut = extentOf(side1.marks);
  const stacks = stacksOf(design, rows, flipped);

  const room = { width: region.right - region.left, height: region.top - region.bottom };
  const needed = (tiers: number) => {
    const balloons = 5 + tiers * (BALLOON * 2 + 1.5);
    const plan = { x: 14, top: balloons + 9, bottom: balloons + 11 };
    return { balloons, plan, cut: { x: 13, top: 12, bottom: 24 } };
  };
  const total = stacks.reduce((sum, s) => sum + (s.numbers.length + 0.6) * BALLOON * 2, 0);
  const fits = (s: number, t: number) => {
    for (const beside of [false, true]) {
      const space = beside ? room.width / 2 : room.width;
      const margins = needed(Math.max(1, Math.ceil(total / 2 / (space * 0.8))));
      const plan = {
        width: (box.right - box.left) * s + margins.plan.x * 2,
        height: (box.top - box.bottom) * s + margins.plan.top + margins.plan.bottom,
      };
      const part = {
        width: (cut.right - cut.left) * t + margins.cut.x * 2,
        height: (cut.top - cut.bottom) * t + margins.cut.top + margins.cut.bottom,
      };
      const good = beside
        ? plan.width + part.width <= room.width && Math.max(plan.height, part.height) <= room.height
        : Math.max(plan.width, part.width) <= room.width && plan.height + part.height <= room.height;
      if (good) return { s, t, beside, margins, plan, part };
    }
    return null;
  };
  // The section may be one or two steps smaller than the plan, when it is much longer.
  const tried = SCALES.map((s) => {
    const own = SCALES.filter((t) => t <= s);
    const near = own.slice(0, 3).map((t) => fits(s, t));
    return (
      near.find((f) => f) ??
      own
        .slice(3)
        .map((t) => fits(s, t))
        .find((f) => f) ??
      null
    );
  });
  const good = tried.filter((f) => f !== null);
  const close = good.find((f) => f.t >= f.s / 2.6);
  const last = SCALES.at(-1) as number;
  const chosen = good.find((f) => f.s === wish) ??
    close ??
    good[0] ?? {
      ...{ s: last, t: last, beside: false, margins: needed(1) },
      ...{
        plan: { width: room.width, height: room.height / 2 },
        part: { width: 0, height: room.height / 2 },
      },
    };
  const { s, t, beside, margins, plan, part } = chosen;

  // What is left over is shared out evenly.
  const loose = beside ? 0 : Math.max(0, room.height - plan.height - part.height) / 3;
  const across = beside ? Math.max(0, room.width - plan.width - part.width) / 3 : 0;
  const cx = beside ? region.left + across + plan.width / 2 : (region.left + region.right) / 2;
  const planTop = beside ? region.top - Math.max(0, room.height - plan.height) / 2 : region.top - loose;
  const origin = {
    x: cx - ((box.left + box.right) / 2) * s,
    y: planTop - margins.plan.top - box.top * s,
  };
  const marks: Mark[] = [];
  marks.push(
    ...placed(planMarks(design, train, { weight: THIN, filled: true, scale: s }, flipped), {
      ...{ ...origin, scale: s, mirror: flipped },
    }),
  );
  const to = ([x, y]: Vec2): Vec2 => [origin.x + side * x * s, origin.y + y * s];
  const edge = {
    ...{ left: origin.x + box.left * s, right: origin.x + box.right * s },
    ...{ bottom: origin.y + box.bottom * s, top: origin.y + box.top * s },
  };
  const limits = beside
    ? { left: cx - plan.width / 2, right: cx + plan.width / 2 }
    : { left: region.left + 4, right: region.right - 4 };
  marks.push(
    ...balloons(
      stacks.map((q) => ({ ...q, at: to(q.at) })),
      edge,
      limits,
    ),
  );
  const seen = {
    watch: design.face === 'over' ? ['dial side', 'back'] : ['bridge side', 'dial side'],
    clock: ['front', 'back'],
    machine: ['above', 'below'],
    large: ['above', 'below'],
  }[design.kind];
  marks.push(
    text(
      cx,
      planTop - 6,
      3.2,
      `Seen from ${isMachine(design) ? '' : 'the '}${seen?.[flipped ? 1 : 0] ?? 'above'}, ${scaleName(s)}`,
      {
        ...{ align: 'middle', strong: true },
      },
    ),
  );
  const base = mainPlate(design);
  if (base) {
    const r = plateReach(base);
    const { shape } = base;
    const [hw, hh] = shape.type === 'rect' ? [shape.width / 2, shape.height / 2] : [r, r];
    const [ax, ay] = to([base.x - hw * side, base.y]);
    const [bx] = to([base.x + hw * side, base.y]);
    const y = edge.bottom - margins.balloons - 5;
    if (shape.type !== 'bridge')
      marks.push(
        ...sideways(
          ax,
          bx,
          shape.type === 'rect' ? ay - hh * s : ay,
          y,
          `${shape.type === 'round' ? 'Ø ' : ''}${plain(hw * 2)}`,
        ),
      );
    if (shape.type === 'rect')
      marks.push(...upward(ay - hh * s, ay + hh * s, ax, edge.left - 8, plain(hh * 2)));
  }

  // The section stands below the plan or beside it.
  const sx = beside
    ? region.left + across * 2 + plan.width + part.width / 2
    : (region.left + region.right) / 2;
  const partTop = beside
    ? region.top - Math.max(0, room.height - part.height) / 2
    : region.top - loose * 2 - plan.height;
  const foot = {
    x: sx - ((cut.left + cut.right) / 2) * t,
    y: partTop - margins.cut.top - cut.top * t,
  };
  const drawn = sectionMarks(design, train, staffs, { weight: THIN, filled: true }, 1.5 / t);
  marks.push(...placed(drawn.marks, { ...foot, scale: t }));
  marks.push(
    text(sx, partTop - 6, 3.2, `Section along the train, ${scaleName(t)}`, { align: 'middle', strong: true }),
  );
  const under = foot.y + cut.bottom * t;
  const x = (v: number) => foot.x + v * t;
  const { stands } = drawn;
  const ends = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const stand of [...stands].sort((a, b) => a.x - b.x)) {
    const name = (stand.names[0] as string).replace(/(?<=\D) arbor$/i, '');
    const half = textWidth(name, 2.2) / 2 + 1;
    const row = x(stand.x) - half < (ends[0] as number) ? 1 : 0;
    if (x(stand.x) - half < (ends[row] as number)) continue;
    ends[row] = x(stand.x) + half;
    marks.push(text(x(stand.x), under - 4 - row * 3.2, 2.2, name, { align: 'middle', ink: QUIET }));
  }
  for (const beam of drawn.sheet.beams) {
    const middle = beam.x + (beam.from + beam.to) / 2;
    marks.push(text(x(middle), under - 4, 2.2, beam.arbor.name, { align: 'middle', ink: QUIET }));
  }
  // Distances between neighbours, where the way in the section is the true one.
  const until = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  stands.slice(1).forEach((b, i) => {
    const a = stands[i] as (typeof stands)[number];
    const distance = Math.hypot(a.staff.x - b.staff.x, a.staff.y - b.staff.y);
    if (Math.abs(b.x - a.x - distance) > 1e-3) return;
    const words = plain(distance);
    const half = textWidth(words, 2.5) / 2 + 0.6;
    const [from, to] = [x(a.x), x(b.x)];
    // One line lower where the number is wider than its length, or meets the one before.
    const tight = to - from < half * 2;
    const ends = tight ? [to + 5, from - 5] : [to, from];
    const wanted = tight ? 1 : 0;
    const level = (ends[1] as number) < (until[wanted] as number) - 1e-6 ? 1 - wanted : wanted;
    until[level] = ends[0] as number;
    marks.push(...sideways(from, to, under - 9, under - 14 - level * 5, words));
  });
  const solid = solidPlates(design);
  if (solid.length > 0) {
    const [low, up] = [Math.min(...solid.map((p) => p.z)), Math.max(...solid.map(top))];
    const beam = drawn.sheet.beams.length > 0;
    const at = foot.x + (beam ? cut.left : cut.right) * t;
    marks.push(...upward(foot.y + low * t, foot.y + up * t, at, at + (beam ? -7 : 7), plain(up - low)));
  }
  return { marks, scale: s, scales: good.slice(0, 6).map((f) => f.s) };
}

// ---------------------------------------------------------------- numbers beside the plan

function stacksOf(design: Design, rows: Row[], flipped: boolean): Stack[] {
  const numbers = (ids: string[]) =>
    rows.filter((r) => !r.inner && r.ids.some((id) => ids.includes(id))).map((r) => r.no);
  const stacks: Stack[] = [];
  const base = mainPlate(design);
  for (const p of design.plates) {
    // A dial shows only from its own side.
    if (p.role === 'dial' && !flipped && base && p.z < base.z) continue;
    const { shape } = p;
    const foot = shape.type === 'bridge' ? shape.points.at(-1) : undefined;
    const r = plateReach(p) * 0.94;
    const a = ((p === base ? 236 : 304) * Math.PI) / 180;
    const at: Vec2 = foot
      ? [p.x + foot.x, p.y + foot.y]
      : shape.type === 'rect'
        ? [p.x + shape.width * (p === base ? -0.47 : 0.47), p.y - shape.height * 0.46]
        : [p.x + r * Math.cos(a), p.y + r * Math.sin(a)];
    stacks.push({ numbers: numbers([p.id]), at });
  }
  for (const a of design.arbors) {
    const ids = [a.id, ...design.parts.filter((p) => p.arborId === a.id).map((p) => p.id)];
    const twin = stacks.find((s) => Math.hypot(s.at[0] - a.x, s.at[1] - a.y) < 1e-6 && !a.lying);
    if (twin) twin.numbers = [...new Set([...twin.numbers, ...numbers(ids)])];
    else stacks.push({ numbers: numbers(ids), at: [a.x, a.y] });
  }
  // Many pipes on one axis take several short rows instead of one that is wider than the paper.
  return stacks
    .filter((s) => s.numbers.length > 0)
    .flatMap(({ numbers, at }) =>
      Array.from({ length: Math.ceil(numbers.length / LONGEST) }, (_, i) => ({
        ...{ at, numbers: numbers.slice(i * LONGEST, (i + 1) * LONGEST) },
      })),
    );
}

/** Numbers in circles above and below the plan, each with a line to its place. */
function balloons(stacks: Stack[], edge: Region, limits: { left: number; right: number }): Mark[] {
  const step = BALLOON * 2;
  const wide = (s: Stack) => (s.numbers.length + 0.6) * step;
  const middle = (edge.bottom + edge.top) / 2;
  const space = limits.right - limits.left;
  const lines: Stack[][] = [];
  const used = (i: number) => (lines[i] ?? []).reduce((sum, s) => sum + wide(s), 0);
  // The outermost ones choose first, so that lines stay short.
  for (const s of [...stacks].sort((a, b) => Math.abs(b.at[1] - middle) - Math.abs(a.at[1] - middle))) {
    const prefer = s.at[1] >= middle ? 0 : 1;
    let row = [prefer, 1 - prefer].find((i) => used(i) + wide(s) <= space);
    for (let i = 2; row === undefined; i++) if (used(i) + wide(s) <= space || i > 40) row = i;
    lines[row] = [...(lines[row] ?? []), s];
  }
  const marks: Mark[] = [];
  const over: Mark[] = [];
  lines.forEach((list, i) => {
    if (!list) return;
    const above = i % 2 === 0;
    const y = (above ? edge.top : edge.bottom) + (above ? 1 : -1) * (6 + Math.floor(i / 2) * (step + 1.5));
    const sorted = [...list].sort((a, b) => a.at[0] - b.at[0]);
    const spots = sorted.map((s) => s.at[0]);
    // Those that touch move apart evenly to both sides, like people on a bench.
    const benches: { from: number; wide: number; count: number }[] = [];
    for (const s of sorted) {
      const w = wide(s);
      benches.push({ from: s.at[0] - w / 2, wide: w, count: 1 });
      for (let b = benches.at(-1), a = benches.at(-2); a && b && a.from + a.wide > b.from; ) {
        const shared = a.wide + b.wide;
        // Each keeps its weight in where the bench stands.
        a.from = (a.from * a.count + (b.from - a.wide) * b.count) / (a.count + b.count);
        a.count += b.count;
        a.wide = shared;
        benches.pop();
        [b, a] = [benches.at(-1), benches.at(-2)];
      }
    }
    let k = 0;
    let least = limits.left;
    const rest = benches.map((_, i) => benches.slice(i + 1).reduce((sum, q) => sum + q.wide, 0));
    benches.forEach((bench, i) => {
      let x = Math.max(least, Math.min(bench.from, limits.right - (rest[i] as number) - bench.wide));
      least = x + bench.wide;
      for (const end = k + bench.count; k < end; k++) {
        const w = wide(sorted[k] as Stack);
        spots[k] = x + w / 2;
        x += w;
      }
    });
    sorted.forEach((s, k) => {
      const x = spots[k] as number;
      const near = y + (above ? -BALLOON : BALLOON);
      marks.push(line('NOTES', [[x, near], s.at], FINE));
      marks.push({ type: 'circle', layer: 'NOTES', x: s.at[0], y: s.at[1], r: 0.5, fill: INK });
      s.numbers.forEach((no, j) => {
        const bx = x + (j - (s.numbers.length - 1) / 2) * step;
        over.push({ type: 'circle', layer: 'NOTES', x: bx, y, r: BALLOON, weight: FINE, fill: '#ffffff' });
        over.push(text(bx, y - 0.95, 2.6, String(no), { align: 'middle' }));
      });
    });
  });
  return [...marks, ...over];
}

// ---------------------------------------------------------------- dimensions

const arrow = (x: number, y: number, dx: number, dy: number): Mark => ({
  ...{ type: 'path', layer: 'NOTES', fill: INK },
  loops: [
    [
      [x, y],
      [x + dx * 2.6 - dy * 0.45, y + dy * 2.6 + dx * 0.45],
      [x + dx * 2.6 + dy * 0.45, y + dy * 2.6 - dx * 0.45],
    ],
  ],
});

/** A length from left to right, with its line at `y` and helping lines that start at `from`. */
function sideways(a: number, b: number, from: number, y: number, words: string): Mark[] {
  const inside = b - a > 7;
  const past = y < from ? -1.2 : 1.2;
  return [
    line(
      'NOTES',
      [
        [a, from],
        [a, y + past],
      ],
      THIN,
    ),
    line(
      'NOTES',
      [
        [b, from],
        [b, y + past],
      ],
      THIN,
    ),
    line(
      'NOTES',
      inside
        ? [
            [a, y],
            [b, y],
          ]
        : [
            [a - 5, y],
            [b + 5, y],
          ],
      THIN,
    ),
    arrow(a, y, inside ? 1 : -1, 0),
    arrow(b, y, inside ? -1 : 1, 0),
    text((a + b) / 2, y + 0.9, 2.5, words, { align: 'middle' }),
  ];
}

/** A length from bottom to top, with its line at `x` and helping lines that start at `from`. */
function upward(a: number, b: number, from: number, x: number, words: string): Mark[] {
  const inside = b - a > 7;
  const past = x < from ? -1.2 : 1.2;
  return [
    line(
      'NOTES',
      [
        [from, a],
        [x + past, a],
      ],
      THIN,
    ),
    line(
      'NOTES',
      [
        [from, b],
        [x + past, b],
      ],
      THIN,
    ),
    line(
      'NOTES',
      inside
        ? [
            [x, a],
            [x, b],
          ]
        : [
            [x, a - 5],
            [x, b + 5],
          ],
      THIN,
    ),
    arrow(x, a, 0, inside ? 1 : -1),
    arrow(x, b, 0, inside ? -1 : 1),
    text(x - 0.9, (a + b) / 2, 2.5, words, { align: 'middle', turn: 90 }),
  ];
}

// ---------------------------------------------------------------- tables

interface Slot {
  page: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}
interface Column {
  head: string;
  /** Share of the width. */
  wide: number;
  number?: boolean;
}

/** Parts list, gear data and the places of the arbors, in as many columns and sheets as they need. */
function tablesOf(
  design: Design,
  staffs: Staff[],
  rows: Row[],
  slotAt: (i: number) => Slot,
  pages: Mark[][],
  /** Height of a line, mm. */
  high: number,
  /** Starts a table in the next column when all of it fits there, but not here. */
  whole: boolean,
) {
  let index = 0;
  let slot = slotAt(0);
  let y = slot.top;
  const next = () => {
    slot = slotAt(++index);
    y = slot.top;
  };
  const table = (title: string, columns: Column[], lines: string[][]) => {
    if (lines.length === 0) return;
    const sum = columns.reduce((s, c) => s + c.wide, 0);
    let row = 0;
    const all = 6.5 + high * (1 + lines.length);
    if (whole && y < slot.top && all > y - slot.bottom && all <= slot.top - slot.bottom) next();
    while (row < lines.length) {
      const least = 6.5 + high * (1 + Math.min(3, lines.length - row));
      if (y - slot.bottom < least) next();
      const marks = pages[slot.page] as Mark[];
      const width = slot.right - slot.left;
      let edge = slot.left;
      const edges = [edge, ...columns.map((c) => (edge += (c.wide / sum) * width))];
      marks.push(
        text(slot.left + 2, y - 4.6, 2.9, row === 0 ? title : `${title}, continued`, { strong: true }),
      );
      y -= 6.5;
      const start = y;
      const count = Math.min(lines.length - row, Math.floor((y - slot.bottom) / high) - 1);
      const write = (cells: string[], strong: boolean) => {
        cells.forEach((cell, i) => {
          const column = columns[i] as Column;
          const [a, b] = [edges[i] as number, edges[i + 1] as number];
          const size = ((strong ? 2.1 : 2.35) * high) / LINE_HEIGHTS[0];
          const words = fitted(cell, size, b - a - 2);
          marks.push(
            text(column.number ? b - 1.2 : a + 1.2, y - high * 0.69, size, words, {
              ...{ align: column.number ? 'end' : 'start' },
              ...(strong ? { ink: QUIET } : {}),
            }),
          );
        });
        y -= high;
        marks.push(
          line(
            'NOTES',
            [
              [slot.left, y],
              [slot.right, y],
            ],
            strong ? 0.35 : THIN,
          ),
        );
      };
      write(
        columns.map((c) => c.head),
        true,
      );
      for (const cells of lines.slice(row, row + count)) write(cells, false);
      marks.push(
        line(
          'NOTES',
          [
            [slot.left, start],
            [slot.right, start],
          ],
          0.35,
        ),
      );
      for (const e of edges.slice(1, -1))
        marks.push(
          line(
            'NOTES',
            [
              [e, start],
              [e, y],
            ],
            THIN,
          ),
        );
      for (const e of [slot.left, slot.right])
        marks.push(
          line(
            'NOTES',
            [
              [e, start],
              [e, y],
            ],
            THIN,
          ),
        );
      row += count;
      y -= 2.5;
    }
  };

  table(
    'Parts',
    [
      ...[
        { head: 'No.', wide: 9, number: true },
        { head: 'Count', wide: 12, number: true },
      ],
      ...[
        { head: 'Name', wide: 52 },
        { head: 'Kind', wide: 32 },
        { head: 'Material', wide: 28 },
      ],
      ...[
        { head: 'Size', wide: 38 },
        { head: 'Mass, g', wide: 15, number: true },
      ],
    ],
    rows.map((r) => [
      ...[String(r.no), String(r.count), r.name, r.what, r.material, r.size],
      r.mass === null ? '' : String(Number(r.mass.toPrecision(3))),
    ]),
  );
  table(
    'Gears',
    [
      ...[
        { head: 'No.', wide: 9, number: true },
        { head: 'Name', wide: 40 },
      ],
      ...[
        { head: 'Kind', wide: 24 },
        { head: 'Teeth', wide: 11, number: true },
      ],
      ...[
        { head: 'Module', wide: 14, number: true },
        { head: 'Pitch Ø', wide: 17, number: true },
      ],
      ...[
        { head: 'Outside Ø', wide: 18, number: true },
        { head: 'Width', wide: 13, number: true },
      ],
      { head: 'Tooth shape', wide: 35 },
    ],
    rows
      .filter((r) => r.module !== undefined)
      .map((r) => {
        const gear = r.inner ? undefined : design.parts.filter(isGear).find((g) => r.ids.includes(g.id));
        const shape = gear?.profile === 'watch' || r.inner ? 'Watch' : 'Involute 20°';
        const slant = r.helix ? `, ${Math.abs(r.helix)}° ${r.helix > 0 ? 'right' : 'left'}` : '';
        return [
          ...[String(r.no), r.name, r.what, String(r.teeth), plain(r.module ?? 0)],
          ...[r.pitch, r.outside, r.width].map((v) => (v ?? 0).toFixed(2)),
          gear?.type === 'worm' ? 'Screw' : `${shape}${slant}`,
        ];
      }),
  );
  const zero = mainPlate(design) ?? { x: 0, y: 0 };
  table(
    'Arbors, counted from the middle of the main plate',
    [
      ...[
        { head: 'No.', wide: 9, number: true },
        { head: 'Name', wide: 50 },
      ],
      ...[
        { head: 'X', wide: 20, number: true },
        { head: 'Y', wide: 20, number: true },
      ],
      ...[
        { head: 'Ø', wide: 14, number: true },
        { head: 'From', wide: 16, number: true },
      ],
      ...[
        { head: 'To', wide: 16, number: true },
        { head: 'Turns in', wide: 40 },
      ],
    ],
    design.arbors.map((a) => {
      const staff = staffs.find((s) => s.id === a.id);
      const two = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
      const no = rows.find((r) => r.ids.includes(a.id))?.no ?? '';
      const held = staff?.bearings.map((b) => b.name).join(', ');
      return [
        ...[String(no), a.name, two(a.x - zero.x), two(a.y - zero.y), plain(a.diameter)],
        ...(staff ? [two(staff.from), two(staff.to)] : ['', '']),
        a.lying ? `Lies flat, ${plain(a.lying.angle)}°, height ${plain(a.lying.z)}` : held || '',
      ];
    }),
  );
}

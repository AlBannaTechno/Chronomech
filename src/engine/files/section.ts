import { type Design, halfHeight, type Part, reach, wormRadius } from '../design';
import { rangeOf, type Staff, top } from '../frame';
import { PINION, pitchRadius, type Vec2 } from '../gear';
import { wallCuts } from '../housing';
import { gearOf } from '../parts/inner';
import type { Train } from '../train';
import { type Column, heightsOf, type Unfolded, unfold, widthOf } from '../unfold';
import { line, type Mark } from './drawing';
import type { Pen } from './plan';

export interface SectionDrawing {
  marks: Mark[];
  sheet: Unfolded;
  low: number;
  high: number;
  /** Arbors from left to right, those in line taken together. */
  stands: { x: number; names: string[]; staff: Staff }[];
}

/** The section along the train: x is the way from arbor to arbor, y the height, both in millimetres. */
export function sectionMarks(
  design: Design,
  train: Train,
  staffs: Staff[],
  pen: Pen,
  hatch: number,
): SectionDrawing {
  const { weight } = pen;
  const sheet = unfold(design, train, staffs, false);
  const range = rangeOf(design);
  const marks: Mark[] = [];
  const rect = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  const box = (layer: Mark['layer'], loop: Vec2[], fill: string, thick = 1): void => {
    marks.push({ type: 'path', layer, loops: [loop], weight: weight * thick, fill });
  };

  for (const { plate, from, to, holes } of sheet.bands) {
    const layer = plate.role === 'bridge' ? 'BRIDGES' : plate.role === 'dial' ? 'DIAL' : 'PLATES';
    // The cut stops at both sides of every arbor that passes.
    const edges = holes
      .map((h) => [h.x - h.staff.diameter / 2, h.x + h.staff.diameter / 2] as const)
      .sort((a, b) => a[0] - b[0]);
    let start = from;
    for (const [a, b] of [...edges, [to, to] as const]) {
      if (a > start) {
        box(layer, rect(start, a, plate.z, top(plate)), '#fdfaf5', 1.4);
        if (plate.role !== 'dial') marks.push(hatched(start, a, plate.z, top(plate), hatch, weight * 0.6));
      }
      start = Math.max(start, b);
    }
  }

  for (const { from, to, low, high } of wallCuts(design, sheet.bands)) {
    box('PLATES', rect(from, to, low, high), '#fdfaf5', 1.4);
    marks.push(hatched(from, to, low, high, hatch, weight * 0.6));
  }

  const stands: SectionDrawing['stands'] = [];
  for (const column of sheet.columns) {
    const { staff, x } = column;
    const r = staff.diameter / 2;
    box('ARBORS', rect(x - r, x + r, staff.from, staff.to), '#f1efeb');
    for (const part of column.parts) partSide(part, column);
    for (const { cog } of column.inner) partSide({ ...gearOf(cog), at: cog.at }, column);
    if (column.pin) continue;
    const stand = stands.find((s) => Math.abs(s.x - x) < 1e-6);
    if (stand) stand.names.push(staff.name);
    else stands.push({ x, names: [staff.name], staff });
  }
  for (const { arbor, x, from, to, parts } of sheet.beams) {
    const z = arbor.lying?.z ?? 0;
    const r = arbor.diameter / 2;
    box('ARBORS', rect(x + from, x + to, z - r, z + r), '#f1efeb');
    for (const p of parts) {
      const half = p.kind === 'brake' && !p.type ? 3 * (p.size ?? 1) : halfHeight(p);
      const wide = reach(p);
      box(
        p.kind === 'gear' ? 'GEARS' : 'PARTS',
        rect(x + p.at - half, x + p.at + half, z - wide, z + wide),
        '#ffffff',
      );
    }
    marks.push(
      line(
        'CENTRE',
        [
          [x + from - r * 2, z],
          [x + to + r * 2, z],
        ],
        weight * 0.7,
        chain(weight),
      ),
    );
  }
  const over = (range.high - range.low) * 0.03;
  for (const { x, staff } of stands)
    marks.push(
      line(
        'CENTRE',
        [
          [x, Math.min(range.low, staff.from) - over],
          [x, Math.max(range.high, staff.to) + over],
        ],
        weight * 0.7,
        chain(weight),
      ),
    );
  return { marks, sheet, ...range, stands };

  function partSide(part: Part, column: Column) {
    const { x, staff } = column;
    const { low, high } = heightsOf(part);
    if (part.kind === 'hand') {
      marks.push(
        line(
          'PARTS',
          [
            [x - part.length * 0.16, part.at],
            [x + part.length, part.at],
          ],
          weight * 1.6,
        ),
      );
      return;
    }
    if (part.kind === 'escapement' && staff.id.endsWith('/balance')) {
      const [r, half] = [part.balanceRadius, 0.08 * part.balanceRadius];
      box('PARTS', rect(x - r, x + r, part.balanceAt - half * 0.4, part.balanceAt + half * 0.4), '#ffffff');
      for (const side of [-1, 1])
        box(
          'PARTS',
          rect(x + side * r, x + side * r * 0.88, part.balanceAt - half, part.balanceAt + half),
          '#ffffff',
        );
      return;
    }
    const wide = part.kind === 'gear' && part.type === 'worm' ? wormRadius(part) : widthOf(part, staff);
    const half = part.kind === 'brake' && !part.type ? 2 * (part.size ?? 1) : (high - low) / 2;
    box(
      part.kind === 'gear' ? 'GEARS' : 'PARTS',
      rect(x - wide, x + wide, part.at - half, part.at + half),
      '#ffffff',
    );
    if (part.kind !== 'gear') return;
    const m = part.module;
    const deep = part.type === 'internal' ? 4 : part.profile === 'watch' && part.teeth <= PINION ? 2.4 : 2.2;
    const pitch = pitchRadius(part);
    for (const side of [-1, 1]) {
      const root = x + side * (wide - deep * m);
      marks.push(
        line(
          'GEARS',
          [
            [root, low],
            [root, high],
          ],
          weight * 0.7,
        ),
      );
      const beyond = Math.min((high - low) * 0.25, m * 2);
      marks.push(
        line(
          'PITCH',
          [
            [x + side * pitch, low - beyond],
            [x + side * pitch, high + beyond],
          ],
          weight * 0.7,
          chain(weight),
        ),
      );
    }
  }
}

const chain = (weight: number) => [weight * 40, weight * 12, weight * 8, weight * 12];

/** Lines at 45° inside a rectangle, which mark metal that is cut through. */
export function hatched(x0: number, x1: number, y0: number, y1: number, gap: number, weight: number): Mark {
  const loops: Vec2[][] = [];
  const high = y1 - y0;
  // On lines of one shared pattern, so that the pieces of a plate match.
  const step = gap * Math.SQRT2;
  for (let c = Math.ceil((x0 - y1) / step) * step; c < x1 - y0; c += step) {
    const a = Math.max(x0, c + y0);
    const b = Math.min(x1, c + y0 + high);
    if (b - a > 1e-9)
      loops.push([
        [a, a - c],
        [b, b - c],
      ]);
  }
  return { type: 'path', layer: 'PLATES', loops, open: true, weight, ink: '#a08a6f' };
}

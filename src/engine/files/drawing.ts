import type { Vec2 } from '../gear';

/**
 * A technical drawing as plain data: lines, areas and words in millimetres, with y pointing up. The same marks
 * are written out as SVG, DXF or PDF, so all three always agree.
 */
export type Layer =
  'PLATES' | 'BRIDGES' | 'DIAL' | 'GEARS' | 'PITCH' | 'ARBORS' | 'PARTS' | 'CENTRE' | 'NOTES';

interface Ink {
  layer: Layer;
  /** Thickness of the line, mm. Left out, there is no line. */
  weight?: number | undefined;
  ink?: string;
  /** Lengths of dashes and gaps, mm. */
  dash?: number[] | undefined;
  fill?: string | undefined;
}
export type Mark =
  | (Ink & { type: 'path'; loops: Vec2[][]; open?: boolean })
  | (Ink & { type: 'circle'; x: number; y: number; r: number })
  | {
      type: 'text';
      layer: Layer;
      x: number;
      y: number;
      /** Height of the letters with their line, mm. */
      size: number;
      text: string;
      align?: 'start' | 'middle' | 'end';
      /** Degrees, anticlockwise. */
      turn?: number;
      strong?: boolean;
      ink?: string;
    };

export const INK = '#2e2620';
export const QUIET = '#5f5146';

export interface Place {
  x: number;
  y: number;
  scale: number;
  /** Turns left and right around, for the other side of a movement. */
  mirror?: boolean;
}

/** Puts a drawing on a sheet. Its lines keep their thickness and its words their size. */
export function placed(marks: Mark[], { x, y, scale, mirror }: Place): Mark[] {
  const side = mirror ? -scale : scale;
  return marks.map((m): Mark => {
    if (m.type === 'path')
      return { ...m, loops: m.loops.map((l) => l.map(([px, py]): Vec2 => [x + px * side, y + py * scale])) };
    const at = { x: x + m.x * side, y: y + m.y * scale };
    return m.type === 'circle' ? { ...m, ...at, r: m.r * scale } : { ...m, ...at };
  });
}

/** Turns and moves an outline. */
export const set = (points: Vec2[], x: number, y: number, turn = 0): Vec2[] => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return points.map(([px, py]) => [x + px * c - py * s, y + px * s + py * c]);
};

export const line = (layer: Layer, points: Vec2[], weight: number, dash?: number[]): Mark => ({
  ...{ type: 'path', layer, loops: [points], open: true, weight, dash },
});

const escaped = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const n = (v: number) => String(Number(v.toFixed(4)) || 0);

/** The marks as the inside of an SVG with y pointing down. */
export function svgBody(marks: Mark[]): string {
  return marks
    .map((m) => {
      if (m.type === 'text') {
        const turn = m.turn ? ` transform="rotate(${n(-m.turn)} ${n(m.x)} ${n(-m.y)})"` : '';
        const anchor = m.align && m.align !== 'start' ? ` text-anchor="${m.align}"` : '';
        // As a style, because the page has rules of its own for words in drawings.
        const style = `font-size:${n(m.size)}px;font-weight:${m.strong ? 500 : 400};fill:${m.ink ?? INK}`;
        return `<text x="${n(m.x)}" y="${n(-m.y)}"${anchor}${turn} style="${style}">${escaped(m.text)}</text>`;
      }
      const look = [
        `fill="${m.fill ?? 'none'}"`,
        m.weight ? `stroke="${m.ink ?? INK}" stroke-width="${n(m.weight)}"` : '',
        m.weight && m.dash ? `stroke-dasharray="${m.dash.map(n).join(' ')}"` : '',
      ]
        .filter(Boolean)
        .join(' ');
      if (m.type === 'circle') return `<circle cx="${n(m.x)}" cy="${n(-m.y)}" r="${n(m.r)}" ${look}/>`;
      const d = m.loops
        .map((l) => `M${l.map(([x, y]) => `${n(x)} ${n(-y)}`).join('L')}${m.open ? '' : 'Z'}`)
        .join('');
      return `<path d="${d}" fill-rule="evenodd" ${look}/>`;
    })
    .join('\n');
}

export interface Box {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export function extentOf(marks: Mark[]): Box {
  const box = { left: 1 / 0, right: -1 / 0, bottom: 1 / 0, top: -1 / 0 };
  const take = (x: number, y: number, r = 0) => {
    box.left = Math.min(box.left, x - r);
    box.right = Math.max(box.right, x + r);
    box.bottom = Math.min(box.bottom, y - r);
    box.top = Math.max(box.top, y + r);
  };
  for (const m of marks)
    if (m.type === 'path') for (const l of m.loops) for (const [x, y] of l) take(x, y);
    else take(m.x, m.y, m.type === 'circle' ? m.r : 0);
  return Number.isFinite(box.left) ? box : { left: 0, right: 1, bottom: 0, top: 1 };
}

/** A drawing on its own, at its real size. */
export function toSvg(marks: Mark[], title: string): string {
  const box = extentOf(marks);
  const pad = Math.max(box.right - box.left, box.top - box.bottom) * 0.03;
  const [w, h] = [box.right - box.left + 2 * pad, box.top - box.bottom + 2 * pad];
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}mm" height="${n(h)}mm" viewBox="${n(box.left - pad)} ${n(-box.top - pad)} ${n(w)} ${n(h)}" stroke-linejoin="round" font-family="sans-serif">
<title>${escaped(title)}</title>
${svgBody(marks)}
</svg>
`;
}

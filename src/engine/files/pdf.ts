import { INK, type Mark } from './drawing';

/** Widths of the letters from space to tilde in Helvetica, in thousandths of the size. */
const WIDTHS = [
  ...[278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556],
  ...[556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778],
  ...[722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278],
  ...[278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556],
  ...[556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
];
const WIDE: Record<string, number> = { Ø: 778, '×': 584, '°': 400, '±': 584, '·': 278, '–': 556, '…': 1000 };

/** Length of a text in Helvetica, mm. */
export const textWidth = (text: string, size: number) =>
  ([...text].reduce((w, c) => w + (WIDTHS[c.charCodeAt(0) - 32] ?? WIDE[c] ?? 600), 0) * size) / 1000;

/** Cuts a text so that it fits, with dots where something is missing. */
export function fitted(text: string, size: number, width: number): string {
  if (textWidth(text, size) <= width) return text;
  let cut = text;
  while (cut && textWidth(`${cut}…`, size) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** Letters that the standard fonts of a PDF have beyond Latin-1. */
const EXTRA: Record<string, number> = {
  '–': 0x96,
  '—': 0x97,
  '…': 0x85,
  '’': 0x92,
  '‘': 0x91,
  '−': 0x2d,
  '€': 0x80,
};
const code = (c: string) => EXTRA[c] ?? (c.charCodeAt(0) < 256 && c.length === 1 ? c.charCodeAt(0) : null);

/** A word in a script that the standard fonts do not have, as black and white dots, packed row by row. */
export interface Dots {
  width: number;
  height: number;
  /** Dots for each mm, and how far the foot of the letters is from the lower edge, mm. */
  fine: number;
  foot: number;
  rows: Uint8Array;
}

export interface Page {
  width: number;
  height: number;
  marks: Mark[];
}

const PT = 72 / 25.4;
const n = (v: number) => String(Number(v.toFixed(3)) || 0);
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => n(Number.parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');

/** Writes sheets as a PDF with real lines and real text, at their exact size. */
export function toPdf(
  pages: Page[],
  title: string,
  draw?: (text: string, size: number) => Dots | null,
): string {
  const objects: string[] = [];
  const put = (body: string) => objects.push(body);
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
  put('<< /Type /Catalog /Pages 2 0 R >>');
  put(`<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
  for (const font of ['Helvetica', 'Helvetica-Bold'])
    put(`<< /Type /Font /Subtype /Type1 /BaseFont /${font} /Encoding /WinAnsiEncoding >>`);
  for (const page of pages) {
    const content = contentOf(page.marks, draw);
    put(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(page.width * PT)} ${n(page.height * PT)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objects.length + 2} 0 R >>`,
    );
    put(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  }
  put(`<< /Title (${literal(title)}) /Producer (Chronomech) >>`);
  // Every byte is one character here, so positions in the text are positions in the file.
  let file = '%PDF-1.4\n';
  const starts = objects.map((body, i) => {
    const start = file.length;
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return start;
  });
  const at = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const s of starts) file += `${String(s).padStart(10, '0')} 00000 n \n`;
  return `${file}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${at}\n%%EOF\n`;
}

/** Text between brackets. Letters outside plain ASCII are written as octal numbers. */
const literal = (text: string) =>
  [...text]
    .map((c) => {
      const v = code(c) ?? 0x3f;
      const plain = v >= 32 && v < 127 && !'()\\'.includes(c);
      return plain ? String.fromCharCode(v) : `\\${v.toString(8).padStart(3, '0')}`;
    })
    .join('');

function contentOf(marks: Mark[], draw?: (text: string, size: number) => Dots | null): string {
  // From here on, one unit is one millimetre.
  const out = [`${PT.toFixed(6)} 0 0 ${PT.toFixed(6)} 0 0 cm 1 j`];
  for (const m of marks) {
    if (m.type === 'text') {
      out.push(textOf(m, draw));
      continue;
    }
    const line = m.weight
      ? `${rgb(m.ink ?? INK)} RG ${n(m.weight)} w [${(m.dash ?? []).map(n).join(' ')}] 0 d`
      : '';
    const fill = m.fill ? `${rgb(m.fill)} rg` : '';
    const shape =
      m.type === 'circle'
        ? round(m.x, m.y, m.r)
        : m.loops
            .map(
              (l) =>
                l.map(([x, y], i) => `${n(x)} ${n(y)} ${i === 0 ? 'm' : 'l'}`).join(' ') +
                (m.open ? '' : ' h'),
            )
            .join(' ');
    out.push(`${line} ${fill} ${shape} ${fill && line ? 'B*' : fill ? 'f*' : line ? 'S' : 'n'}`);
  }
  return out.join('\n');
}

function round(x: number, y: number, r: number): string {
  const k = r * 0.5522848;
  const to = (...v: number[]) => `${v.map(n).join(' ')} c`;
  return [
    `${n(x + r)} ${n(y)} m`,
    to(x + r, y + k, x + k, y + r, x, y + r),
    to(x - k, y + r, x - r, y + k, x - r, y),
    to(x - r, y - k, x - k, y - r, x, y - r),
    to(x + k, y - r, x + r, y - k, x + r, y),
    'h',
  ].join(' ');
}

function textOf(
  m: Extract<Mark, { type: 'text' }>,
  draw?: (text: string, size: number) => Dots | null,
): string {
  const a = ((m.turn ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const share = { start: 0, middle: 0.5, end: 1 }[m.align ?? 'start'];
  const colour = `${rgb(m.ink ?? INK)} rg`;
  const known = [...m.text].every((ch) => code(ch) !== null);
  const dots = known ? null : draw?.(m.text, m.size);
  if (dots) {
    const [w, h] = [dots.width / dots.fine, dots.height / dots.fine];
    const [dx, dy] = [-w * share, -dots.foot];
    const place = [w * c, w * s, -h * s, h * c, m.x + dx * c - dy * s, m.y + dx * s + dy * c]
      .map(n)
      .join(' ');
    const hex = [...dots.rows].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `q ${colour} ${place} cm BI /IM true /W ${dots.width} /H ${dots.height} /BPC 1 /D [1 0] /F /AHx ID ${hex}> EI Q`;
  }
  const back = textWidth(m.text, m.size) * (m.strong ? 1.06 : 1) * share;
  const place = [c, s, -s, c, m.x - back * c, m.y - back * s].map((v) => Number(v.toFixed(5))).join(' ');
  return `BT ${colour} /${m.strong ? 'F2' : 'F1'} ${n(m.size)} Tf ${place} Tm (${literal(m.text)}) Tj ET`;
}

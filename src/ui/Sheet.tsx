import { useMemo, useState } from 'react';
import { svgBody } from '../engine/files/drawing';
import { fileName } from '../engine/files/file';
import { type Dots, toPdf } from '../engine/files/pdf';
import { PAPER, type Paper, scaleName, sheetsOf } from '../engine/files/sheet';
import { analyse } from '../state/analysis';
import { deliver, tell } from '../state/files';
import { useStore } from '../state/store';
import { FileFrame } from './FileFrame';

/** Dots for each mm of a word that is put into a PDF as a picture: 600 for each inch. */
const FINE = 600 / 25.4;

/** Draws a word in a script that the standard letters of a PDF do not have. */
function dotsOf(text: string, size: number): Dots | null {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  const font = `${size * FINE}px "Hanken Grotesk Variable", system-ui, sans-serif`;
  context.font = font;
  const width = Math.ceil(context.measureText(text).width) + 2;
  const height = Math.ceil(size * FINE * 1.7);
  const foot = Math.round(size * FINE * 0.5);
  if (width > 8000) return null;
  Object.assign(canvas, { width, height });
  context.font = font;
  context.fillText(text, 1, height - foot);
  const { data } = context.getImageData(0, 0, width, height);
  const wide = Math.ceil(width / 8);
  const rows = new Uint8Array(wide * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if ((data[(y * width + x) * 4 + 3] as number) > 127) {
        const at = y * wide + (x >> 3);
        rows[at] = (rows[at] as number) | (128 >> (x & 7));
      }
  return { width, height, fine: FINE, foot: foot / FINE, rows };
}

/** The day in the form that engineers all over the world read the same way. */
const today = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v) => String(v).padStart(2, '0')).join('-');
};

/** The drawing on paper, with what there is to choose about it. */
export function Sheet() {
  const { design, flipped: other } = useStore();
  const [paper, setPaper] = useState<Paper>('A3');
  const [wish, setWish] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(other);
  const { pages, scale, scales } = useMemo(() => {
    const { train, staffs } = analyse(design);
    return sheetsOf(design, train, staffs, { paper, scale: wish ?? undefined, date: today(), flipped });
  }, [design, paper, wish, flipped]);
  const { width, height } = PAPER[paper];
  const empty = design.plates.length + design.arbors.length === 0;
  const sides = {
    watch: ['Bridge side', 'Dial side'],
    clock: ['Front', 'Back'],
    machine: ['From above', 'From below'],
    large: ['From above', 'From below'],
  }[design.kind];

  const save = () =>
    void deliver(`${fileName(design.name)}.pdf`, toPdf(pages, design.name, dotsOf), 'application/pdf');
  const print = () => {
    // A page inside another one may not open the print window, and does not say so.
    let opened = false;
    const seen = () => {
      opened = true;
    };
    window.addEventListener('beforeprint', seen);
    window.print();
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', seen);
      if (!opened) tell('This page may not print by itself. Save the PDF and print that.', true);
    }, 1000);
  };

  return (
    <FileFrame
      title="Drawing sheet"
      tools={
        <>
          <label>
            Paper
            <select value={paper} onChange={(e) => setPaper(e.target.value as Paper)}>
              <option value="A3">A3</option>
              <option value="A4">A4</option>
            </select>
          </label>
          <label>
            Scale
            <select
              value={wish !== null && scales.includes(wish) ? wish : ''}
              onChange={(e) => setWish(e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">{wish === null ? `Fitting, ${scaleName(scale)}` : 'Fitting'}</option>
              {scales.map((s) => (
                <option key={s} value={s}>
                  {scaleName(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Seen from
            <select value={flipped ? 1 : 0} onChange={(e) => setFlipped(e.target.value === '1')}>
              {sides.map((s, i) => (
                <option key={s} value={i}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="act" disabled={empty} onClick={print}>
            Print
          </button>
          <button type="button" className="main" disabled={empty} onClick={save}>
            Save as PDF
          </button>
        </>
      }
    >
      <style>{`@page { size: ${width}mm ${height}mm; margin: 0 }`}</style>
      <div className="desk scroll">
        {empty && <p className="none">There is nothing to draw yet. Start with a plate or an arbor.</p>}
        {(empty ? [] : pages).map((page, i) => (
          <svg
            key={i}
            className="sheet"
            viewBox={`0 ${-height} ${width} ${height}`}
            style={{ '--wide': `${width}mm` } as React.CSSProperties}
            strokeLinejoin="round"
            role="img"
            aria-label={`Sheet ${i + 1} of ${pages.length}`}
            // The words in it are escaped where the marks are written.
            dangerouslySetInnerHTML={{ __html: svgBody(page.marks) }}
          />
        ))}
      </div>
    </FileFrame>
  );
}

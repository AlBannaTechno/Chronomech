import { extentOf, type Layer, type Mark } from './drawing';

/** Colour numbers of AutoCAD, and the line type of each layer. */
const LAYERS: Record<Layer, { colour: number; dashed?: boolean }> = {
  PLATES: { colour: 7 },
  BRIDGES: { colour: 3 },
  DIAL: { colour: 8 },
  GEARS: { colour: 5 },
  PITCH: { colour: 1, dashed: true },
  ARBORS: { colour: 4 },
  PARTS: { colour: 6 },
  CENTRE: { colour: 1, dashed: true },
  NOTES: { colour: 7 },
};

/**
 * Writes a drawing as DXF release 12, the version that every CAD and laser cutting program reads. One unit is
 * one millimetre.
 */
export function toDxf(marks: Mark[]): string {
  const out: string[] = [];
  const put = (...pairs: (string | number)[]) => {
    for (let i = 0; i < pairs.length; i += 2) {
      const value = pairs[i + 1] as string | number;
      out.push(String(pairs[i]).padStart(3), String(value));
    }
  };
  const mm = (v: number) => (Number(v.toFixed(6)) || 0).toFixed(6);
  const box = extentOf(marks);
  // A dash-dot pattern of a length that shows at the size of the drawing.
  const unit = Math.max(box.right - box.left, box.top - box.bottom) / 100;

  put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009');
  put(9, '$EXTMIN', 10, mm(box.left), 20, mm(box.bottom), 30, mm(0));
  put(9, '$EXTMAX', 10, mm(box.right), 20, mm(box.top), 30, mm(0));
  put(0, 'ENDSEC', 0, 'SECTION', 2, 'TABLES');
  put(0, 'TABLE', 2, 'LTYPE', 70, 2);
  put(0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, mm(0));
  put(0, 'LTYPE', 2, 'CENTER', 70, 0, 3, 'Centre line', 72, 65, 73, 4, 40, mm(unit * 5));
  for (const dash of [3, -0.75, 0.5, -0.75]) put(49, mm(dash * unit));
  put(0, 'ENDTAB');
  const used = (Object.keys(LAYERS) as Layer[]).filter((l) => marks.some((m) => m.layer === l));
  put(0, 'TABLE', 2, 'LAYER', 70, used.length);
  for (const layer of used)
    put(
      ...[0, 'LAYER', 2, layer, 70, 0, 62, LAYERS[layer].colour],
      ...[6, LAYERS[layer].dashed ? 'CENTER' : 'CONTINUOUS'],
    );
  put(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  for (const m of marks) {
    if (m.type === 'circle') put(0, 'CIRCLE', 8, m.layer, 10, mm(m.x), 20, mm(m.y), 30, mm(0), 40, mm(m.r));
    else if (m.type === 'text')
      put(
        ...[0, 'TEXT', 8, m.layer, 10, mm(m.x), 20, mm(m.y), 30, mm(0), 40, mm(m.size)],
        // Release 12 knows only plain letters.
        ...[1, m.text.replace(/[^\x20-\x7e]/g, '?')],
      );
    else
      for (const loop of m.loops) {
        const [a, b] = loop;
        if (m.open && loop.length === 2 && a && b) {
          put(
            0,
            'LINE',
            8,
            m.layer,
            10,
            mm(a[0]),
            20,
            mm(a[1]),
            30,
            mm(0),
            11,
            mm(b[0]),
            21,
            mm(b[1]),
            31,
            mm(0),
          );
          continue;
        }
        put(0, 'POLYLINE', 8, m.layer, 66, 1, 10, mm(0), 20, mm(0), 30, mm(0), 70, m.open ? 0 : 1);
        for (const [x, y] of loop) put(0, 'VERTEX', 8, m.layer, 10, mm(x), 20, mm(y), 30, mm(0));
        put(0, 'SEQEND', 8, m.layer);
      }
  }
  put(0, 'ENDSEC', 0, 'EOF');
  return `${out.join('\r\n')}\r\n`;
}

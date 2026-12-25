import { memo } from 'react';
import type { Design } from '../engine/design';
import { boundsOf, top } from '../engine/frame';
import { LyingInk, PartInk, PlateInk } from './ink';

/** A small plan of a design, for the start screen. Bridges are left out, because they cover the wheels. */
export const Sketch = memo(function Sketch({ design }: { design: Design }) {
  const b = boundsOf(design) ?? { left: -1, right: 1, bottom: -1, top: 1 };
  const [w, h] = [b.right - b.left, b.top - b.bottom];
  const plates = design.plates.filter((p) => p.role === 'plate').sort((p, q) => top(p) - top(q));
  const parts = [...design.parts].filter((p) => p.kind !== 'hand').sort((p, q) => p.at - q.at);
  return (
    <svg
      className="sketch"
      viewBox={`${b.left - w * 0.04} ${-b.top - h * 0.04} ${w * 1.08} ${h * 1.08}`}
      aria-hidden="true"
    >
      <g className="ink" transform="scale(1 -1)">
        {plates.slice(0, 1).map((p) => (
          <g key={p.id} className="plate" fillOpacity={0.4}>
            <PlateInk plate={p} />
          </g>
        ))}
        {parts.map((p) => (
          <PartInk key={p.id} design={design} part={p} />
        ))}
        {design.arbors.map((a) => a.lying && <LyingInk key={a.id} design={design} arbor={a} />)}
      </g>
    </svg>
  );
});

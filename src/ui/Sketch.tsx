import { memo } from 'react';
import { standOf, wholeBounds } from '../engine/base';
import { caseOf, hasCrown } from '../engine/case';
import { arborOf, type Design, type Part, reach } from '../engine/design';
import { mainPlate, rangeOf, top } from '../engine/frame';
import { BaseInk, CaseInk, LyingInk, PartInk, PlateInk, RailInk } from './ink';
import { drawingOf } from './parts';
import { FILL } from './parts/paint';

/** A small plan of a design, for the start screen. Bridges are left out, because they cover the wheels. */
export const Sketch = memo(function Sketch({ design }: { design: Design }) {
  const mill = design.parts.find(
    (p) => (p.kind === 'sails' || p.kind === 'waterwheel') && arborOf(design, p.arborId).lying,
  );
  if (mill) return <Front design={design} part={mill} />;
  const [stand, shell] = [standOf(design), caseOf(design)];
  const b = wholeBounds(design) ?? { left: -1, right: 1, bottom: -1, top: 1 };
  const [w, h] = [b.right - b.left, b.top - b.bottom];
  const plates = design.plates.filter((p) => p.role === 'plate').sort((p, q) => top(p) - top(q));
  const parts = [...design.parts].filter((p) => p.kind !== 'hand').sort((p, q) => p.at - q.at);
  return (
    <svg viewBox={`${b.left - w * 0.04} ${-b.top - h * 0.04} ${w * 1.08} ${h * 1.08}`} aria-hidden="true">
      <g className="ink" transform="scale(1 -1)">
        {stand && (
          <g className="plate" fillOpacity={0.6}>
            <BaseInk stand={stand} />
          </g>
        )}
        <g className="plate" fillOpacity={0.6}>
          <RailInk design={design} />
        </g>
        {shell && (
          <g className="plate" fillOpacity={0.6}>
            <CaseInk shell={shell} crowned={hasCrown(design)} />
          </g>
        )}
        {plates.slice(0, 1).map((p) => (
          <g key={p.id} className="plate" fillOpacity={0.4}>
            <PlateInk plate={p} design={design} />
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

/** A mill seen from its wheel or sails, with the floors behind them on their stone foot. */
function Front({ design, part }: { design: Design; part: Part }) {
  const arbor = arborOf(design, part.arborId);
  const [z, r] = [arbor.lying?.z ?? 0, reach(part)];
  const turn = ((arbor.lying?.angle ?? 0) * Math.PI) / 180;
  const across = (x: number, y: number) => (x - arbor.x) * -Math.sin(turn) + (y - arbor.y) * Math.cos(turn);
  const floors = design.plates.flatMap((p) => {
    if (p.shape.type === 'bridge') return [];
    const half =
      p.shape.type === 'round'
        ? p.shape.radius
        : (Math.abs(p.shape.width * Math.sin(turn)) + Math.abs(p.shape.height * Math.cos(turn))) / 2;
    return [{ id: p.id, x: across(p.x, p.y), half, low: p.z, high: top(p) }];
  });
  const { low, high } = rangeOf(design);
  const base = floors.find((f) => f.id === mainPlate(design)?.id);
  const roof = Math.max(...floors.map((f) => f.high));
  const wide = Math.max(r, ...floors.map((f) => Math.abs(f.x) + f.half)) * 1.05;
  return (
    <svg
      className="sketch"
      viewBox={`${-wide} ${-high - r * 0.05} ${2 * wide} ${high - low + r * 0.1}`}
      aria-hidden="true"
    >
      <g className="ink" transform="scale(1 -1)">
        {base && (
          <>
            <path
              d={`M${base.x - base.half * 1.08} ${low}L${base.x - base.half} ${base.low}H${base.x + base.half}L${base.x + base.half * 1.08} ${low}Z`}
              fill="#e6ddcf"
            />
            {[-1, 1].map((side) => (
              <rect
                key={side}
                {...{ x: base.x + side * base.half * 0.84 - base.half * 0.05, y: base.high }}
                {...{ width: base.half * 0.1, height: roof - base.high }}
                fill={FILL.oak}
              />
            ))}
          </>
        )}
        {floors.map((f) => (
          <rect
            key={f.id}
            {...{ x: f.x - f.half, y: f.low, width: 2 * f.half, height: f.high - f.low }}
            fill={FILL.oak}
          />
        ))}
        <g transform={`translate(0 ${z})`}>{drawingOf(part).plan({ part, design })}</g>
      </g>
    </svg>
  );
}

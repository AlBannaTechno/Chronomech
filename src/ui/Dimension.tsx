import type { Point } from '../engine/design';

/** A length as it is written on a drawing: two decimals, three below a tenth. */
export const millimetres = (v: number) =>
  `${v.toFixed(Math.abs(v) < 0.1 && v !== 0 ? 3 : Math.abs(v) >= 100 ? 1 : 2)} mm`;

/** A line with an arrow at each end and its length beside it. */
export function Dimension({ a, b, text, fault }: { a: Point; b: Point; text: string; fault?: boolean }) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d < 2) return null;
  const [ux, uy] = [(b.x - a.x) / d, (b.y - a.y) / d];
  const arrow = (p: Point, way: 1 | -1) => {
    const [bx, by] = [p.x + ux * 9 * way, p.y + uy * 9 * way];
    return `M${p.x} ${p.y}L${bx - uy * 3} ${by + ux * 3}L${bx + uy * 3} ${by - ux * 3}Z`;
  };
  // The text stands upright beside the middle of the line, on the side with more room above it.
  const side = Math.abs(ux) > Math.abs(uy) ? { x: 0, y: -13 } : { x: 12, y: 4 };
  const at = { x: (a.x + b.x) / 2 + side.x, y: (a.y + b.y) / 2 + side.y };
  const width = text.length * 6.6 + 12;
  const middle = side.x === 0;
  return (
    <g className={`dimension ${fault ? 'fault' : ''}`}>
      <path className="line" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} />
      <path d={`${arrow(a, 1)}${arrow(b, -1)}`} />
      <rect x={middle ? at.x - width / 2 : at.x - 4} y={at.y - 14} width={width} height={19} rx={4} />
      <text x={middle ? at.x : at.x + width / 2 - 4} y={at.y} textAnchor="middle">
        {text}
      </text>
    </g>
  );
}

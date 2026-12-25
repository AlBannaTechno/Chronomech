import type { BrakePart } from '../../engine/design';
import { HOIST } from '../../engine/parts/brake';
import type { Drawing } from './drawing';
import { CAST, FILL } from './paint';

export const brake: Drawing<BrakePart> = {
  plan: ({ part }) => {
    if (part.type === 'fan')
      return (
        <g data-spin={part.arborId}>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx={31} rx={20} ry={9} transform={`rotate(${a})`} fill={FILL.brass} />
          ))}
          <circle r={11} fill={CAST} />
        </g>
      );
    if (part.type === 'hoist') {
      const r = part.drum ?? HOIST.drum;
      return (
        <>
          <path d={`M${(part.winds ?? 1) * r} 0V${-r * 2.6}`} strokeWidth={2} fill="none" />
          <g data-spin={part.arborId}>
            <circle r={r + 6} fill={CAST} />
            <circle r={r} fill="none" strokeDasharray="4 3" />
            <path d={`M${-r - 6} 0H${r + 6}`} />
          </g>
        </>
      );
    }
    return (
      <g data-spin={part.arborId}>
        <circle r={50} fill={FILL.steel} />
        <path d="M-50 0H50M0 -50V50" />
      </g>
    );
  },
  bars: (p) => {
    if (p.type === 'fan') return [{ low: -7, high: 7, r: 50, fill: FILL.brass }];
    if (p.type !== 'hoist') return [{ low: -3, high: 3, r: 50, fill: FILL.steel }];
    const r = p.drum ?? HOIST.drum;
    return [
      { low: -8, high: 8, r, fill: FILL.brass },
      { low: -10, high: -8, r: r + 6, fill: CAST },
      { low: 8, high: 10, r: r + 6, fill: CAST },
    ];
  },
};

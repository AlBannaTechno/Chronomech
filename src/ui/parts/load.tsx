import type { BrakePart } from '../../engine/design';
import { HOIST } from '../../engine/parts/brake';
import type { Drawing } from './drawing';
import { CAST, FILL } from './paint';
import { MotorInk } from './power';

export const brake: Drawing<BrakePart> = {
  plan: ({ part }) => {
    const s = part.size ?? 1;
    if (part.type === 'generator') return <MotorInk size={s} />;
    if (part.type === 'fan')
      return (
        <g data-spin={part.arborId}>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse
              key={a}
              cx={31 * s}
              rx={20 * s}
              ry={9 * s}
              transform={`rotate(${a})`}
              fill={FILL.brass}
            />
          ))}
          <circle r={11 * s} fill={CAST} />
        </g>
      );
    if (part.type === 'hoist') {
      const r = part.drum ?? HOIST.drum;
      const rim = r + 6 * s;
      return (
        <>
          <path d={`M${(part.winds ?? 1) * r} 0V${-r * 2.6}`} strokeWidth={2} fill="none" />
          <g data-spin={part.arborId}>
            <circle r={rim} fill={CAST} />
            <circle r={r} fill="none" strokeDasharray="4 3" />
            <path d={`M${-rim} 0H${rim}`} />
          </g>
        </>
      );
    }
    return (
      <g data-spin={part.arborId}>
        <circle r={50 * s} fill={FILL.steel} />
        <path d={`M${-50 * s} 0H${50 * s}M0 ${-50 * s}V${50 * s}`} />
      </g>
    );
  },
  bars: (p) => {
    const s = p.size ?? 1;
    if (p.type === 'generator') return [{ low: -31 * s, high: 31 * s, r: 33 * s, fill: CAST }];
    if (p.type === 'fan') return [{ low: -7 * s, high: 7 * s, r: 50 * s, fill: FILL.brass }];
    if (p.type !== 'hoist') return [{ low: -3 * s, high: 3 * s, r: 50 * s, fill: FILL.steel }];
    const r = p.drum ?? HOIST.drum;
    const rim = { r: r + 6 * s, fill: CAST };
    return [
      { low: -8 * s, high: 8 * s, r, fill: FILL.brass },
      { low: -10 * s, high: -8 * s, ...rim },
      { low: 8 * s, high: 10 * s, ...rim },
    ];
  },
};

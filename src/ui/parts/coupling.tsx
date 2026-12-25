import type {
  ClutchPart,
  DifferentialPart,
  FlywheelPart,
  FreewheelPart,
  ShifterPart,
} from '../../engine/design';
import { circle, spokeWindows } from '../../engine/outline';
import { cageOf } from '../../engine/parts/differential';
import { RIM, WEB } from '../../engine/parts/flywheel';
import { slideOf } from '../../engine/parts/shifter';
import type { Drawing } from './drawing';
import { CAST, FILL, LINING, path } from './paint';

const rays = (count: number, from: number, to: number) =>
  Array.from({ length: count }, (_, i) => {
    const a = (i / count) * 2 * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return `M${from * c} ${from * s}L${to * c} ${to * s}`;
  }).join('');

export const shifter: Drawing<ShifterPart> = {
  plan: ({ part }) => (
    <g data-spin={part.arborId}>
      <circle r={part.radius} fill={LINING} />
      <circle r={part.radius * 0.6} fill="none" />
      <path d={rays(6, part.radius * 0.6, part.radius)} />
    </g>
  ),
  bars: (p, design) => {
    const [h, to] = [p.width / 2, slideOf(design, p)];
    return [
      { low: to - h, high: to + h, r: p.radius * 0.8, fill: LINING },
      { low: to - h, high: to - h * 0.24, r: p.radius, fill: FILL.steel },
      { low: to + h * 0.24, high: to + h, r: p.radius, fill: FILL.steel },
    ];
  },
  icon: (
    <>
      <path d="M2.5 12h19M9 6.5h2v11H9zM13 6.5h2v11h-2z" />
      <path d="M4 8v8M20 8v8M12 6.5V3" />
    </>
  ),
};

export const clutch: Drawing<ClutchPart> = {
  plan: ({ part }) => (
    <g data-spin={part.arborId}>
      <circle r={part.radius} fill={CAST} />
      <circle r={part.radius * 0.5} fill="none" />
      <path d={rays(8, part.radius * 0.5, part.radius * 0.9)} />
    </g>
  ),
  bars: (p) => {
    const h = p.width / 2;
    const apart = p.engaged ? 0 : h * 0.3;
    return [
      { low: -h, high: h * 0.99, r: p.radius * 0.36, fill: FILL.steel },
      { low: -h * 0.52 - apart, high: -h * 0.16 - apart, r: p.radius, fill: CAST },
      { low: -h * 0.16 - apart, high: -apart, r: p.radius * 0.96, fill: LINING },
      { low: 0, high: h * 0.4, r: p.radius, fill: CAST },
    ];
  },
  icon: (
    <>
      <path d="M2.5 12H8M16 12h5.5" />
      <path d="M8 4.5h2.4v15H8zM13.6 4.5H16v15h-2.4z" />
    </>
  ),
};

export const freewheel: Drawing<FreewheelPart> = {
  plan: ({ part: p }) => (
    <>
      <g data-spin={p.outId}>
        <circle r={p.radius} fill={CAST} />
        <path d={rays(3, p.radius * 0.8, p.radius)} />
      </g>
      <g data-spin={p.arborId}>
        <circle r={p.radius * 0.8} fill={FILL.steel} />
        {Array.from({ length: 6 }, (_, i) => {
          const a = (i * Math.PI) / 3;
          const r = p.radius * 0.67;
          return (
            <circle key={a} cx={r * Math.cos(a)} cy={r * Math.sin(a)} r={p.radius * 0.13} fill={FILL.brass} />
          );
        })}
      </g>
      {/* The way it drives. */}
      <path
        d={`M${p.radius * 0.32} 0A${p.radius * 0.32} ${p.radius * 0.32} 0 1 ${p.way === 1 ? 1 : 0} 0 ${(p.way === 1 ? -1 : 1) * p.radius * 0.32}`}
        fill="none"
      />
    </>
  ),
  bars: (p) => {
    const h = p.width / 2;
    return [
      { low: -h * 0.6, high: h * 0.7, r: p.radius, from: p.radius * 0.8, fill: CAST },
      { low: -h * 0.6, high: h * 0.45, r: p.radius * 0.78, fill: FILL.steel },
      { low: h * 0.46, high: h * 0.7, r: p.radius, fill: CAST },
    ];
  },
  icon: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7.2A4.8 4.8 0 1 0 16.8 12M12 4.6v5l3-2.4z" />
    </>
  ),
};

export const differential: Drawing<DifferentialPart> = {
  plan: ({ part: p }) => {
    const { radius } = cageOf(p);
    const [side, spider] = [(p.module * p.side) / 2, (p.module * p.spider) / 2];
    return (
      <g data-spin={p.arborId}>
        <circle r={radius} fill={CAST} />
        <circle r={side + p.module} fill={FILL.steel} />
        {[-1, 1].map((end) => (
          <path
            key={end}
            d={`M${end * side} ${-spider}V${spider}L${end * side * 0.6} ${spider * 0.6}V${-spider * 0.6}Z`}
            fill={FILL.brass}
          />
        ))}
        <path d={`M${-radius} 0H${radius}`} strokeWidth={2} />
      </g>
    );
  },
  bars: (p) => {
    const { half, radius } = cageOf(p);
    const [side, spider, m] = [(p.module * p.side) / 2, (p.module * p.spider) / 2, p.module];
    return [
      { low: -half, high: half, r: radius, from: radius - 1.1 * m, fill: CAST },
      { low: -half, high: -half + 1.1 * m, r: radius, fill: CAST },
      { low: half - 1.1 * m, high: half, r: radius, fill: CAST },
      { low: -spider * 0.6, high: spider * 0.6, r: side, from: side * 0.6, fill: FILL.brass },
      { low: -spider - m, high: -spider + m, r: side, fill: FILL.steel },
      { low: spider - m, high: spider + m, r: side, fill: FILL.steel },
    ];
  },
  icon: (
    <>
      <rect x="6" y="4.5" width="12" height="15" rx="2" />
      <path d="M2.5 12H9M15 12h6.5M9 8.5v7l2-2v-3zM15 8.5v7l-2-2v-3zM12 4.5v3M12 16.5v3" />
    </>
  ),
};

export const flywheel: Drawing<FlywheelPart> = {
  plan: ({ part: p }) => {
    const [inner, hub] = [p.radius * RIM, p.radius * 0.2];
    return (
      <g data-spin={p.arborId}>
        <path
          d={path(circle(p.radius, 120), ...spokeWindows(hub * 1.25, inner * 0.94, 6, p.radius * 0.09, 0.3))}
          fill={FILL[p.material]}
          fillRule="evenodd"
        />
        <circle r={inner} fill="none" />
        <circle r={hub} fill="none" />
      </g>
    );
  },
  bars: (p) => {
    const h = p.width / 2;
    const fill = FILL[p.material];
    return [
      { low: -h * WEB, high: h * WEB, r: p.radius * RIM, fill },
      { low: -h, high: h, r: p.radius, from: p.radius * RIM, fill },
      { low: -h * 0.9, high: h * 0.9, r: p.radius * 0.2, fill },
    ];
  },
  icon: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="6.4" />
      <circle cx="12" cy="12" r="1.9" />
      <path d="M12 5.6v4.5M12 13.9v4.5M5.6 12h4.5M13.9 12h4.5" />
    </>
  ),
};

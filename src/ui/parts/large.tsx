import type { ReactNode } from 'react';
import {
  arborOf,
  type Design,
  type MillstonePart,
  type SailsPart,
  type SteamPart,
  type TurbinePart,
  type WaterWheelPart,
} from '../../engine/design';
import { STONE } from '../../engine/parts/millstone';
import { START, steamAngle, steamSizes } from '../../engine/parts/steam';
import { analyse } from '../../state/analysis';
import type { Drawing } from './drawing';
import { CAST, FILL } from './paint';

const STONES = '#d3c9bb';
const WATER = '#d3dedb';
const CLOTH = '#f1e8d9';
const DEG = 180 / Math.PI;
const around = (n: number, each: (degrees: number) => ReactNode) =>
  Array.from({ length: n }, (_, i) => each((i * 360) / n));

// ---------------------------------------------------------------- water and wind

const buckets = (p: WaterWheelPart) => Math.max(12, Math.min(48, Math.round((6.283 * p.radius) / 1600) * 4));

export const waterwheel: Drawing<WaterWheelPart> = {
  plan: ({ part: p, design }) => {
    const [r, inner] = [p.radius, p.radius * 0.83];
    const lean = analyse(design).train.way(p.arborId) * (p.type === 'over' ? -6 : 0);
    return (
      <g data-spin={p.arborId}>
        <circle r={r} fill={FILL.oak} />
        <circle r={inner} fill="#f4ede1" />
        {around(buckets(p), (a) => {
          const to = (lean / 180) * Math.PI;
          const end = `${r * Math.cos(to)} ${r * Math.sin(to)}`;
          return <path key={a} d={`M${inner} 0L${end}`} transform={`rotate(${a})`} />;
        })}
        {around(4, (a) => (
          <rect
            key={a}
            {...{ x: -inner, y: -r * 0.028, width: 2 * inner, height: r * 0.056 }}
            transform={`rotate(${a / 2})`}
            fill={FILL.oak}
          />
        ))}
        <circle r={r * 0.15} fill={FILL.iron} />
      </g>
    );
  },
  bars: ({ radius: r, width: w }) => [
    { low: -w / 2, high: -w * 0.44, r, fill: FILL.oak },
    { low: w * 0.44, high: w / 2, r, fill: FILL.oak },
    { low: -w * 0.44, high: w * 0.44, r, from: r * 0.83, fill: WATER },
    { low: -w * 0.44, high: w * 0.44, r: r * 0.09, fill: FILL.oak },
  ],
  side: ({ part: p }) => {
    const [r, w] = [p.radius, p.width];
    const n = buckets(p) / 2;
    return (
      <g transform={`translate(${p.at} 0)`}>
        <rect x={-w / 2} y={-r} width={w} height={2 * r} fill={FILL.oak} />
        {Array.from({ length: n - 1 }, (_, i) => {
          const y = r * Math.cos(((i + 1) / n) * Math.PI);
          return <path key={y} d={`M${-w * 0.44} ${y}H${w * 0.44}`} />;
        })}
        <path d={`M${-w * 0.44} ${-r}V${r}M${w * 0.44} ${-r}V${r}`} />
      </g>
    );
  },
};

export const sails: Drawing<SailsPart> = {
  plan: ({ part: p, design }) => {
    const r = p.radius;
    const side = -analyse(design).train.way(p.arborId);
    const y = (v: number) => side * v * r;
    return (
      <g data-spin={p.arborId}>
        {around(p.sails, (a) => (
          <g key={a} transform={`rotate(${a + 45})`}>
            <path
              d={`M${r * 0.2} ${y(-0.035)}H${r * 0.985}V${y(0.21)}H${r * 0.2}Z`}
              fill={p.cloth > 0 ? CLOTH : 'none'}
            />
            {Array.from({ length: 13 }, (_, i) => {
              const x = r * (0.2 + (0.785 * i) / 12);
              return <path key={x} className="fine" d={`M${x} ${y(-0.035)}V${y(0.21)}`} />;
            })}
            <path
              className="fine"
              d={`M${r * 0.2} ${y(0.07)}H${r * 0.985}M${r * 0.2} ${y(0.14)}H${r * 0.985}`}
            />
            <rect x={0} y={-r * 0.015} width={r} height={r * 0.03} fill={FILL.oak} />
          </g>
        ))}
        <circle r={r * 0.05} fill={FILL.iron} />
      </g>
    );
  },
  bars: ({ radius: r }) => [
    { low: -r * 0.02, high: r * 0.02, r, fill: FILL.oak },
    { low: -r * 0.045, high: r * 0.045, r: r * 0.05, fill: FILL.iron },
  ],
};

export const turbine: Drawing<TurbinePart> = {
  plan: ({ part: p, design }) => {
    const r = Math.min(p.shown, p.radius);
    const way = analyse(design).train.way(p.arborId);
    const y = (v: number) => way * v * r;
    const blade = `M${r * 0.08} ${y(0.045)}C${r * 0.16} ${y(0.06)} ${r * 0.2} ${y(0.066)} ${r * 0.26} ${y(0.064)}L${r} ${y(0.012)}V${y(-0.008)}C${r * 0.7} ${y(-0.07)} ${r * 0.4} ${y(-0.13)} ${r * 0.24} ${y(-0.125)}C${r * 0.17} ${y(-0.12)} ${r * 0.14} ${y(-0.05)} ${r * 0.08} ${y(-0.045)}Z`;
    return (
      <g data-spin={p.arborId}>
        {around(3, (a) => (
          <path key={a} d={blade} transform={`rotate(${a + 90})`} fill={CLOTH} />
        ))}
        <circle r={r * 0.1} fill={CAST} />
      </g>
    );
  },
  bars: (p) => {
    const r = Math.min(p.shown, p.radius);
    return [
      { low: -r * 0.04, high: r * 0.04, r, fill: CLOTH },
      { low: -r * 0.15, high: r * 0.15, r: r * 0.1, fill: CAST },
    ];
  },
};

// ---------------------------------------------------------------- steam

/** The engine with its cylinder along x, cut open so that the piston shows. `edge` is the crank from its edge. */
function Engine({ part: p, design, edge }: { part: SteamPart; design: Design; edge: boolean }) {
  const { r, rod, link, from, to, thick, wall } = steamSizes(p);
  const b = p.bore;
  const start = analyse(design).train.way(p.arborId) * START;
  const move = (what: string) => ({ 'data-crank': `${what} ${p.arborId} ${start} ${r} ${rod}` });
  const guide = rod - r - b * 0.45;
  const box = (x0: number, x1: number, half: number, fill: string) => (
    <rect x={x0} y={-half} width={x1 - x0} height={2 * half} fill={fill} />
  );
  return (
    <>
      {box(from, to, wall, FILL.iron)}
      {box(from + thick, to - thick, b / 2, '#fbf6ec')}
      <rect
        {...{ x: from + thick * 1.6, y: wall, width: to - from - thick * 3.2, height: b * 0.4 }}
        fill={CAST}
      />
      {[-1, 1].map((s) => (
        <rect
          key={s}
          {...{ x: guide, y: s * b * 0.36 - b * 0.05, width: from - guide, height: b * 0.1 }}
          fill={FILL.steel}
        />
      ))}
      <g {...move('cross')}>
        {box(0, link, b * 0.085, FILL.steel)}
        {box(link - b * 0.13, link + b * 0.13, b * 0.49, FILL.bronze)}
        {box(-b * 0.26, b * 0.26, b * 0.3, CAST)}
      </g>
      {edge ? (
        <>
          <rect x={-r * 1.24} y={b * 0.3} width={r * 2.48} height={b * 0.3} fill={FILL.iron} />
          <g {...move('edge')}>{box(0, rod, b * 0.1, FILL.steel)}</g>
          <g {...move('pin')}>
            <rect x={-b * 0.13} y={-b * 0.24} width={b * 0.26} height={b * 0.54} fill={FILL.brass} />
          </g>
        </>
      ) : (
        <>
          <g {...move('crank')}>
            <circle r={r * 1.24} fill={FILL.iron} />
            <circle r={r * 0.42} fill={CAST} />
            <circle cx={r} r={b * 0.13} fill={FILL.steel} />
          </g>
          <g {...move('rod')}>
            <path d={`M0 ${-b * 0.17}L${rod} ${-b * 0.11}V${b * 0.11}L0 ${b * 0.17}Z`} fill={FILL.steel} />
            <circle r={b * 0.25} fill={FILL.brass} />
            <circle r={b * 0.13} fill={FILL.steel} />
            <circle cx={rod} r={b * 0.19} fill={FILL.brass} />
          </g>
        </>
      )}
    </>
  );
}

export const steam: Drawing<SteamPart> = {
  plan: ({ part, design }) => (
    <g transform={`rotate(${steamAngle(part, arborOf(design, part.arborId)) * DEG})`}>
      <Engine {...{ part, design }} edge={false} />
    </g>
  ),
  // Seen from above, the cylinder lies across the arbor.
  side: ({ part, design }) => {
    const turn = -Math.sign(steamAngle(part, arborOf(design, part.arborId)));
    return (
      <g transform={`translate(${part.at} 0) rotate(${turn * 90}) scale(1 ${turn})`}>
        <Engine {...{ part, design }} edge />
      </g>
    );
  },
  bars: (p) => [
    { low: -p.bore * 0.6, high: -p.bore * 0.3, r: p.stroke * 0.62, fill: FILL.iron },
    {
      low: -p.bore * 0.3,
      high: p.bore * 0.24,
      r: p.stroke / 2 + p.bore * 0.13,
      from: p.stroke / 2 - p.bore * 0.13,
      fill: FILL.steel,
    },
  ],
};

// ---------------------------------------------------------------- the mill

export const millstone: Drawing<MillstonePart> = {
  plan: ({ part: { radius: r, arborId } }) => (
    <g data-spin={arborId}>
      <circle r={r} fill={STONES} />
      {around(10, (a) => (
        <path key={a} className="fine" d={`M${r * 0.25} ${r * 0.1}H${r * 0.94}`} transform={`rotate(${a})`} />
      ))}
      <circle r={r * 0.2} fill="#f4ede1" />
      <rect x={-r * 0.23} y={-r * 0.045} width={r * 0.46} height={r * 0.09} fill={FILL.iron} />
    </g>
  ),
  bars: ({ radius: r }) => {
    const half = (r * (STONE.bed + STONE.runner + STONE.slit)) / 2;
    return [
      { low: -half, high: -half + r * STONE.bed, r, fill: '#c4b9aa' },
      { low: half - r * STONE.runner, high: half, r, fill: STONES },
    ];
  },
  icon: (
    <>
      <ellipse cx="12" cy="8.5" rx="8.5" ry="3.6" />
      <ellipse cx="12" cy="8.5" rx="1.9" ry=".8" />
      <path d="M3.5 8.5v4c0 2 3.8 3.6 8.5 3.6s8.5-1.6 8.5-3.6v-4M3.5 14v2.5c0 2 3.8 3.6 8.5 3.6s8.5-1.6 8.5-3.6V14" />
    </>
  ),
};

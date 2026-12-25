import type { CrankPart, MotorPart, SpringPart, WeightPart } from '../../engine/design';
import type { Drawing } from './drawing';
import { CAST, FILL } from './paint';

const coil = (radius: number) =>
  Array.from({ length: 200 }, (_, i) => {
    const t = i / 199;
    const r = radius * (0.2 + 0.74 * t);
    const a = t * 9 * 2 * Math.PI;
    return `${i === 0 ? 'M' : 'L'}${(r * Math.cos(a)).toFixed(3)} ${(r * Math.sin(a)).toFixed(3)}`;
  }).join('');

export const motor: Drawing<MotorPart> = {
  plan: () => (
    <>
      <circle r={33} fill={CAST} />
      <circle r={27} fill="none" />
    </>
  ),
  bars: () => [{ low: -31, high: 31, r: 33, fill: CAST }],
  side: ({ part }) => (
    <>
      <rect x={part.at - 31} y={-33} width={62} height={66} rx={4} fill={CAST} />
      <path d={`M${part.at - 20} -33V33M${part.at + 20} -33V33`} />
    </>
  ),
};

export const spring: Drawing<SpringPart> = {
  plan: ({ part }) => (
    <g data-spin={part.arborId}>
      <circle r={part.radius} fill={FILL.brass} />
      <path className="coil" d={coil(part.radius)} fill="none" />
    </g>
  ),
  bars: (p) => [{ low: -p.height / 2, high: p.height / 2, r: p.radius, fill: FILL.brass }],
};

export const weight: Drawing<WeightPart> = {
  plan: ({ part }) => (
    <g data-spin={part.arborId}>
      <circle r={part.drum + 3} fill={FILL.brass} />
      <circle r={part.drum} fill="none" strokeDasharray="4 3" />
    </g>
  ),
  bars: (p) => [{ low: -p.height / 2, high: p.height / 2, r: p.drum + 3, fill: FILL.brass }],
};

export const crank: Drawing<CrankPart> = {
  plan: ({ part: { arborId, length: l } }) => (
    <g data-spin={arborId}>
      <path
        d={`M0 ${l * 0.13}A${l * 0.13} ${l * 0.13} 0 1 1 0 ${-l * 0.13}L${l} ${-l * 0.07}A${l * 0.07} ${l * 0.07} 0 0 1 ${l} ${l * 0.07}Z`}
        fill={CAST}
      />
      <circle cx={l} r={l * 0.075} fill={FILL.bronze} />
    </g>
  ),
  bars: ({ length: l }) => [
    { low: -l * 0.045, high: l * 0.045, r: l * 1.07, fill: CAST },
    { low: l * 0.045, high: l * 0.6, r: l * 1.075, from: l * 0.925, fill: FILL.bronze },
  ],
  icon: <path d="M5 19.5v-6h9.5V5M5 19.5h3M14.5 5h3.5v5.5M3 13.5h4" />,
};

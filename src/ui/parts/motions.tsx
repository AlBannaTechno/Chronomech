import type { CamPart, GenevaPart, RackPart, SliderPart } from '../../engine/design';
import { gearOutline, pitchRadius } from '../../engine/gear';
import { capsule } from '../../engine/outline';
import { besideOf } from '../../engine/parts/beside';
import { camOutline, liftAt, rollerOf, stemOf } from '../../engine/parts/cam';
import { shapeOf, shoulderOutline, wheelOutline } from '../../engine/parts/geneva';
import { barOf, pinionOf, rackOutline, rackPlace } from '../../engine/parts/rack';
import { blockAt, blockOf, discOf, rodOutline } from '../../engine/parts/slider';
import type { Drawing } from './drawing';
import { CAST, FILL, path } from './paint';

const DEG = 180 / Math.PI;
const at = (x: number, y: number, radians = 0) =>
  `translate(${x.toFixed(4)} ${y.toFixed(4)}) rotate(${(radians * DEG).toFixed(3)})`;

export const rack: Drawing<RackPart> = {
  plan: ({ part: p }) => (
    <>
      <g data-spin={p.arborId}>
        <path d={path(gearOutline(pinionOf(p)))} fill={FILL.steel} />
      </g>
      <g transform={`rotate(${p.angle})`}>
        <g data-live={`${p.id} bar`}>
          <path d={path(rackOutline(p))} fill={FILL.steel} />
        </g>
        {[-1, 1].map((end) => (
          <rect
            key={end}
            {...{
              x: barOf(p).root + barOf(p).back,
              y: end * pitchRadius(pinionOf(p)) * 0.8 - 3.5 * p.module,
            }}
            {...{ width: barOf(p).back * 0.8, height: 7 * p.module }}
            fill={CAST}
          />
        ))}
      </g>
    </>
  ),
  bars: (p) => [
    { low: -p.width / 2, high: p.width / 2, r: pitchRadius(pinionOf(p)) + p.module, fill: FILL.steel },
  ],
  live: (p, _, _design, { angle, turned }) => at(0, rackPlace(p, angle(p.arborId), turned(p.arborId))),
};

export const slider: Drawing<SliderPart> = {
  plan: ({ part: p }) => {
    const { disc } = discOf(p);
    const { long, wide } = blockOf(p);
    const length = 2 * p.radius + 2.6 * long;
    return (
      <>
        <g transform={`rotate(${p.angle})`}>
          {[-1, 1].map((side) => (
            <rect
              key={side}
              {...{ x: p.rod - length / 2, y: side * wide * 1.17 - wide * 0.15 }}
              {...{ width: length, height: wide * 0.3 }}
              fill={CAST}
            />
          ))}
          <g data-live={`${p.id} block`} transform={at(p.rod + p.radius, 0)}>
            <rect x={-long} y={-wide} width={2 * long} height={2 * wide} fill={FILL.steel} />
          </g>
          <g data-live={`${p.id} rod`} transform={at(p.radius, 0)}>
            <path d={path(rodOutline(p))} fill={FILL.bronze} />
            <circle cx={p.rod} r={discOf(p).ring * 0.14} fill={FILL.steel} />
          </g>
        </g>
        <g data-spin={p.arborId}>
          <circle cx={p.radius} r={disc} fill={FILL.steel} />
        </g>
      </>
    );
  },
  bars: (p) => {
    const h = p.width / 2;
    return [
      { low: -h * 0.78, high: h * 0.78, r: p.radius + discOf(p).disc, fill: FILL.steel },
      { low: -h * 0.5, high: h * 0.5, r: p.radius + discOf(p).ring, fill: FILL.bronze },
    ];
  },
  live: (p, what, _, { angle }) => {
    const turn = angle(p.arborId);
    const { x } = blockAt(p, turn);
    if (what === 'block') return at(x, 0);
    const a = turn - p.angle / DEG;
    const [px, py] = [p.radius * Math.cos(a), p.radius * Math.sin(a)];
    return at(px, py, Math.atan2(-py, x - px));
  },
};

export const cam: Drawing<CamPart> = {
  plan: ({ part: p }) => {
    const roller = rollerOf(p);
    const stem = stemOf(p);
    const guide = p.base + p.lift + roller + stem * 0.72;
    return (
      <>
        <g transform={`rotate(${p.angle})`}>
          <g data-live={`${p.id} rod`} transform={at(p.base + roller, 0)}>
            <rect x={0} y={-roller * 0.42} width={stem + p.lift} height={roller * 0.84} fill={FILL.steel} />
            <circle r={roller} fill={FILL.brass} />
            <circle r={roller * 0.25} fill="none" />
          </g>
          <rect x={guide} y={-roller * 1.2} width={stem * 0.2} height={roller * 2.4} fill={CAST} />
        </g>
        <g data-spin={p.arborId}>
          <path d={path(camOutline(p))} fill={FILL.bronze} />
        </g>
      </>
    );
  },
  bars: (p) => [{ low: -p.width / 2, high: p.width / 2, r: p.base + p.lift / 2, fill: FILL.bronze }],
  live: (p, _, _design, { angle }) => at(p.base + rollerOf(p) + liftAt(p, angle(p.arborId)).x, 0),
};

export const geneva: Drawing<GenevaPart> = {
  plan: ({ part: p, design }) => {
    const { arm, pin, shoulder } = shapeOf(p);
    const to = besideOf(design, p.arborId, p.outId);
    return (
      <>
        <g data-spin={p.arborId}>
          <path
            d={path(capsule(-shoulder * 0.5, 0, arm, 0, Math.max(pin * 1.6, shoulder * 0.5)))}
            fill={CAST}
          />
          <path d={path(shoulderOutline(p))} fill={FILL.steel} />
        </g>
        {to && (
          <g transform={`translate(${to.x} ${to.y})`}>
            <g data-spin={p.outId}>
              <path d={path(wheelOutline(p))} fill={FILL.bronze} />
            </g>
          </g>
        )}
        <g data-spin={p.arborId}>
          <circle cx={arm} r={pin} fill={FILL.brass} />
        </g>
      </>
    );
  },
  bars: (p, _, arborId) => {
    const { arm, pin, shoulder, wheel } = shapeOf(p);
    if (arborId === p.outId)
      return [{ low: -p.width * 0.4, high: p.width * 0.4, r: wheel, fill: FILL.bronze }];
    return [
      { low: -p.width * 0.95, high: -p.width * 0.12, r: arm + pin * 1.6, fill: CAST },
      { low: 0, high: p.width, r: shoulder, fill: FILL.steel },
    ];
  },
};

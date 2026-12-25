import type { BeltPart, ChainPart, Design } from '../../engine/design';
import { circle, spokeWindows } from '../../engine/outline';
import { beltLevel, beltThickness, beltWrap, rimOf, stepHeight, stepOf } from '../../engine/parts/belt';
import { besideOf } from '../../engine/parts/beside';
import { chainHalf, chainRun, sprocketOutline, sprocketRadius } from '../../engine/parts/chain';
import { bandOf, type Wrap } from '../../engine/parts/wrap';
import type { Bar, CutProps, Drawing } from './drawing';
import { CAST, FILL, path } from './paint';

const LEATHER = '#b79a80';
const loop = (wrap: Wrap, thickness: number) => {
  const [outer, inner] = bandOf(wrap, thickness);
  return path(outer, inner);
};
const place = ({ x, y, angle }: { x: number; y: number; angle: number }) =>
  `translate(${x.toFixed(4)} ${y.toFixed(4)}) rotate(${((angle * 180) / Math.PI).toFixed(3)})`;

/** The belt or chain between two arbors that lie flat, seen from the side: a band from one to the other. */
function across(
  part: BeltPart | ChainPart,
  design: Design,
  [ra, rb]: [number, number],
  half: number,
  at: number,
) {
  const to = besideOf(design, part.arborId, part.outId);
  if (!to) return null;
  // On the drawing, left of the arbor is up.
  const middle = -to.y;
  const low = Math.min(-ra, middle - rb);
  const high = Math.max(ra, middle + rb);
  return { x: at - half, y: low, width: half * 2, height: high - low };
}

function Strand({
  part,
  x,
  other,
  pane,
  high,
  low,
  staff,
}: CutProps<BeltPart | ChainPart> & { high: number; low: number }) {
  if (other === undefined || staff.id !== part.arborId) return null;
  const [a, b] = [
    pane.project({ x: Math.min(x, other), y: high }),
    pane.project({ x: Math.max(x, other), y: low }),
  ];
  return <rect x={a.x} y={a.y} width={b.x - a.x} height={b.y - a.y} fill={LEATHER} fillOpacity={0.55} />;
}
const Bars = ({
  bars,
  x,
  at,
  pane,
}: {
  bars: Bar[];
  x: number;
  at: number;
  pane: CutProps<BeltPart>['pane'];
}) =>
  bars.map((b) => {
    const a = pane.project({ x: x - b.r, y: at + b.high });
    const { k } = pane.eye;
    return (
      <rect
        key={`${b.low} ${b.r}`}
        x={a.x}
        y={a.y}
        width={2 * b.r * k}
        height={Math.max(1, (b.high - b.low) * k)}
        fill={b.fill}
      />
    );
  });

const beltBars = (p: BeltPart, side: 0 | 1): Bar[] =>
  Array.from({ length: p.steps ?? 1 }, (_, i) => {
    const [r, half] = [stepOf(p, i)[side], stepHeight(p) / 2];
    const middle = beltLevel(p, i);
    return [
      { low: middle - half, high: middle + half, r: rimOf(p, r), fill: CAST },
      {
        ...{ low: middle - p.width / 2, high: middle + p.width / 2 },
        ...{ r: r + beltThickness(p) / 2, fill: i === (p.step ?? 0) ? LEATHER : FILL.steel },
      },
    ];
  }).flat();

export const belt: Drawing<BeltPart> = {
  plan: ({ part: p, design }) => {
    const wrap = beltWrap(p, design);
    const to = besideOf(design, p.arborId, p.outId);
    const steps = Array.from({ length: p.steps ?? 1 }, (_, i) => i);
    const pulley = (side: 0 | 1, body: string) => (
      <g data-spin={body}>
        {steps
          .map((i) => rimOf(p, stepOf(p, i)[side]))
          .sort((a, b) => b - a)
          .map((r, i) => (
            <path
              key={r}
              d={path(circle(r, 96), ...(i === 0 ? spokeWindows(r * 0.28, r * 0.72, 5, r * 0.12, 0) : []))}
              fill={CAST}
              fillRule="evenodd"
            />
          ))}
      </g>
    );
    return (
      <>
        {pulley(0, p.arborId)}
        {to && <g transform={`translate(${to.x} ${to.y})`}>{pulley(1, p.outId)}</g>}
        {wrap && <path d={loop(wrap, beltThickness(p))} fill={LEATHER} fillRule="evenodd" />}
        {wrap && (
          <g data-live={`${p.id} seam`} transform={place(wrap.at(0))}>
            <rect
              {...{
                x: -p.width * 0.2,
                y: -beltThickness(p) / 2,
                width: p.width * 0.4,
                height: beltThickness(p),
              }}
              fill={FILL.polymer}
            />
          </g>
        )}
      </>
    );
  },
  bars: (p, _, arborId) => beltBars(p, arborId === p.outId ? 1 : 0),
  side: ({ part: p, design }) => {
    const span = across(p, design, stepOf(p, p.step ?? 0), p.width / 2, p.at + beltLevel(p));
    return (
      <>
        {span && <rect {...span} fill={LEATHER} />}
        {beltBars(p, 0).map((b) => (
          <rect
            key={`${b.low} ${b.r}`}
            x={p.at + b.low}
            y={-b.r}
            width={b.high - b.low}
            height={2 * b.r}
            fill={b.fill}
          />
        ))}
        {span &&
          beltBars(p, 1).map((b) => {
            const y = -(besideOf(design, p.arborId, p.outId)?.y ?? 0);
            return (
              <rect
                key={`o${b.low} ${b.r}`}
                x={p.at + b.low}
                y={y - b.r}
                width={b.high - b.low}
                height={2 * b.r}
                fill={b.fill}
              />
            );
          })}
      </>
    );
  },
  cut: (props) => {
    const { part: p, staff, x, pane } = props;
    const level = p.at + beltLevel(p);
    return (
      <>
        <Strand {...props} low={level - p.width / 2} high={level + p.width / 2} />
        <Bars {...{ bars: beltBars(p, staff.id === p.outId ? 1 : 0), x, pane, at: p.at }} />
      </>
    );
  },
  live: (p, _, design, { angle }) => {
    const wrap = beltWrap(p, design);
    return wrap ? place(wrap.at(angle(p.arborId) * stepOf(p, p.step ?? 0)[0])) : '';
  },
};

const chainBars = (p: ChainPart, teeth: number): Bar[] => {
  const r = sprocketRadius(p.pitch, teeth);
  return [
    { low: -p.width / 2, high: p.width / 2, r: r + p.pitch * 0.2, fill: FILL.steel },
    {
      low: -chainHalf(p),
      high: chainHalf(p),
      r: r + p.pitch * 0.36,
      from: r - p.pitch * 0.36,
      fill: LEATHER,
    },
  ];
};

export const chain: Drawing<ChainPart> = {
  plan: ({ part: p, design }) => {
    const run = chainRun(p, design);
    const to = besideOf(design, p.arborId, p.outId);
    const sprocket = (teeth: number, body: string) => {
      const r = sprocketRadius(p.pitch, teeth);
      return (
        <g data-spin={body}>
          <path
            d={path(
              sprocketOutline(p.pitch, teeth),
              ...(r > 30 * (p.pitch / 12.7) ? spokeWindows(r * 0.3, r * 0.78, 5, r * 0.13, 0.25) : []),
            )}
            fill={FILL.steel}
            fillRule="evenodd"
          />
        </g>
      );
    };
    return (
      <>
        {sprocket(p.teeth, p.arborId)}
        {to && <g transform={`translate(${to.x} ${to.y})`}>{sprocket(p.outTeeth, p.outId)}</g>}
        {run && (
          <>
            <path d={loop(run.wrap, p.pitch * 0.72)} fill={LEATHER} fillOpacity={0.55} fillRule="evenodd" />
            {/* The chain moves on by one pitch at a time and looks the same, so two links are enough of a period. */}
            {Array.from({ length: run.links }, (_, i) => (
              <circle
                key={i}
                data-live={`${p.id} ${i}`}
                r={p.pitch * 0.2}
                fill={FILL.titanium}
                transform={place(run.wrap.at(i * run.step))}
              />
            ))}
          </>
        )}
      </>
    );
  },
  bars: (p, _, arborId) => chainBars(p, arborId === p.outId ? p.outTeeth : p.teeth),
  side: ({ part: p, design }) => {
    const radii: [number, number] = [sprocketRadius(p.pitch, p.teeth), sprocketRadius(p.pitch, p.outTeeth)];
    const span = across(p, design, radii, p.width / 2, p.at);
    return span && <rect {...span} fill={LEATHER} />;
  },
  cut: (props) => {
    const { part: p, staff, x, pane } = props;
    const teeth = staff.id === p.outId ? p.outTeeth : p.teeth;
    return (
      <>
        <Strand {...props} low={p.at - p.width / 2} high={p.at + p.width / 2} />
        <Bars {...{ bars: chainBars(p, teeth).map((b) => ({ ...b, from: undefined })), x, pane, at: p.at }} />
      </>
    );
  },
  live: (p, what, design, { angle }) => {
    const run = chainRun(p, design);
    return run ? place(run.wrap.at(run.travel(angle(p.arborId)) + Number(what) * run.step)) : '';
  },
};

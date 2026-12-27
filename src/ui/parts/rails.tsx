import {
  arborOf,
  type BoilerPart,
  type RailWheelPart,
  type RodPart,
  type WagonsPart,
} from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { capsule, circle, spokeWindows } from '../../engine/outline';
import { besideOf } from '../../engine/parts/beside';
import { boilerSizes, frameTop } from '../../engine/parts/boiler';
import { railsOf } from '../../engine/parts/rails';
import { FLANGE } from '../../engine/parts/railwheel';
import { barAt, crankArm, gripOf, rodSizes } from '../../engine/parts/rod';
import { BUFFER, hookAt } from '../../engine/parts/wagons';
import type { Drawing } from './drawing';
import { CAST, FILL, path } from './paint';

const RED = '#d3ab9c';
const SAGE = '#cfd3c6';
const SOOT = '#c2bcb2';
const SKY = '#fbf6ec';

export const railwheel: Drawing<RailWheelPart> = {
  plan: ({ part: p, design }) => {
    const r = p.radius;
    const bore = arborOf(design, p.arborId).diameter / 2;
    const hub = Math.max(bore * 1.75, r * 0.14);
    const rim = r * 0.8;
    const windows = p.spokes > 2 ? spokeWindows(hub * 1.12, rim * 0.985, p.spokes, r * 0.052, 0) : [];
    const wide = 0.9;
    const weight = Array.from({ length: 31 }, (_, i): Vec2 => {
      const a = Math.PI - wide + (2 * wide * i) / 30;
      return [rim * Math.cos(a), rim * Math.sin(a)];
    });
    return (
      <g data-spin={p.arborId}>
        <circle r={r * (1 + FLANGE.high)} fill={FILL.iron} />
        <circle r={r} fill={FILL.steel} />
        <path d={path(circle(r * 0.9), ...windows)} fill={RED} fillRule="evenodd" />
        <circle r={hub} fill={RED} />
        {p.crank > 0 && (
          <g transform={`rotate(${p.pin})`}>
            <path d={path(weight)} fill={RED} />
            <path
              d={path(capsule(0, 0, p.crank, 0, Math.min(hub * 0.92, r * 0.13, rim - p.crank)))}
              fill={RED}
            />
            <circle cx={p.crank} r={Math.min(hub, r * 0.13) * 0.55} fill={FILL.steel} />
          </g>
        )}
        <circle r={bore} fill={FILL.steel} />
      </g>
    );
  },
  bars: (p) => [
    { low: -p.width / 2, high: p.width / 2, r: p.radius, from: p.radius * 0.8, fill: FILL.steel },
    { low: -p.width * 0.17, high: p.width * 0.17, r: p.radius * 0.8, fill: RED },
    { low: -p.width * 0.45, high: p.width * 0.45, r: p.radius * 0.17, fill: RED },
  ],
  icon: (
    <>
      <circle cx="12" cy="10.5" r="7.5" />
      <circle cx="12" cy="10.5" r="1.8" />
      <path d="M12 3v5.700M12 12.300V18M4.5 10.500h5.700M13.8 10.500h5.700M6.7 5.200l4 4M13.3 11.800l4 4M17.3 5.200l-4 4M10.7 11.800l-4 4" />
      <path d="M2 18.500h20M4.5 21.500h3M10.5 21.500h3M16.5 21.500h3" />
    </>
  ),
};

export const rod: Drawing<RodPart> = {
  plan: ({ part: p, design }) => {
    const to = besideOf(design, p.arborId, p.outId);
    if (!to) return null;
    const { crank, pin, own } = gripOf(p, design);
    const { bar, eye, pin: r } = rodSizes(p);
    const turn = (pin * 180) / Math.PI;
    return (
      <>
        {([p.arborId, p.outId] as const).map((id, i) =>
          own[i] ? (
            <g key={id} transform={i === 0 ? undefined : `translate(${to.x} ${to.y})`}>
              <g data-spin={id}>
                <path
                  d={path(crankArm(crank, arborOf(design, id).diameter / 2, r))}
                  transform={`rotate(${turn})`}
                  fill={CAST}
                />
              </g>
            </g>
          ) : null,
        )}
        <g data-live={`${p.id} rod`} transform={place(crank, pin)}>
          <path d={path(capsule(0, 0, to.x, to.y, bar * 0.8))} fill={FILL.steel} />
          {[
            [0, 0],
            [to.x, to.y],
          ].map(([x, y]) => (
            <g key={`${x} ${y}`} transform={`translate(${x} ${y})`}>
              <circle r={eye} fill={FILL.steel} />
              <circle r={r * 1.24} fill={FILL.brass} />
              <circle r={r} fill={FILL.steel} />
            </g>
          ))}
        </g>
      </>
    );
  },
  live: (p, _, design, { turned }) => {
    const { crank, pin } = gripOf(p, design);
    return place(crank, pin + turned(p.arborId));
  },
  bars: (p, design) => {
    const { crank, own } = gripOf(p, design);
    const { eye, web } = rodSizes(p);
    const at = barAt(p);
    const back = at - p.thickness / 2 - web;
    return [
      ...(own[0] ? [{ low: back, high: back + web, r: crank + eye, fill: CAST }] : []),
      {
        ...{ low: at - p.thickness / 2, high: at + p.thickness / 2, fill: FILL.steel },
        ...{ r: crank + eye, from: Math.max(0, crank - eye) },
      },
    ];
  },
  icon: (
    <>
      <circle cx="6.5" cy="14.5" r="4.5" />
      <circle cx="17.5" cy="14.5" r="4.5" />
      <path d="M6.5 10.300h11M6.5 12.700h11" />
      <circle cx="6.5" cy="11.5" r="1.2" />
      <circle cx="17.5" cy="11.5" r="1.2" />
      <path d="M12 7V3.500M10.3 5.2 12 3.500l1.7 1.7" />
    </>
  ),
};
const place = (crank: number, angle: number) =>
  `translate(${(crank * Math.cos(angle)).toFixed(3)} ${(crank * Math.sin(angle)).toFixed(3)})`;

/** The beam at an end of the frame, seen from its side, with a buffer. */
function Beam({ size, way }: { size: number; way: number }) {
  const s = size;
  return (
    <g transform={`scale(${way} 1)`}>
      <rect y={-s * 0.25} width={s * 0.09} height={s * 0.5} fill={RED} />
      <rect x={s * 0.09} y={-s * 0.13} width={s * 0.3} height={s * 0.26} fill={FILL.iron} />
      <rect x={s * 0.39} y={-s * 0.075} width={s * 0.19} height={s * 0.15} fill={FILL.steel} />
      <rect
        {...{ x: s * BUFFER.long * 0.92, y: -s * BUFFER.wide * 0.92 }}
        {...{ width: s * BUFFER.long * 0.08, height: s * BUFFER.wide * 1.84 }}
        fill={FILL.steel}
      />
    </g>
  );
}

export const wagons: Drawing<WagonsPart> = {
  plan: ({ part: p, design }) => {
    const { x, y, way, size: s } = hookAt(design, p);
    const home = arborOf(design, p.arborId);
    return (
      <g transform={`translate(${x - home.x} ${y - home.y})`}>
        <Beam size={s} way={way} />
        <g transform={`scale(${way} 1)`}>
          <path
            d={`M${s * 0.09} ${s * 0.04}H${s * 0.32}C${s * 0.46} ${s * 0.04} ${s * 0.48} ${-s * 0.16} ${s * 0.34} ${-s * 0.16}V${-s * 0.1}C${s * 0.4} ${-s * 0.1} ${s * 0.38} ${-s * 0.03} ${s * 0.32} ${-s * 0.03}H${s * 0.09}Z`}
            fill={FILL.steel}
          />
        </g>
      </g>
    );
  },
  bars: () => [],
  icon: (
    <>
      <path d="M7.5 6.500H22v9H7.500zM2 13.500h5.500M2 11.500v4" />
      <path d="M11.1 6.500v9M14.7 6.500v9M18.3 6.500v9" />
      <circle cx="11.5" cy="17.8" r="2.2" />
      <circle cx="18.5" cy="17.8" r="2.2" />
    </>
  ),
};

export const boiler: Drawing<BoilerPart> = {
  plan: ({ part: p, design }) => {
    const { way, ahead, behind, cab, smoke, chimney, dome, saddles } = boilerSizes(p);
    const home = arborOf(design, p.arborId);
    const r = p.radius;
    const y = p.y;
    const box = (x0: number, x1: number, low: number, high: number, fill: string) => (
      <rect x={Math.min(x0, x1)} y={low} width={Math.abs(x1 - x0)} height={high - low} fill={fill} />
    );
    const floor = (x: number) => (frameTop(design, home.x + x) ?? home.y + y - r * 1.2) - home.y;
    const [saddle = 0, fire = 0] = saddles;
    const rails = railsOf(design);
    const level = rails && rails.level + rails.size * 2.06 - home.y;
    const end = behind - way * cab.long;
    const front = hookAt(design, { end: p.front, arborId: p.arborId });
    const c = chimney.r;
    const eaves = cab.high - r * 0.34;
    const low = level === null ? cab.low : Math.min(cab.low, level);
    const sill = low + (eaves - low) * 0.5;
    const pane = (a: number, b: number) =>
      box(end + way * cab.long * a, end + way * cab.long * b, sill, eaves - r * 0.16, SKY);
    return (
      <>
        {box(saddle - r * 0.5, saddle + r * 0.5, floor(saddle) - r * 0.25, y - r * 0.5, FILL.iron)}
        {box(behind, fire + way * r * 0.55, Math.min(floor(fire) - r * 0.35, y - r * 1.1), y, SAGE)}
        <path
          d={`M${chimney.x - c * 1.45} ${y + r * 0.9}L${chimney.x - c * 0.95} ${chimney.top - r * 0.17}H${chimney.x + c * 0.95}L${chimney.x + c * 1.45} ${y + r * 0.9}Z`}
          fill={SOOT}
        />
        {box(chimney.x - c * 1.3, chimney.x + c * 1.3, chimney.top - r * 0.17, chimney.top, FILL.brass)}
        <path
          d={`M${dome.x - dome.r} ${y + r * 0.9}V${dome.top - dome.r * 0.8}A${dome.r} ${dome.r * 0.8} 0 0 0 ${dome.x + dome.r} ${dome.top - dome.r * 0.8}V${y + r * 0.9}Z`}
          fill={FILL.brass}
        />
        {box(ahead, behind, y - r, y + r, SAGE)}
        {box(ahead, ahead - way * smoke, y - r * 1.03, y + r * 1.03, SOOT)}
        {box(ahead, ahead + way * r * 0.13, y - r * 0.72, y + r * 0.72, SOOT)}
        {Array.from({ length: 4 }, (_, i) => {
          const x = ahead - way * smoke + (behind - ahead + way * smoke) * ((i + 1) / 4.35);
          return <g key={x}>{box(x - r * 0.022, x + r * 0.022, y - r, y + r, FILL.brass)}</g>;
        })}
        {p.cab && (
          <>
            {box(behind, end, low, eaves, SAGE)}
            {pane(0.1, 0.46)}
            {pane(0.54, 0.9)}
            <path
              d={`M${end - way * r * 0.16} ${eaves}H${behind + way * r * 0.16}V${eaves + r * 0.3}H${end - way * r * 0.16}Z`}
              fill="#f1e8d9"
            />
          </>
        )}
        {level !== null && box(ahead, end, level - r * 0.13, level, FILL.oak)}
        <g transform={`translate(${front.x - home.x} ${front.y - home.y})`}>
          <Beam size={front.size} way={front.way} />
        </g>
      </>
    );
  },
  bars: () => [],
  icon: (
    <>
      <path d="M3 9.500h11.500v6H3zM14.5 15.500h6.500V4.500M13 4.500h9.500M14.5 4.500v11" />
      <path d="M4.7 9.5 5.2 5h2l.5 4.500M9.7 9.500a1.5 1.5 0 0 1 3 0M16.5 7.500h2.800v3.200h-2.800z" />
      <circle cx="6" cy="18.5" r="2" />
      <circle cx="11.5" cy="18.5" r="2" />
      <circle cx="18" cy="18.5" r="2" />
    </>
  ),
};

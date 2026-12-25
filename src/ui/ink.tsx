import { memo } from 'react';
import { lyingSpan } from '../engine/compose';
import {
  type Arbor,
  coneAngle,
  type Design,
  type EscapementPart,
  type GearPart,
  type HandPart,
  type MaterialId,
  outerRadius,
  type Part,
  type PlanetaryPart,
  type Plate,
  ringOfPlanetary,
  wormRadius,
} from '../engine/design';
import { escapeWheelOutline, palletShapes } from '../engine/escapement';
import { boreOf, faceOf } from '../engine/face';
import { gearOutline, pitchRadius, ringOutline, STANDARD_PRESSURE_ANGLE, type Vec2 } from '../engine/gear';
import { circle, plateOutline, plateReach, spokeWindows } from '../engine/outline';
import { balanceRim, escapementPoints, escapementSpec, senseOf } from '../engine/regulator';
import { analyse } from '../state/analysis';
import { simulation } from '../state/simulation';

/** How things look on the drawings, as seen from above. Everything is in millimetres. */
export const FILL: Record<MaterialId, string> = {
  brass: '#e9d3a9',
  steel: '#d5d2cc',
  bronze: '#d8bd9c',
  nickel: '#dedacf',
  titanium: '#cbc8c3',
  polymer: '#e6e1da',
  iron: '#c4c0ba',
  oak: '#dcc3a0',
};

export const path = (...loops: Vec2[][]) =>
  loops.map((points) => `M${points.map(([x, y]) => `${x.toFixed(4)} ${y.toFixed(4)}`).join('L')}Z`).join('');

const paths = new Map<string, string>();
const keep = (key: string, make: () => string) => {
  const known = paths.get(key);
  if (known) return known;
  const made = make();
  paths.set(key, made);
  return made;
};

/** Outline of a gear with its spokes, for a gear in the plane of the drawing. */
const facePath = (g: GearPart, bore: number) =>
  keep([g.type, g.profile, g.teeth, g.module, g.spokes, bore].join(' '), () => {
    const face = faceOf(g, bore);
    const hole = g.type === 'internal' ? [] : [circle(bore, 40)];
    return path(face.teeth, ...face.windows, ...hole);
  });

export const PlateInk = memo(function PlateInk({ plate }: { plate: Plate }) {
  const r = plateReach(plate);
  return (
    <g transform={`translate(${plate.x} ${plate.y})`}>
      <path d={path(plateOutline(plate))} fill={plate.role === 'dial' ? '#f4ede1' : FILL[plate.material]} />
      {plate.role === 'dial' &&
        Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI;
          const from = r * (i % 5 === 0 ? 0.84 : 0.93);
          const [c, s] = [Math.cos(a), Math.sin(a)];
          return (
            <line
              key={i}
              {...{ x1: from * c, y1: from * s, x2: r * 0.96 * c, y2: r * 0.96 * s }}
              strokeWidth={i % 5 === 0 ? 2 : 1}
            />
          );
        })}
    </g>
  );
});

/** A gear seen along its arbor. */
export const GearInk = memo(function GearInk({ gear, bore }: { gear: GearPart; bore: number }) {
  return (
    <>
      <g data-spin={gear.arborId}>
        <path d={facePath(gear, bore)} fill={FILL[gear.material]} fillRule="evenodd" />
        {gear.type === 'bevel' && (
          <circle r={pitchRadius(gear) - Math.sin(coneAngle(gear)) * gear.width - gear.module} fill="none" />
        )}
      </g>
      <circle className="pitch" r={pitchRadius(gear)} />
    </>
  );
});

/** Something on an arbor that lies in the plane of the drawing, seen from the side. */
function SideInk({ part }: { part: Part }) {
  if (part.kind === 'motor')
    return (
      <>
        <rect x={part.at - 31} y={-33} width={62} height={66} rx={4} fill="#c9c0b5" />
        <path d={`M${part.at - 20} -33V33M${part.at + 20} -33V33`} />
      </>
    );
  if (part.kind === 'brake') return <rect x={part.at - 3} y={-50} width={6} height={100} fill={FILL.steel} />;
  if (part.kind !== 'gear') return null;
  const r = outerRadius(part);
  const [low, high] = [part.at - part.width / 2, part.at + part.width / 2];
  if (part.type === 'worm') {
    const pitch = Math.PI * part.module;
    const slant = (part.helix ?? 1) >= 0 ? pitch / 2 : -pitch / 2;
    const count = Math.floor(part.width / pitch);
    const lines = Array.from({ length: count }, (_, i) => {
      const x = part.at + (i - (count - 1) / 2) * pitch;
      return `M${x - slant / 2} ${-r}L${x + slant / 2} ${r}`;
    });
    return (
      <>
        <rect x={low} y={-r} width={part.width} height={2 * r} fill={FILL[part.material]} />
        <path d={lines.join('')} />
        <path
          className="pitch"
          d={`M${low} ${wormRadius(part)}H${high}M${low} ${-wormRadius(part)}H${high}`}
        />
      </>
    );
  }
  if (part.type === 'bevel') {
    const facing = part.facing ?? 1;
    const cone = coneAngle(part);
    const far = part.at + facing * part.width * Math.cos(cone);
    const small = r - part.width * Math.sin(cone);
    const back = part.at - facing * part.width * 0.35;
    return (
      <path
        d={`M${part.at} ${-r}L${far} ${-small}V${small}L${part.at} ${r}L${back} ${r * 0.62}V${-r * 0.62}Z`}
        fill={FILL[part.material]}
      />
    );
  }
  return (
    <>
      <rect x={low} y={-r} width={part.width} height={2 * r} fill={FILL[part.material]} />
      <path
        className="pitch"
        d={`M${low} ${pitchRadius(part)}H${high}M${low} ${-pitchRadius(part)}H${high}`}
      />
    </>
  );
}

/** An arbor that lies flat, with everything on it. */
export function LyingInk({ design, arbor, part }: { design: Design; arbor: Arbor; part?: Part }) {
  const { from, to } = lyingSpan(design, arbor);
  const r = arbor.diameter / 2;
  return (
    <g transform={`translate(${arbor.x} ${arbor.y}) rotate(${arbor.lying?.angle ?? 0})`}>
      {part ? (
        <SideInk part={part} />
      ) : (
        <>
          <rect x={from} y={-r} width={to - from} height={2 * r} fill={FILL.steel} />
          <path className="pitch" d={`M${from - r} 0H${to + r}`} />
        </>
      )}
    </g>
  );
}

function PlanetaryInk({ p }: { p: PlanetaryPart }) {
  const tooth = (teeth: number) => ({ teeth, module: p.module, pressureAngle: STANDARD_PRESSURE_ANGLE });
  const outer = (p.module * ringOfPlanetary(p)) / 2 + 3.4 * p.module;
  const orbit = (p.module * (p.sun + p.planet)) / 2;
  return (
    <>
      <path
        d={path(circle(outer, 160), ringOutline(tooth(ringOfPlanetary(p))))}
        fillRule="evenodd"
        fill={FILL.nickel}
      />
      <g data-spin={p.arborId}>
        <path d={path(gearOutline(tooth(p.sun)))} fill={FILL.steel} />
      </g>
      <g data-spin={p.outId}>
        {Array.from({ length: p.planets }, (_, i) => {
          const a = (i * 2 * Math.PI) / p.planets;
          return (
            <g key={a} transform={`translate(${orbit * Math.cos(a)} ${orbit * Math.sin(a)})`}>
              <g data-planet={`${p.arborId} ${p.outId} ${p.sun} ${p.planet} ${a}`}>
                <path d={path(gearOutline(tooth(p.planet)))} fill={FILL.brass} />
              </g>
            </g>
          );
        })}
      </g>
    </>
  );
}

function EscapementInk({ design, e }: { design: Design; e: EscapementPart }) {
  const spec = escapementSpec(e);
  const { lever, balance } = escapementPoints(e);
  const { train } = analyse(design);
  // The teeth lean the way the wheel turns.
  const way = train.ratio(e.arborId) * senseOf(design, train) < 0 ? -1 : 1;
  const shapes = palletShapes(spec, way);
  const root = spec.radius * (e.type === 'lever' ? 0.62 : 0.68);
  const thin = e.radius / 15;
  const turn = (Math.atan2(balance.y - lever.y, balance.x - lever.x) * 180) / Math.PI;
  const reach = (Math.hypot(balance.x - lever.x, balance.y - lever.y) * 5) / 6;
  const rim = balanceRim(e.balanceRadius).width;
  return (
    <>
      <g data-action="wheel">
        <path
          d={path(escapeWheelOutline(spec, way), ...spokeWindows(root * 0.25, root, 4, thin * 1.4, 0))}
          fill={FILL.steel}
          fillRule="evenodd"
        />
      </g>
      <g transform={`translate(${lever.x} ${lever.y})`}>
        <g data-action="lever">
          {[shapes.entryRoot, shapes.exitRoot].map(([x, y]) => (
            <line key={x} x2={x} y2={y} strokeWidth={2.4} />
          ))}
          <path d={path(shapes.entry, shapes.exit)} fill="#b9695f" />
          {e.type === 'lever' && (
            <line
              x2={reach * Math.cos((turn * Math.PI) / 180)}
              y2={reach * Math.sin((turn * Math.PI) / 180)}
              strokeWidth={2.4}
            />
          )}
          <circle r={thin * 1.3} fill={FILL.steel} />
        </g>
        {e.type === 'deadbeat' && (
          <g data-action="balance">
            <line y2={-e.pendulum} strokeWidth={2} />
            <circle cy={-e.pendulum} r={e.bob} fill={FILL.brass} />
          </g>
        )}
      </g>
      {e.type === 'lever' && (
        <g transform={`translate(${balance.x} ${balance.y})`}>
          <g data-action="balance">
            <path
              d={path(circle(e.balanceRadius), circle(e.balanceRadius - rim))}
              fill={FILL.brass}
              fillRule="evenodd"
            />
            {[0, 60, 120].map((a) => (
              <line
                key={a}
                x1={-e.balanceRadius + rim}
                x2={e.balanceRadius - rim}
                transform={`rotate(${a})`}
                strokeWidth={2}
              />
            ))}
          </g>
        </g>
      )}
    </>
  );
}

function HandInk({ hand }: { hand: HandPart }) {
  const l = hand.length;
  const w = l * { hour: 0.045, minute: 0.026, second: 0.009 }[hand.shows];
  return (
    <g data-hand={`${hand.shows} ${hand.arborId} ${hand.faces}`}>
      <path
        d={`M${w * 0.7} ${-l * 0.16}L${w} ${l * 0.72}L0 ${l}L${-w} ${l * 0.72}L${-w * 0.7} ${-l * 0.16}Z`}
        fill={hand.shows === 'second' ? '#b0472a' : '#5b7285'}
      />
    </g>
  );
}

/** Any part, at its arbor. */
export const PartInk = memo(function PartInk({ design, part }: { design: Design; part: Part }) {
  const arbor = design.arbors.find((a) => a.id === part.arborId);
  if (!arbor) return null;
  if (arbor.lying) return <LyingInk design={design} arbor={arbor} part={part} />;
  const drawing = (() => {
    switch (part.kind) {
      case 'gear':
        return <GearInk gear={part} bore={boreOf(design, part.arborId)} />;
      case 'planetary':
        return <PlanetaryInk p={part} />;
      case 'escapement':
        return <EscapementInk design={design} e={part} />;
      case 'hand':
        return <HandInk hand={part} />;
      case 'motor':
        return (
          <>
            <circle r={33} fill="#c9c0b5" />
            <circle r={27} fill="none" />
          </>
        );
      case 'brake':
        return (
          <g data-spin={part.arborId}>
            <circle r={50} fill={FILL.steel} />
            <path d="M-50 0H50M0 -50V50" />
          </g>
        );
      case 'spring':
        return (
          <g data-spin={part.arborId}>
            <circle r={part.radius} fill={FILL.brass} />
            <path className="coil" d={coil(part.radius)} fill="none" />
          </g>
        );
      case 'weight':
        return (
          <g data-spin={part.arborId}>
            <circle r={part.drum + 3} fill={FILL.brass} />
            <circle r={part.drum} fill="none" strokeDasharray="4 3" />
          </g>
        );
    }
  })();
  return <g transform={`translate(${arbor.x} ${arbor.y})`}>{drawing}</g>;
});

const coil = (radius: number) =>
  Array.from({ length: 200 }, (_, i) => {
    const t = i / 199;
    const r = radius * (0.2 + 0.74 * t);
    const a = t * 9 * 2 * Math.PI;
    return `${i === 0 ? 'M' : 'L'}${(r * Math.cos(a)).toFixed(3)} ${(r * Math.sin(a)).toFixed(3)}`;
  }).join('');

const DEG = 180 / Math.PI;
/** Turns everything on a drawing to where the simulation has it. */
export function pose(root: Element) {
  const turn = (e: Element, radians: number) =>
    e.setAttribute('transform', `rotate(${(radians * DEG).toFixed(3)})`);
  for (const e of root.querySelectorAll<SVGElement>('[data-spin]'))
    turn(e, simulation.angle(e.dataset.spin ?? ''));
  const { action } = simulation;
  for (const e of root.querySelectorAll<SVGElement>('[data-action]'))
    turn(e, action[e.dataset.action as 'wheel' | 'lever' | 'balance']);
  for (const e of root.querySelectorAll<SVGElement>('[data-hand]')) {
    const [shows, arbor, faces] = (e.dataset.hand ?? '').split(' ') as ['hour', string, 'up' | 'down'];
    turn(e, simulation.hand(shows, arbor, faces) * (faces === 'up' ? -1 : 1));
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-planet]')) {
    const [sun = '', out = '', ns, np, at] = (e.dataset.planet ?? '').split(' ');
    const [zs, zp, a] = [Number(ns), Number(np), Number(at)];
    turn(e, Math.PI - Math.PI / zp + a - ((simulation.angle(sun) - simulation.angle(out) - a) * zs) / zp);
  }
}

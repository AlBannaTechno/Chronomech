import type { CrownPart, RotorPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { innerWheel, polar } from '../../engine/parts/calendar';
import { crownWorks } from '../../engine/parts/crown';
import { rotorShape } from '../../engine/parts/rotor';
import { analyse } from '../../state/analysis';
import { Moving } from './calendar';
import type { Drawing } from './drawing';
import { BLUED, CAST, FILL, facePath, path } from './paint';

export const crown: Drawing<CrownPart> = {
  plan: ({ part: p, design }) => {
    const { module, middle, distance, meet, pinion, stem, crown: knob, slider } = crownWorks(p);
    const click: Vec2[] = [
      [p.radius * 1.02, 0],
      [p.radius * 1.5, p.radius * 0.5],
      [p.radius * 1.62, p.radius * 0.36],
    ];
    // It lets the ratchet turn the way that the mainspring runs, and never back.
    const side = analyse(design).train.way(p.arborId);
    return (
      <>
        <Moving part={p} name="ratchet">
          <path
            d={facePath(innerWheel(p.teeth, module, p.width), p.radius * 0.2)}
            fill={FILL.steel}
            fillRule="evenodd"
          />
          <rect
            {...{ x: -p.radius * 0.16, y: -p.radius * 0.16 }}
            width={p.radius * 0.32}
            height={p.radius * 0.32}
            fill={BLUED}
          />
        </Moving>
        <path d={path(click)} transform={`rotate(${p.direction + 130}) scale(1 ${-side})`} fill={BLUED} />
        <g transform={`rotate(${p.direction})`}>
          <path d={path(toothed(meet - pinion * 0.6, meet + pinion * 0.6, pinion, 1))} fill={FILL.steel} />
          <Ribs id={p.id} name="winding" r={pinion} from={meet - pinion * 0.6} to={meet + pinion * 0.45} />
          <g data-live={`${p.id} out`}>
            <rect
              {...{ x: meet - pinion * 1.6, y: -stem, width: p.length - meet + pinion * 1.6 }}
              height={2 * stem}
              fill={FILL.steel}
            />
            <path d={path(toothed(slider.from, slider.to, slider.radius, -1))} fill={FILL.steel} />
            <Ribs id={p.id} name="stem" r={slider.radius} from={slider.from + pinion * 0.15} to={slider.to} />
            <rect
              x={p.length - knob * 0.55}
              y={-knob}
              width={knob * 1.1}
              height={2 * knob}
              rx={knob * 0.16}
              fill={FILL.brass}
            />
            <Ribs
              {...{ id: p.id, name: 'stem', r: knob, count: 9 }}
              {...{ from: p.length - knob * 0.42, to: p.length + knob * 0.42 }}
            />
          </g>
        </g>
        <g transform={place(polar(distance, p.direction))}>
          <Moving part={p} name="wheel">
            <path
              d={facePath(innerWheel(middle, module, p.width), module * 3)}
              fill={FILL.steel}
              fillRule="evenodd"
            />
          </Moving>
          <circle r={module * 5} fill={BLUED} />
        </g>
      </>
    );
  },
  bars: (p) => [{ low: -p.width / 2, high: p.width / 2, r: p.radius, fill: FILL.steel }],
  live: (p, what, _design, { motion }) => {
    const now = motion(p.id);
    if (what === 'out') return `translate(${crownWorks(p).pull * (now.out ?? 0)} 0)`;
    const [name = '', r, share] = what.split(':');
    return `translate(0 ${ribAt(Number(r), Number(share), now[name] ?? 0)})`;
  },
};

/** How far a rib on something round is from the middle, seen from the side, once it has turned. */
const ribAt = (r: number, share: number, angle: number) => {
  const half = share - angle / Math.PI;
  return r * Math.sin((half - Math.floor(half) - 0.5) * Math.PI);
};
/** Ribs or teeth on something round that lies flat along x. They wander as it turns. */
function Ribs(props: { id: string; name: string; r: number; from: number; to: number; count?: number }) {
  const { id, name, r, from, to, count = 5 } = props;
  return Array.from({ length: count }, (_, i) => (
    <line
      key={i}
      data-live={`${id} ${name}:${r}:${(i + 0.5) / count}`}
      {...{ x1: from, x2: to }}
      transform={`translate(0 ${ribAt(r, (i + 0.5) / count, 0)})`}
    />
  ));
}
/** A pinion from the side, with teeth on one of its faces that hold on to the other pinion. */
function toothed(from: number, to: number, r: number, side: 1 | -1): Vec2[] {
  const [flat, face] = side > 0 ? [from, to] : [to, from];
  const deep = r * 0.16;
  const teeth = Array.from({ length: 4 }, (_, i): Vec2[] => {
    const [a, b] = [-r + (i * r) / 2, -r + ((i + 1) * r) / 2];
    return [
      [face, a],
      [face - side * deep, a + (b - a) * 0.12],
      [face - side * deep, b],
    ];
  });
  return [[flat, r], [flat, -r], ...teeth.flat(), [face - side * deep, r]];
}
const place = ({ x, y }: { x: number; y: number }) => `translate(${x} ${y})`;

export const rotor: Drawing<RotorPart> = {
  plan: ({ part: p }) => {
    const { rim, web, windows, hub } = rotorShape(p.radius);
    return (
      <>
        <Moving part={p} name="rotor">
          <path d={path(web, ...windows)} fill={FILL.steel} fillRule="evenodd" />
          <path d={path(rim)} fill={CAST} />
        </Moving>
        <circle r={hub} fill={FILL.steel} />
        <circle r={hub * 0.6} fill="none" />
      </>
    );
  },
  bars: (p) => {
    const half = p.width / 2;
    return [
      { low: half * 0.3, high: half, r: p.radius * 0.8, fill: FILL.steel },
      { low: -half, high: half, r: p.radius, from: p.radius * 0.8, fill: CAST },
    ];
  },
};

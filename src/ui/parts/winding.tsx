import type { CrownPart, RotorPart } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { innerWheel, polar } from '../../engine/parts/calendar';
import { crownWorks } from '../../engine/parts/crown';
import { rotorShape } from '../../engine/parts/rotor';
import { Moving } from './calendar';
import type { Drawing } from './drawing';
import { BLUED, CAST, FILL, facePath, path } from './paint';

export const crown: Drawing<CrownPart> = {
  plan: ({ part: p }) => {
    const { module, middle, distance, meet, pinion, stem, crown: knob } = crownWorks(p);
    const click: Vec2[] = [
      [p.radius * 1.02, 0],
      [p.radius * 1.5, p.radius * 0.5],
      [p.radius * 1.62, p.radius * 0.36],
    ];
    const ridges = Array.from({ length: 9 }, (_, i) => knob * Math.sin(((i - 4) / 9) * Math.PI));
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
        <path d={path(click)} transform={`rotate(${p.direction + 130})`} fill={BLUED} />
        <g transform={`rotate(${p.direction})`}>
          <rect
            x={meet - pinion * 0.6}
            y={-stem}
            width={p.length - meet + pinion * 0.6}
            height={2 * stem}
            fill={FILL.steel}
          />
          <rect
            x={meet - pinion * 0.5}
            y={-pinion}
            width={pinion * 1.1}
            height={2 * pinion}
            fill={FILL.steel}
          />
          <rect
            x={p.length - knob * 0.55}
            y={-knob}
            width={knob * 1.1}
            height={2 * knob}
            rx={knob * 0.16}
            fill={FILL.brass}
          />
          {ridges.map((y) => (
            <line key={y} x1={p.length - knob * 0.42} x2={p.length + knob * 0.42} y1={y} y2={y} />
          ))}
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
};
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

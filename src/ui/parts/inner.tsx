import type { ReactNode } from 'react';
import type { Design, Part } from '../../engine/design';
import { innerOf } from '../../engine/inner';
import { anglesOf, type Cog, cogRadius, gearOf, type InnerTrain } from '../../engine/parts/inner';
import { AT_START } from '../../engine/parts/types';
import type { Pane } from '../pane';
import { CAST, FILL, facePath } from './paint';

/** One wheel inside of a part, seen from above, at its place on the drawing. */
export function CogInk({ partId, train, cog }: { partId: string; train: InnerTrain; cog: Cog }) {
  const angle = anglesOf(train, AT_START, () => 0)[cog.name] ?? 0;
  const gear = gearOf(cog);
  const own = train.pins.find((p) => p.name === cog.name);
  return (
    <g transform={`translate(${cog.x} ${cog.y})`}>
      <g data-motion={`${partId} ${cog.name}`} transform={`rotate(${((angle * 180) / Math.PI).toFixed(3)})`}>
        <path d={facePath(gear, cog.bore)} fill={FILL[gear.material]} fillRule="evenodd" />
        {train.rollers
          ?.filter((r) => r.on === cog.name)
          .map((r) => (
            <rect
              key={r.angle}
              {...{ x: r.from - r.half, y: -r.radius, width: 2 * r.half, height: 2 * r.radius }}
              fill={CAST}
              transform={`rotate(${(r.angle * 180) / Math.PI})`}
            />
          ))}
      </g>
      {own && <circle r={own.radius} fill={FILL.steel} />}
    </g>
  );
}

/** All wheels inside of a part, the lowest first. */
export function InnerInk({ design, part }: { design: Design; part: Part }): ReactNode {
  const train = innerOf(design, part.id);
  return [...(train?.cogs ?? [])]
    .sort((a, b) => a.at - b.at)
    .map((cog) => <CogInk key={cog.name} partId={part.id} train={train as InnerTrain} cog={cog} />);
}

/** One of these wheels in the section, cut through its middle. */
export function InnerCut({ cog, x, pane }: { cog: Cog; x: number; pane: Pane }) {
  const { k } = pane.eye;
  const { module, material } = gearOf(cog);
  const r = cogRadius(cog);
  const a = pane.project({ x: x - r, y: cog.at + cog.width / 2 });
  const [width, height, teeth] = [2 * r * k, Math.max(1.5, cog.width * k), 2.2 * module * k];
  return (
    <>
      <rect x={a.x} y={a.y} width={width} height={height} fill={FILL[material]} />
      {[a.x, a.x + width - teeth].map((from) => (
        <rect key={from} className="teeth" x={from} y={a.y} width={teeth} height={height} />
      ))}
    </>
  );
}

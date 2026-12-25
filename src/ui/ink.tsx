import { memo } from 'react';
import { lyingSpan } from '../engine/compose';
import type { Arbor, Design, Part, Plate } from '../engine/design';
import { plateOutline, plateReach, windowsOf } from '../engine/outline';
import { simulation } from '../state/simulation';
import { PlanOf, SideOf } from './parts';
import { FILL, hairspring, path } from './parts/paint';

export { GearInk } from './parts/gear';
export { FILL, path };

export const PlateInk = memo(function PlateInk({ plate, design }: { plate: Plate; design?: Design }) {
  const r = plateReach(plate);
  const windows = design && plate.role === 'dial' ? windowsOf(design, plate) : [];
  // Marks that would run over an opening are left out.
  const open = (x: number, y: number) =>
    windows.some((w) => {
      const [xs, ys] = [w.map((p) => p[0]), w.map((p) => p[1])];
      return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys);
    });
  return (
    <g transform={`translate(${plate.x} ${plate.y})`}>
      <path
        d={path(plateOutline(plate), ...windows)}
        fill={plate.role === 'dial' ? '#f4ede1' : FILL[plate.material]}
        fillRule="evenodd"
      />
      {plate.role === 'dial' &&
        Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI;
          const from = r * (i % 5 === 0 ? 0.84 : 0.93);
          const [c, s] = [Math.cos(a), Math.sin(a)];
          if (open(from * c, from * s)) return null;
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

/** An arbor that lies flat, or something on it. */
export function LyingInk({ design, arbor, part }: { design: Design; arbor: Arbor; part?: Part }) {
  const { from, to } = lyingSpan(design, arbor);
  const r = arbor.diameter / 2;
  return (
    <g transform={`translate(${arbor.x} ${arbor.y}) rotate(${arbor.lying?.angle ?? 0})`}>
      {part ? (
        <SideOf design={design} part={part} />
      ) : (
        <>
          <rect x={from} y={-r} width={to - from} height={2 * r} fill={FILL.steel} />
          <path className="pitch" d={`M${from - r} 0H${to + r}`} />
        </>
      )}
    </g>
  );
}

/** Any part, at its arbor. */
export const PartInk = memo(function PartInk({ design, part }: { design: Design; part: Part }) {
  const arbor = design.arbors.find((a) => a.id === part.arborId);
  if (!arbor) return null;
  if (arbor.lying) return <LyingInk design={design} arbor={arbor} part={part} />;
  return (
    <g transform={`translate(${arbor.x} ${arbor.y})`}>
      <PlanOf design={design} part={part} />
    </g>
  );
});

const DEG = 180 / Math.PI;
/** Turns everything on a drawing to where the simulation has it. */
export function pose(root: Element) {
  const turn = (e: Element, radians: number) =>
    e.setAttribute('transform', `rotate(${((radians * DEG) % 360).toFixed(3)})`);
  for (const e of root.querySelectorAll<SVGElement>('[data-spin]'))
    turn(e, simulation.angle(e.dataset.spin ?? ''));
  for (const e of root.querySelectorAll<SVGElement>('[data-geared]')) {
    const [start, ...bodies] = (e.dataset.geared ?? '').split(' ');
    let angle = Number(start);
    for (let i = 0; i < bodies.length; i += 2)
      angle += simulation.position(bodies[i] as string) * Number(bodies[i + 1]);
    turn(e, angle);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-action]')) {
    const [what, id = '', arborId = ''] = (e.dataset.action ?? '').split(' ');
    turn(e, simulation.action({ id, arborId })[what as 'wheel' | 'lever' | 'balance']);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-motion]')) {
    const [id = '', name = ''] = (e.dataset.motion ?? '').split(' ');
    const angle = simulation.motionOf(id)[name];
    if (angle !== undefined) turn(e, angle);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-hairspring]')) {
    const [id = '', arborId = '', radius] = (e.dataset.hairspring ?? '').split(' ');
    e.setAttribute('d', hairspring(Number(radius), simulation.action({ id, arborId }).balance));
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-hand]')) {
    const [shows, arbor, faces] = (e.dataset.hand ?? '').split(' ') as ['hour', string, 'up' | 'down'];
    turn(e, simulation.hand(shows, arbor, faces) * (faces === 'up' ? -1 : 1));
  }
}

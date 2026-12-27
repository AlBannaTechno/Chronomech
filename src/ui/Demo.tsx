import { useEffect, useRef, useState } from 'react';
import { standOf } from '../engine/base';
import { caseOf, hasCrown } from '../engine/case';
import type { Design } from '../engine/design';
import type { Demo as Shown } from '../engine/examples/demos';
import { demoOf } from '../engine/examples/demos';
import { Simulation } from '../state/simulation';
import { BaseInk, CaseInk, LyingInk, PartInk, PlateInk, pose, RailInk } from './ink';

/** How wide a demo is for its height. */
const SHAPE = 1.7;

/** Points along the outline of a shape, in its own units. */
const outline = (shape: SVGGeometryElement) => {
  const length = shape.getTotalLength();
  return Array.from({ length: 32 }, (_, i) => shape.getPointAtLength((i / 32) * length));
};

/** The box around everything on a drawing, wherever it gets to in the first seconds. */
function roomFor(g: SVGGElement, design: Design, pace: number) {
  const ahead = new Simulation();
  const shapes = [...g.querySelectorAll<SVGGeometryElement>('path, circle, rect, line')].map((shape) => ({
    shape,
    points: outline(shape),
  }));
  const [low, high] = [
    { x: Number.POSITIVE_INFINITY, y: Number.POSITIVE_INFINITY },
    { x: Number.NEGATIVE_INFINITY, y: Number.NEGATIVE_INFINITY },
  ];
  for (let i = 0; i < 24; i++) {
    ahead.play(design, 0.5, pace);
    pose(g, ahead);
    const home = g.getCTM()?.inverse();
    for (const { shape, points } of shapes) {
      const own = shape.getCTM();
      if (!own || !home) continue;
      const m = home.multiply(own);
      for (const p of points) {
        const [x, y] = [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f];
        [low.x, low.y] = [Math.min(low.x, x), Math.min(low.y, y)];
        [high.x, high.y] = [Math.max(high.x, x), Math.max(high.y, y)];
      }
    }
  }
  return { x: low.x, y: low.y, width: high.x - low.x, height: high.y - low.y };
}

/** A small mechanism that moves and shows what a tool is for. Nothing for tools that make nothing. */
export function Demo({ of }: { of: string }) {
  const demo = demoOf(of);
  return demo && <Moving key={of} demo={demo} />;
}

function Moving({ demo }: { demo: Shown }) {
  const ink = useRef<SVGGElement>(null);
  const [box, setBox] = useState<string>();
  const { design, show, pace = 1, frame, wind, press } = demo;

  useEffect(() => {
    const g = ink.current;
    if (!g) return;
    const { x, y, width, height } = roomFor(g, design, pace);
    const h = Math.max(height, width / SHAPE) * 1.12;
    const w = h * SHAPE;
    setBox(`${x + width / 2 - w / 2} ${-(y + height / 2) - h / 2} ${w} ${h}`);
  }, [design, pace]);

  useEffect(() => {
    const own = new Simulation();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = performance.now();
    let since = 0;
    let shown = 0;
    let request = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
      last = now;
      since -= dt;
      if (wind && since <= 0) {
        since = 1.6;
        const spring = design.parts.find((p) => p.kind === 'spring');
        if (spring) own.windUp(spring.arborId);
      }
      own.play(design, still ? 0 : dt, pace);
      if (press) {
        const before = shown;
        shown = (shown + dt) % press.every;
        const key = press.keys.find(([at]) => before < at && shown >= at)?.[1];
        for (const p of key ? design.parts : []) if (show?.includes(p.name)) own.push(p.id, key as string);
      }
      if (ink.current) pose(ink.current, own);
      if (!still) request = requestAnimationFrame(loop);
    };
    request = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(request);
  }, [design, pace, wind, press, show]);

  const parts = design.parts
    .filter((p) => !show || show.includes(p.name))
    .sort((p, q) => Number(p.kind === 'hand') - Number(q.kind === 'hand') || p.at - q.at);
  const plates = frame ? [...design.plates].sort((p, q) => p.z - q.z) : [];
  const [stand, shell] = [standOf(design), caseOf(design)];
  const below = plates.filter((p) => p.role !== 'bridge');
  return (
    <svg className="demo" viewBox={box ?? '0 0 1 1'} aria-hidden="true">
      <g className="ink" transform="scale(1 -1)">
        <g ref={ink}>
          {stand && (
            <g className="plate">
              <BaseInk stand={stand} />
            </g>
          )}
          <g className="plate">
            <RailInk design={design} />
          </g>
          {shell && (
            <g className="plate">
              <CaseInk shell={shell} crowned={hasCrown(design)} />
            </g>
          )}
          {below.map((p) => (
            <g key={p.id} className="plate">
              <PlateInk plate={p} design={design} />
            </g>
          ))}
          {design.arbors.map((a) => a.lying && <LyingInk key={a.id} design={design} arbor={a} />)}
          {parts.map((p) => (
            <PartInk key={p.id} design={design} part={p} />
          ))}
          {plates
            .filter((p) => p.role === 'bridge')
            .map((p) => (
              <g key={p.id} className="plate" fillOpacity={0.8}>
                <PlateInk plate={p} design={design} />
              </g>
            ))}
        </g>
      </g>
    </svg>
  );
}

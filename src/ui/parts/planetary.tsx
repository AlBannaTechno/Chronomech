import { type PlanetaryPart, ringOfPlanetary } from '../../engine/design';
import { gearOutline, ringOutline, STANDARD_PRESSURE_ANGLE } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { ringFor } from '../../engine/parts/planetary';
import { metalsOf } from '../../engine/strong/sets';
import type { Drawing } from './drawing';
import { FILL, geared, path } from './paint';

const TAU = Math.PI * 2;

function Plan({ part: p }: { part: PlanetaryPart }) {
  const tooth = (teeth: number) => ({ teeth, module: p.module, pressureAngle: STANDARD_PRESSURE_ANGLE });
  const teeth = ringOfPlanetary(p);
  const metals = metalsOf(p);
  const outer = (p.module * teeth) / 2 + 3.4 * p.module;
  const orbit = (p.module * (p.sun + p.planet)) / 2;
  const [s, r] = [p.sun, ringFor(p)];
  const ring = (
    <path
      d={path(circle(outer, 160), ringOutline(tooth(teeth)))}
      fillRule="evenodd"
      fill={FILL[metals.ring]}
    />
  );
  return (
    <>
      {p.ringId ? <g data-geared={geared(0, [p.outId, (s + r) / r], [p.arborId, -s / r])}>{ring}</g> : ring}
      <g data-spin={p.arborId}>
        <path d={path(gearOutline(tooth(p.sun)))} fill={FILL[metals.sun]} />
      </g>
      <g data-spin={p.outId}>
        {Array.from({ length: p.planets }, (_, i) => {
          const a = (i * TAU) / p.planets;
          const times = p.sun / p.planet;
          // A gap of the planet meets a tooth of the sun, wherever the planet is.
          const start = Math.PI - Math.PI / p.planet + a + a * times;
          return (
            <g key={a} transform={`translate(${orbit * Math.cos(a)} ${orbit * Math.sin(a)})`}>
              <g data-geared={geared(start, [p.arborId, -times], [p.outId, times])}>
                <path d={path(gearOutline(tooth(p.planet)))} fill={FILL[metals.planet]} />
                {p.step !== undefined && (
                  <path d={path(gearOutline(tooth(p.step)))} fill={FILL[p.material ?? 'bronze']} />
                )}
              </g>
            </g>
          );
        })}
      </g>
    </>
  );
}

export const planetary: Drawing<PlanetaryPart> = {
  plan: Plan,
  bars: (p) => [
    {
      ...{ low: -p.width / 2, high: p.width / 2, fill: FILL[metalsOf(p).ring] },
      r: (p.module * ringOfPlanetary(p)) / 2 + 3.4 * p.module,
    },
  ],
};

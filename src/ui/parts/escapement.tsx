import type { Design, EscapementPart } from '../../engine/design';
import { escapeWheelOutline, palletShapes } from '../../engine/escapement';
import { circle, spokeWindows } from '../../engine/outline';
import { balanceRim, escapementPoints, escapementSpec } from '../../engine/regulator';
import { analyse } from '../../state/analysis';
import type { CutProps, Drawing } from './drawing';
import { FILL, LINING, path } from './paint';

function Plan({ design, part: e }: { design: Design; part: EscapementPart }) {
  const spec = escapementSpec(e);
  const { lever, balance } = escapementPoints(e);
  // The teeth lean the way the wheel turns.
  const way = analyse(design).train.way(e.arborId);
  const shapes = palletShapes(spec, way);
  const root = spec.radius * (e.type === 'lever' ? 0.62 : 0.68);
  const thin = e.radius / 15;
  const turn = (Math.atan2(balance.y - lever.y, balance.x - lever.x) * 180) / Math.PI;
  const reach = (Math.hypot(balance.x - lever.x, balance.y - lever.y) * 5) / 6;
  const rim = balanceRim(e.balanceRadius).width;
  const action = (what: 'wheel' | 'lever' | 'balance') => ({ 'data-action': `${what} ${e.id} ${e.arborId}` });
  return (
    <>
      <g {...action('wheel')}>
        <path
          d={path(escapeWheelOutline(spec, way), ...spokeWindows(root * 0.25, root, 4, thin * 1.4, 0))}
          fill={FILL.steel}
          fillRule="evenodd"
        />
      </g>
      <g transform={`translate(${lever.x} ${lever.y})`}>
        <g {...action('lever')}>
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
          <g {...action('balance')}>
            <line y2={-e.pendulum} strokeWidth={2} />
            <circle cy={-e.pendulum} r={e.bob} fill={FILL.brass} />
          </g>
        )}
      </g>
      {e.type === 'lever' && (
        <g transform={`translate(${balance.x} ${balance.y})`}>
          <g {...action('balance')}>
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

/** The balance in the section, with its rim. */
function Cut({ part, staff, x, pane }: CutProps<EscapementPart>) {
  const { k } = pane.eye;
  const box = (key: string, middle: number, wide: number, at: number, high: number, fill: string) => {
    const a = pane.project({ x: middle - wide, y: at + high });
    const height = Math.max(1.5, 2 * high * k);
    return <rect key={key} x={a.x} y={a.y} width={2 * wide * k} height={height} fill={fill} />;
  };
  if (!staff.id.endsWith('/balance')) {
    const lever = staff.id.endsWith('/lever');
    const wide = part.radius * (lever ? 0.6 : 1);
    return box('', x, wide, part.at, part.width / 2, lever ? LINING : FILL.steel);
  }
  const r = part.balanceRadius;
  const half = 0.08 * r;
  return (
    <>
      {box('arm', x, r, part.balanceAt, half * 0.4, FILL.brass)}
      {[-1, 1].map((side) =>
        box(String(side), x + side * r * 0.94, r * 0.06, part.balanceAt, half, FILL.brass),
      )}
    </>
  );
}

export const escapement: Drawing<EscapementPart> = {
  plan: Plan,
  bars: (p) => [{ low: -p.width / 2, high: p.width / 2, r: p.radius, fill: FILL.steel }],
  cut: Cut,
};

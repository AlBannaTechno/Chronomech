import type { Design, EscapementPart } from '../../engine/design';
import { escapeWheelOutline, palletShapes } from '../../engine/escapement';
import { circle, spokeWindows } from '../../engine/outline';
import { innerWheel } from '../../engine/parts/calendar';
import { cageShape, pointer } from '../../engine/parts/escapement';
import { balanceRim, cageOf, escapementPoints, escapementSpec } from '../../engine/regulator';
import { analyse } from '../../state/analysis';
import type { CutProps, Drawing } from './drawing';
import { BLUED, FILL, facePath, hairspring, LINING, path } from './paint';

/** A tourbillon: the cage turns with its arbor and carries all the rest, over a wheel that stands still. */
function Plan({ design, part: e }: { design: Design; part: EscapementPart }) {
  const cage = cageOf(e);
  if (!cage) return <Action design={design} part={e} />;
  const { module, roll, wheel, radius } = cage;
  const arm = path(...cageShape(radius));
  return (
    <>
      <path
        d={facePath(innerWheel(e.fixedTeeth ?? 0, module, e.width, 0), e.radius * 0.6)}
        fill={FILL.brass}
        fillRule="evenodd"
      />
      <g data-spin={e.arborId}>
        <path d={arm} fill={FILL.steel} fillRule="evenodd" fillOpacity={0.55} />
        <g transform={`translate(${wheel.x} ${wheel.y})`}>
          <Action design={design} part={e} />
          <circle r={(module * roll) / 2} fill={FILL.steel} />
        </g>
        <path d={path(pointer(radius))} fill={BLUED} />
      </g>
    </>
  );
}

function Action({ design, part: e }: { design: Design; part: EscapementPart }) {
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
          <path
            className="coil"
            fill="none"
            data-hairspring={`${e.id} ${e.arborId} ${e.balanceRadius * 0.52}`}
            d={hairspring(e.balanceRadius * 0.52, 0)}
          />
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
  const cage = cageOf(part);
  if (cage) {
    const { width: w, balanceAt, balanceRadius: r } = part;
    const { radius, fixed, floor, high, module, wheel } = cage;
    const off = Math.hypot(wheel.x, wheel.y);
    return (
      <>
        {box('fixed', x, (module * (part.fixedTeeth ?? 0)) / 2, fixed, w / 2, FILL.brass)}
        {box('floor', x, radius, floor - w / 2, w / 2, FILL.steel)}
        {[-1, 1].map((side) =>
          box(
            `post${side}`,
            x + side * radius * 0.96,
            w * 0.6,
            (floor + high) / 2,
            (high - floor) / 2,
            FILL.steel,
          ),
        )}
        {box('wheel', x - off, part.radius, part.at, w / 2, FILL.steel)}
        {box('pinion', x - off, w * 0.9, (fixed + part.at) / 2, (part.at - fixed) / 2 + w / 2, FILL.steel)}
        {box('balance', x, r, balanceAt, 0.08 * r, FILL.brass)}
        {box('staff', x, w * 0.3, (floor + high) / 2, (high - floor) / 2, FILL.steel)}
        {box('roof', x, radius, high - w / 2, w / 2, FILL.steel)}
      </>
    );
  }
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

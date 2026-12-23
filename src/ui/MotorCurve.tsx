import type { Drivetrain } from '../engine/drivetrain';
import { useStore } from '../state/store';
import { fixed } from './format';

const W = 248;
const H = 132;
const LEFT = 30;
const BOTTOM = 18;
const TOP = 10;

/**
 * Torque against speed for the motor. The machine always settles where the motor line
 * crosses the load line, so the chart shows at a glance how close it is to stalling.
 */
export function MotorCurve({ train }: { train: Drivetrain }) {
  const { running, throttle, loadTorque } = useStore();
  const reading = useStore((s) => s.telemetry.shafts[train.machine.motor.shaftId]);
  const { stallTorque, noLoadRpm } = train.machine.motor;
  const drive = running ? throttle : 0;
  const load = train.reflectedLoad(loadTorque);

  const yMax = stallTorque * 1.2;
  const x = (rpm: number) => LEFT + (rpm / noLoadRpm) * (W - LEFT - 6);
  const y = (torque: number) =>
    H - BOTTOM - (Math.min(yMax, Math.max(0, torque)) / yMax) * (H - BOTTOM - TOP);
  const rpm = Math.abs(reading?.rpm ?? 0);
  const torque = reading?.torque ?? 0;
  const loadLabelAbove = load < yMax * 0.75;

  return (
    <figure className="curve">
      <figcaption>Motor torque against speed</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Motor at ${fixed(rpm, 0)} rpm and ${fixed(torque, 2)} newton metres. The load needs ${fixed(load, 2)}.`}
      >
        {[0, 0.4, 0.8, 1.2].map((t) => (
          <g key={t}>
            <line className="grid" x1={LEFT} x2={W - 6} y1={y(t)} y2={y(t)} />
            <text x={LEFT - 6} y={y(t) + 4} textAnchor="end">
              {fixed(t, 1)}
            </text>
          </g>
        ))}
        {[0, 2000, 4000, 6000].map((r) => (
          <text
            key={r}
            x={x(r)}
            y={H - 3}
            textAnchor={r === 0 ? 'start' : r === noLoadRpm ? 'end' : 'middle'}
          >
            {fixed(r, 0)}
          </text>
        ))}
        <line className="motor" x1={x(0)} y1={y(stallTorque * drive)} x2={x(noLoadRpm * drive)} y2={y(0)} />
        <line className="load" x1={x(0)} x2={x(noLoadRpm)} y1={y(load)} y2={y(load)} />
        <text className="name" x={W - 6} y={y(load) + (loadLabelAbove ? -6 : 15)} textAnchor="end">
          Load
        </text>
        {drive > 0.45 && (
          <text className="name" x={x(noLoadRpm * drive * 0.2) + 8} y={y(stallTorque * drive * 0.8) - 2}>
            Motor
          </text>
        )}
        <circle cx={x(rpm)} cy={y(torque)} r={5} />
      </svg>
      <p>N·m against rpm. The dot is where the motor is running now.</p>
    </figure>
  );
}

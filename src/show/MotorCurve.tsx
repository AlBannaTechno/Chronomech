import type { MotorPart } from '../engine/design';
import { headroom } from '../engine/spine';
import { analyse } from '../state/analysis';
import { useReadings } from '../state/readings';
import { useShow } from '../state/show';
import { useStore } from '../state/store';
import { fixed, significant, torque } from '../ui/format';

const W = 248;
const H = 132;
const LEFT = 34;
const BOTTOM = 18;
const TOP = 10;

/** A round number near a quarter of something, for the lines of a chart. */
function stepFor(most: number): number {
  const size = 10 ** Math.floor(Math.log10(most / 3));
  return size * ([1, 2, 5, 10].findLast((n) => n * size <= most / 2.4) ?? 1);
}
const marks = (most: number) => {
  const step = stepFor(most);
  return Array.from({ length: Math.floor(most / step + 1e-6) + 1 }, (_, i) => i * step);
};

/**
 * Force against speed for a motor. It always settles where its line meets what the load asks for, so the chart
 * shows at a glance how close it is to standing still.
 */
export function MotorCurve({ motor }: { motor: MotorPart }) {
  const design = useStore((s) => s.design);
  const running = useStore((s) => s.running);
  const { power, load: share } = useShow((s) => s.trial);
  // What the loads ask of it, where they are ones that can be known without running it.
  const spare = headroom(design, analyse(design).train);
  const needed = spare === null ? null : (motor.torque / spare) * share;
  const reading = useReadings((r) => r.arbors[motor.arborId]);
  const drive = running ? power : 0;
  const [rpm, load] = [Math.abs(reading?.rpm ?? 0), Math.abs(reading?.torque ?? 0)];
  const most = motor.torque * 1.15;
  // A small motor is read in smaller units.
  const [, unit] = torque(motor.torque);
  const size = Number(torque(motor.torque)[0].replaceAll(',', '')) / motor.torque;
  const x = (v: number) => LEFT + (v / motor.rpm) * (W - LEFT - 18);
  const y = (t: number) => H - BOTTOM - (Math.min(most, Math.max(0, t)) / most) * (H - BOTTOM - TOP);
  return (
    <figure className="curve">
      <figcaption>Force of the motor against its speed</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`The motor turns at ${fixed(rpm, 0)} rpm with ${significant(load * size)} ${unit}.`}
      >
        {marks(motor.torque).map((t) => (
          <g key={t}>
            <line className="grid" x1={LEFT} x2={W - 6} y1={y(t)} y2={y(t)} />
            <text x={LEFT - 6} y={y(t) + 4} textAnchor="end">
              {Number((t * size).toPrecision(3))}
            </text>
          </g>
        ))}
        {marks(motor.rpm).map((r) => (
          <text key={r} x={x(r)} y={H - 3} textAnchor="middle">
            {fixed(r, 0)}
          </text>
        ))}
        <line className="motor" x1={x(0)} y1={y(motor.torque * drive)} x2={x(motor.rpm * drive)} y2={y(0)} />
        {drive > 0.45 && (
          <text className="name" x={x(motor.rpm * drive * 0.2) + 8} y={y(motor.torque * drive * 0.8) - 2}>
            Motor
          </text>
        )}
        {needed !== null && (
          <>
            <line className="load" x1={x(0)} x2={x(motor.rpm)} y1={y(needed)} y2={y(needed)} />
            <text
              className="name"
              x={W - 6}
              y={y(needed) + (needed < most * 0.75 ? -6 : 15)}
              textAnchor="end"
            >
              Load
            </text>
          </>
        )}
        <circle cx={x(Math.min(rpm, motor.rpm))} cy={y(load)} r={5} />
      </svg>
      <p>{unit} against rpm. The dot is where the motor is running now.</p>
    </figure>
  );
}

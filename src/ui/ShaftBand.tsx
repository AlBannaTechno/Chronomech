import type { CSSProperties } from 'react';
import type { Drivetrain } from '../engine/drivetrain';
import { type ClockSpec, ESCAPE, partsOf } from '../engine/machine';
import { energyColor, energyLevel } from '../scene/energyColor';
import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { briefly, ratio, significant, torque } from './format';
import { turnTime } from './guide';

/**
 * The whole train on one line. The band widens and warms as speed turns into torque,
 * in the same colours as the dots on the parts.
 */
export function ShaftBand() {
  const { train } = useAnalysis();
  const shafts = train.path;
  const levels = shafts.map((s) => energyLevel(train, s.spec.id));
  const half = (level: number) => 10 + level * 40;
  const x = (i: number) => (i / shafts.length) * 100;
  // Each shaft is a flat run; each mesh is a flare to the next width.
  const top: string[] = [];
  const bottom: string[] = [];
  levels.forEach((level, i) => {
    for (const at of [i === 0 ? 0 : x(i) + 1.5, i === shafts.length - 1 ? 100 : x(i + 1) - 1.5]) {
      top.push(`${at}% ${50 - half(level)}%`);
      bottom.unshift(`${at}% ${50 + half(level)}%`);
    }
  });
  const stops = levels.map((l, i) => `#${energyColor(l).getHexString()} ${x(i) + 50 / shafts.length}%`);
  const style = {
    '--shape': `polygon(${[...top, ...bottom].join(',')})`,
    '--scale': `linear-gradient(90deg, ${stops.join(',')})`,
    '--count': shafts.length,
  } as CSSProperties;
  const { clock } = train.machine;

  return (
    <section className="band" style={style} aria-label="Speed and torque from first to last shaft">
      <ol>{clock ? <ClockShafts train={train} clock={clock} /> : <MachineShafts train={train} />}</ol>
      <div />
    </section>
  );
}

function MachineShafts({ train }: { train: Drivetrain }) {
  const readings = useStore((s) => s.telemetry.shafts);
  const shafts = train.path;
  return shafts.map((s, i) => {
    const r = readings[s.spec.id];
    return (
      <li key={s.spec.id}>
        <h3>
          {i === 0 ? 'Motor' : i === shafts.length - 1 ? 'Output' : `Shaft ${i + 1}`}
          {s.drivenBy && <span>{ratio(1 / Math.abs(s.drivenBy.ratio))}</span>}
        </h3>
        <p>
          {significant(Math.abs(r?.rpm ?? 0))} <small>rpm</small>
        </p>
        <p>
          {significant(r?.torque ?? 0)} <small>N·m</small>
        </p>
      </li>
    );
  });
}

/** Clock wheels turn so slowly that the time for one turn says more than a speed. */
function ClockShafts({ train, clock }: { train: Drivetrain; clock: ClockSpec }) {
  const source = useStore((s) => s.telemetry.clock?.torque) ?? 0;
  const shafts = train.path;
  // Every mesh takes about the same share of the losses.
  const last = Math.abs(shafts.at(-1)?.ratio ?? 1);
  const efficiency = last / train.reflectedLoad(1);
  return shafts.map((s, i) => {
    const kept = efficiency ** (i / Math.max(1, shafts.length - 1));
    const [time, unit] = briefly(turnTime(train, clock, s.spec.id));
    const [force, size] = torque((source * kept) / Math.abs(s.ratio));
    const wheel = [...s.gears].sort((a, b) => b.teeth - a.teeth)[0];
    const end = i === shafts.length - 1 && i > 0;
    const name = end ? partsOf(train.machine).find((p) => p.id === ESCAPE)?.label : wheel?.label;
    return (
      <li key={s.spec.id}>
        <h3>{name}</h3>
        <p>
          <small>1 turn in</small> {time} <small>{unit}</small>
        </p>
        <p>
          {force} <small>{size}</small>
        </p>
      </li>
    );
  });
}

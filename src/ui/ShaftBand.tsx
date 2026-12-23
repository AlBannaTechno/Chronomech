import type { CSSProperties } from 'react';
import type { Drivetrain } from '../engine/drivetrain';
import { energyColor, energyLevel } from '../scene/energyColor';
import { useStore } from '../state/store';
import { fixed, significant } from './format';

/**
 * The whole train on one line. The band widens and warms as speed turns into torque,
 * in the same colours as the pitch lines on the gears.
 */
export function ShaftBand({ train }: { train: Drivetrain }) {
  const readings = useStore((s) => s.telemetry.shafts);
  const shafts = train.shafts;
  const levels = shafts.map((s) => energyLevel(train, s.spec.id));
  const half = (level: number) => 8 + level * 42;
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

  return (
    <section className="band" style={style} aria-label="Speed and torque of each shaft">
      <ol>
        {shafts.map((s) => {
          const r = readings[s.spec.id];
          const mesh = s.drivenBy;
          return (
            <li key={s.spec.id}>
              <h3>
                {s.spec.label}
                {mesh && <span>{fixed(mesh.driven.teeth / mesh.driver.teeth, 2)} : 1</span>}
              </h3>
              <p>
                {significant(Math.abs(r?.rpm ?? 0))} <small>rpm</small>
              </p>
              <p>
                {significant(r?.torque ?? 0)} <small>N·m</small>
              </p>
            </li>
          );
        })}
      </ol>
      <div />
    </section>
  );
}

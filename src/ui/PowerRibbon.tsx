import type { CSSProperties } from 'react';
import type { Drivetrain } from '../engine/drivetrain';
import { energyColor, energyLevel } from '../scene/energyColor';
import { useStore } from '../state/store';
import { fixed, significant } from './format';

/**
 * The whole train on one line. The ribbon widens and warms as speed turns into torque,
 * in the same colours the gears use.
 */
export function PowerRibbon({ train }: { train: Drivetrain }) {
  const readings = useStore((s) => s.telemetry.shafts);
  const stalled = useStore((s) => s.telemetry.stalled);
  const selected = useStore((s) => s.selectedGear);
  const set = useStore((s) => s.set);

  const shafts = train.shafts;
  const levels = shafts.map((s) => energyLevel(train, s.spec.id));
  const colors = levels.map((l) => `#${energyColor(l).getHexString()}`);
  const half = (level: number) => 6 + level * 40;
  const x = (i: number) => (i / shafts.length) * 100;
  // Each shaft is a flat run; each mesh is a flare to the next width.
  const top: string[] = [];
  const bottom: string[] = [];
  levels.forEach((level, i) => {
    for (const at of [i === 0 ? 0 : x(i) + 2.5, i === shafts.length - 1 ? 100 : x(i + 1) - 2.5]) {
      top.push(`${at}% ${50 - half(level)}%`);
      bottom.unshift(`${at}% ${50 + half(level)}%`);
    }
  });
  const style = {
    '--shape': `polygon(${[...top, ...bottom].join(',')})`,
    '--heat': `linear-gradient(90deg, ${colors.map((c, i) => `${c} ${x(i) + 50 / shafts.length}%`).join(',')})`,
    '--count': shafts.length,
  } as CSSProperties;

  return (
    <section className="ribbon" style={style} aria-label="Speed and torque along the train">
      <div className="flow" data-moving={!stalled} />
      <ol>
        {shafts.map((s, i) => {
          const r = readings[s.spec.id];
          const mesh = s.drivenBy;
          // Selecting a shaft picks the wheel that drives it.
          const gear = mesh?.driven ?? s.gears[0];
          const active = s.gears.some((g) => g.id === selected);
          return (
            <li key={s.spec.id} style={{ '--tint': colors[i] } as CSSProperties}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => set({ selectedGear: active ? null : (gear?.id ?? null) })}
              >
                <span className="name">
                  {s.spec.label}
                  {mesh && <i>{fixed(mesh.driven.teeth / mesh.driver.teeth, 2)} : 1</i>}
                </span>
                <span className="speed">
                  {significant(Math.abs(r?.rpm ?? 0))} <small>rpm</small>
                </span>
                <span className="torque">
                  {significant(r?.torque ?? 0)} <small>N·m</small>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

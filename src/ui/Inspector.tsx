import type { Drivetrain } from '../engine/drivetrain';
import { pitchRadius } from '../engine/gear';
import { useStore } from '../state/store';
import { fixed, significant } from './format';

export function Inspector({ train }: { train: Drivetrain }) {
  const selected = useStore((s) => s.selectedGear);
  const readings = useStore((s) => s.telemetry.shafts);
  const set = useStore((s) => s.set);
  const gear = train.machine.gears.find((g) => g.id === selected);
  if (!gear) return null;

  const shaft = readings[gear.shaftId];
  const partners = train.meshes.filter((m) => m.driver.id === gear.id || m.driven.id === gear.id);
  const radius = pitchRadius(gear);
  const omega = ((shaft?.rpm ?? 0) * Math.PI) / 30;
  const toothForce = ((shaft?.torque ?? 0) * 1000) / radius;

  return (
    <aside className="inspector" aria-label="Selected gear">
      <header>
        <h2>{gear.label}</h2>
        <button type="button" onClick={() => set({ selectedGear: null })} aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <p className="teeth">
        {gear.teeth}
        <span>teeth</span>
      </p>
      <dl>
        <Row name="Speed" value={significant(Math.abs(shaft?.rpm ?? 0))} unit="rpm" />
        <Row name="Torque" value={significant(shaft?.torque ?? 0)} unit="N·m" />
        <Row name="Force on teeth" value={significant(toothForce)} unit="N" />
        <Row name="Tooth speed" value={significant((Math.abs(omega) * radius) / 1000)} unit="m/s" />
        <Row name="Pitch diameter" value={fixed(radius * 2, 1)} unit="mm" />
        <Row name="Module" value={String(gear.module)} unit="mm" />
        {partners.map((m) => {
          const other = m.driver.id === gear.id ? m.driven : m.driver;
          return (
            <Row
              key={m.id}
              name={`Teeth in contact with ${other.label.toLowerCase()}`}
              value={fixed(m.contactRatio, 2)}
              unit="avg"
            />
          );
        })}
      </dl>
    </aside>
  );
}

function Row({ name, value, unit }: { name: string; value: string; unit: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>
        {value} <small>{unit}</small>
      </dd>
    </div>
  );
}

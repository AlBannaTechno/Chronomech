import type { Drivetrain } from '../engine/drivetrain';
import { pitchRadius } from '../engine/gear';
import { BRAKE, type GearSpec, MOTOR, partsOf } from '../engine/machine';
import { useStore } from '../state/store';
import { fixed, significant } from './format';
import { MotorCurve } from './MotorCurve';

/** Details of the selected part, or of the whole machine when nothing is selected. */
export function Inspector({ train }: { train: Drivetrain }) {
  const { selected, set } = useStore();
  const part = partsOf(train.machine).find((p) => p.id === selected);
  const gear = train.machine.gears.find((g) => g.id === selected);

  return (
    <aside className="inspector" aria-label="Details" data-part={part !== undefined}>
      <header>
        <h2>{part?.label ?? 'Whole machine'}</h2>
        {part && (
          <button type="button" onClick={() => set({ selected: null })}>
            Show all
          </button>
        )}
      </header>
      {gear ? <GearFacts gear={gear} train={train} /> : <MachineFacts train={train} focus={selected} />}
    </aside>
  );
}

function MachineFacts({ train, focus }: { train: Drivetrain; focus: string | null }) {
  const readings = useStore((s) => s.telemetry.shafts);
  const { motor, brake } = train.machine;
  const input = readings[motor.shaftId];
  const output = readings[brake.shaftId];
  const powerIn = input?.power ?? 0;
  const powerOut = output?.power ?? 0;

  if (focus === BRAKE) {
    return (
      <dl>
        <Row name="Speed" value={significant(Math.abs(output?.rpm ?? 0))} unit="rpm" />
        <Row name="Holding torque" value={significant(output?.torque ?? 0)} unit="N·m" />
        <Row name="Heat produced" value={significant(powerOut)} unit="W" />
        <Row name="Largest torque" value={fixed(brake.maxTorque, 0)} unit="N·m" />
      </dl>
    );
  }
  return (
    <>
      {focus !== MOTOR && (
        <p className="figure">
          {fixed(train.reduction, 0)}:1<span>speed reduction</span>
        </p>
      )}
      <MotorCurve train={train} />
      <dl>
        <Row name="Power in" value={significant(powerIn)} unit="W" />
        {focus === MOTOR ? (
          <>
            <Row name="Stall torque" value={fixed(motor.stallTorque, 2)} unit="N·m" />
            <Row name="No-load speed" value={fixed(motor.noLoadRpm, 0)} unit="rpm" />
          </>
        ) : (
          <>
            <Row name="Power out" value={significant(powerOut)} unit="W" />
            <Row
              name="Efficiency"
              value={powerIn > 0.05 ? fixed(Math.min(1, powerOut / powerIn) * 100, 1) : '0'}
              unit="%"
            />
          </>
        )}
      </dl>
    </>
  );
}

function GearFacts({ gear, train }: { gear: GearSpec; train: Drivetrain }) {
  const shaft = useStore((s) => s.telemetry.shafts[gear.shaftId]);
  const partners = train.meshes.filter((m) => m.driver.id === gear.id || m.driven.id === gear.id);
  const radius = pitchRadius(gear);
  const omega = (Math.abs(shaft?.rpm ?? 0) * Math.PI) / 30;
  return (
    <>
      <p className="figure">
        {gear.teeth}
        <span>teeth</span>
      </p>
      <dl>
        <Row name="Speed" value={significant(Math.abs(shaft?.rpm ?? 0))} unit="rpm" />
        <Row name="Torque" value={significant(shaft?.torque ?? 0)} unit="N·m" />
        <Row name="Force on teeth" value={significant(((shaft?.torque ?? 0) * 1000) / radius)} unit="N" />
        <Row name="Tooth speed" value={significant((omega * radius) / 1000)} unit="m/s" />
        <Row name="Pitch diameter" value={fixed(radius * 2, 1)} unit="mm" />
        <Row name="Module" value={String(gear.module)} unit="mm" />
        <Row name="Face width" value={String(gear.width)} unit="mm" />
        {partners.map((m) => (
          <Row
            key={m.id}
            name={`Contact ratio with ${(m.driver.id === gear.id ? m.driven : m.driver).label.toLowerCase()}`}
            value={fixed(m.contactRatio, 2)}
            unit=""
          />
        ))}
      </dl>
    </>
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

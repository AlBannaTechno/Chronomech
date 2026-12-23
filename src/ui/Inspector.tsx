import type { CSSProperties } from 'react';
import type { Drivetrain } from '../engine/drivetrain';
import { pitchRadius } from '../engine/gear';
import {
  BRAKE,
  type ClockSpec,
  ESCAPE,
  type GearSpec,
  HANDS,
  MOTOR,
  type PlanetarySpec,
  partsOf,
  ringTeeth,
} from '../engine/machine';
import { TEMPLATES } from '../engine/templates';
import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { briefly, duration, fixed, ratio, significant, torque } from './format';
import { beats, describe, runTime, turnTime } from './guide';
import { Icon, type IconName } from './Icon';
import { MotorCurve } from './MotorCurve';
import { startTour, Tour } from './Tour';

/** The card on the right: the machine, the selected part, or the guided tour. */
export function Inspector() {
  const { train } = useAnalysis();
  const { selected, tour, set } = useStore();
  const { machine } = train;
  const part = partsOf(machine).find((p) => p.id === selected);
  const gear = machine.gears.find((g) => g.id === selected);
  const stage = machine.planetaries.find((p) => p.id === selected);
  if (tour !== null) return <Tour />;
  if (!part) return <About train={train} />;
  return (
    <aside className="inspector card" aria-label="Details" data-part="true">
      <header>
        <h2>{part.label}</h2>
        <button type="button" className="round" aria-label="Show all" onClick={() => set({ selected: null })}>
          <Icon name="close" />
        </button>
      </header>
      <p className="about">{describe(train, part.id)}</p>
      {machine.clock ? (
        <ClockPartFacts train={train} clock={machine.clock} id={part.id} />
      ) : gear ? (
        <GearFacts gear={gear} train={train} />
      ) : stage ? (
        <StageFacts stage={stage} />
      ) : (
        <MachineFacts train={train} focus={selected} />
      )}
    </aside>
  );
}

function About({ train }: { train: Drivetrain }) {
  const { machine } = train;
  const template = TEMPLATES.find((t) => t.machine.name === machine.name);
  const faults = useAnalysis().issues.filter((i) => i.level === 'error').length;
  const set = useStore((s) => s.set);
  return (
    <aside className="inspector card" aria-label="Details" data-part="false">
      <header>
        <h2>{machine.name}</h2>
      </header>
      <p className="about">{template?.about ?? 'Your own design.'}</p>
      {faults > 0 && (
        <button type="button" className="link faults" onClick={() => set({ mode: 'design' })}>
          {faults} {faults === 1 ? 'problem' : 'problems'} to fix in Build
        </button>
      )}
      <button type="button" className="main" onClick={() => set({ mode: 'design' })}>
        Change it
      </button>
      <button type="button" className="link again" onClick={() => startTour(train)}>
        How it works, step by step
      </button>
      {machine.clock ? (
        <ClockFacts train={train} clock={machine.clock} />
      ) : (
        <MachineFacts train={train} focus={null} />
      )}
    </aside>
  );
}

function Fact({ icon, name, value }: { icon: IconName; name: string; value: string }) {
  return (
    <div>
      <Icon name={icon} />
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function ClockFacts({ train, clock }: { train: Drivetrain; clock: ClockSpec }) {
  const reading = useStore((s) => s.telemetry.clock);
  const { trim } = useStore();
  const { escapement: e, oscillator: o } = clock;
  const ticks = beats(clock);
  const left = reading?.reserve ?? 1;
  return (
    <>
      <dl className="facts">
        <Fact icon="beat" name="Ticks" value={`${fixed(ticks, 0)} a second`} />
        <Fact icon="wind" name="Runs for" value={duration(runTime(train, clock))} />
        <Fact icon="gear" name="Escape wheel" value={`${e.teeth} teeth`} />
        {o.type === 'balance' ? (
          <Fact icon="clock" name="Drawn at" value={`${fixed(1 / clock.scale, 0)} times size`} />
        ) : (
          <Fact icon="clock" name="Pendulum" value={`${fixed(o.length / 10, 1)} cm`} />
        )}
      </dl>
      <h3>Right now</h3>
      <div className="meter" style={{ '--share': left } as CSSProperties}>
        <p>
          Power left <b>{duration(reading?.remaining ?? 0)}</b>
        </p>
        <i />
      </div>
      <dl>
        <Row name="Time shown" value={timeOf(reading?.shown ?? 0)} />
        <Row
          name="Swing each way"
          value={`${fixed(reading?.amplitude ?? 0, o.type === 'balance' ? 0 : 1)}°`}
        />
        <Row
          name={(reading?.gain ?? 0) < -0.5 ? 'Loses each day' : 'Gains each day'}
          value={duration(Math.abs(Math.round(reading?.gain ?? trim)))}
        />
      </dl>
    </>
  );
}

const timeOf = (seconds: number) => {
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return `${Math.floor(seconds / 3600) || 12}:${two((seconds / 60) % 60)}:${two(seconds % 60)}`;
};

function ClockPartFacts({ train, clock, id }: { train: Drivetrain; clock: ClockSpec; id: string }) {
  const reading = useStore((s) => s.telemetry.clock);
  const gear = train.machine.gears.find((g) => g.id === id);
  const { escapement: e, oscillator: o, source, scale } = clock;
  /** Sizes are given for the real watch, not for the enlarged drawing. */
  const size = (mm: number) => significant(mm * scale);
  if (gear) {
    const [time, unit] = briefly(turnTime(train, clock, gear.shaftId));
    return (
      <>
        <p className="figure">
          {gear.teeth}
          <span>teeth</span>
        </p>
        <dl>
          <Row name="One turn takes" value={time} unit={unit} />
          <Row name="Diameter" value={size(pitchRadius(gear) * 2)} unit="mm" />
          <Row name="Tooth size" value={size(gear.module)} unit="mm" />
        </dl>
      </>
    );
  }
  if (id === MOTOR) {
    const [force, unit] = torque(reading?.torque ?? 0);
    return (
      <dl>
        <Row name="Wound" value={fixed((reading?.reserve ?? 1) * 100, 0)} unit="%" />
        <Row name="Stops in" value={duration(reading?.remaining ?? 0)} unit="" />
        <Row name="Torque" value={force} unit={unit} />
        <Row name="Turns when full" value={String(source.turns)} unit="" />
        {source.type === 'weight' && <Row name="Can sink" value={fixed(source.drop / 10, 0)} unit="cm" />}
      </dl>
    );
  }
  if (id === ESCAPE) {
    const [time, unit] = briefly(turnTime(train, clock, train.machine.brake.shaftId));
    return (
      <dl>
        <Row name="Teeth" value={String(e.teeth)} unit="" />
        <Row name="One turn takes" value={time} unit={unit} />
        <Row name="Diameter" value={size(e.radius * 2)} unit="mm" />
      </dl>
    );
  }
  if (id === BRAKE)
    return (
      <dl>
        <Row name="Ticks an hour" value={fixed(reading?.beatsPerHour ?? 0, 0)} unit="" />
        <Row
          name="Swing each way"
          value={fixed(reading?.amplitude ?? 0, o.type === 'balance' ? 0 : 1)}
          unit="°"
        />
        {o.type === 'balance' ? (
          <Row name="Diameter" value={size(o.radius * 2)} unit="mm" />
        ) : (
          <Row name="Length" value={fixed(o.length / 10, 1)} unit="cm" />
        )}
      </dl>
    );
  if (id === HANDS)
    return (
      <dl>
        <Row name="Time shown" value={timeOf(reading?.shown ?? 0)} />
      </dl>
    );
  return (
    <dl>
      <Row name="Ticks an hour" value={fixed(reading?.beatsPerHour ?? 0, 0)} unit="" />
    </dl>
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
        <Row name="Stalls at" value={significant(train.capacity)} unit="N·m" />
      </dl>
    );
  }
  return (
    <>
      {focus !== MOTOR && (
        <p className="figure">
          {train.reduction === null ? 'None' : ratio(train.reduction)}
          <span>
            {train.reduction !== null && train.reduction < 1 ? 'speed increase' : 'speed reduction'}
          </span>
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

function StageFacts({ stage }: { stage: PlanetarySpec }) {
  const readings = useStore((s) => s.telemetry.shafts);
  const input = readings[stage.sunShaftId];
  const output = readings[stage.carrierShaftId];
  const ring = ringTeeth(stage);
  return (
    <>
      <p className="figure">
        {ratio(1 + ring / stage.sunTeeth)}
        <span>reduction</span>
      </p>
      <dl>
        <Row name="Sun speed" value={significant(Math.abs(input?.rpm ?? 0))} unit="rpm" />
        <Row name="Carrier speed" value={significant(Math.abs(output?.rpm ?? 0))} unit="rpm" />
        <Row name="Torque in" value={significant(input?.torque ?? 0)} unit="N·m" />
        <Row name="Torque out" value={significant(output?.torque ?? 0)} unit="N·m" />
        <Row name="Planets" value={String(stage.planets)} unit="" />
        <Row name="Ring teeth" value={String(ring)} unit="" />
        <Row name="Tooth size" value={String(stage.module)} unit="mm" />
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
        <Row name="Tooth size" value={String(gear.module)} unit="mm" />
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

/** Without a unit the value ends at the edge. An empty one keeps it in line with others that have one. */
function Row({ name, value, unit }: { name: string; value: string; unit?: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd data-plain={unit === undefined}>
        {value}
        {unit !== undefined && <small>{unit}</small>}
      </dd>
    </div>
  );
}

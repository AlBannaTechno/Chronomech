import type { CSSProperties, ReactNode } from 'react';
import {
  bodyOf,
  type Design,
  type EscapementPart,
  find,
  type GearPart,
  type HandPart,
  isGear,
  isLoad,
  isSource,
  MATERIALS,
  type MotorPart,
  nameOf,
  type Part,
  type Plate,
  sourceOf,
} from '../engine/design';
import { specOf } from '../engine/parts';
import { rolling } from '../engine/parts/rails';
import { gainOf, periodOf, storesOf, storeTurns } from '../engine/regulator';
import { levelsOf, spineOf } from '../engine/spine';
import { Back } from '../first/ui/Back';
import { Icon, type IconName } from '../first/ui/Icon';
import { analyse } from '../state/analysis';
import { play } from '../state/player';
import { useReadings } from '../state/readings';
import { closeShow, lookAt, useShow } from '../state/show';
import { simulation } from '../state/simulation';
import { useStore } from '../state/store';
import { briefly, duration, fixed, ratio, significant, torque } from '../ui/format';
import { MotorCurve } from './MotorCurve';
import { aboutOf, meaningOf, overall, timed, tourOf } from './story';
import { startTour, Tour } from './Tour';

/** The card on the right: the design, the part that is looked at, or the tour. */
export function Inspector() {
  const { design, selection } = useStore();
  const tour = useShow((s) => s.tour);
  const [id] = selection;
  if (tour !== null) return <Tour />;
  if (id === undefined) return <About design={design} />;
  const part = design.parts.find((p) => p.id === id);
  const plate = design.plates.find((p) => p.id === id);
  const { what, does } = meaningOf(design, id) ?? { what: '', does: '' };
  return (
    <aside className="inspector card" aria-label="Details" data-part="true">
      <Back onClick={() => lookAt(null)} />
      <header>
        <h2>{nameOf(design, id)}</h2>
      </header>
      <p className="about">
        {what} {does}
      </p>
      {part ? (
        <PartFacts design={design} part={part} />
      ) : plate ? (
        <PlateFacts plate={plate} />
      ) : (
        design.arbors.some((a) => a.id === id) && (
          <dl>
            <Turning design={design} body={id} />
          </dl>
        )
      )}
    </aside>
  );
}

function About({ design }: { design: Design }) {
  const steps = useStore((s) => s.past.length + s.future.length);
  const { train } = analyse(design);
  const clock = useReadings((r) => r.clock !== null);
  const beats = clock ? find(design, 'escapement') : undefined;
  return (
    <aside className="inspector card" aria-label="Details" data-part="false">
      <header>
        <h2>{design.name}</h2>
      </header>
      <p className="about">{aboutOf(design)}</p>
      <button type="button" className="main" title="Back to the drawing of this design" onClick={closeShow}>
        Change this design
      </button>
      {steps > 0 && (
        <button type="button" className="second" onClick={() => play()}>
          <Icon name="play" /> See it built, step by step
        </button>
      )}
      {tourOf(design, train).length > 1 && (
        <button type="button" className="link again" onClick={startTour}>
          How it works, step by step
        </button>
      )}
      {beats ? <ClockFacts design={design} beats={beats} /> : <MachineFacts design={design} />}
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

function ClockFacts({ design, beats }: { design: Design; beats: EscapementPart }) {
  const { train } = analyse(design);
  const clock = useReadings((r) => r.clocks[beats.id]);
  const { trim } = useShow((s) => s.trial);
  const lasts = storesOf(train, beats.arborId).map(
    (s) => storeTurns(s) * (periodOf(design, train, s.arborId) ?? 0),
  );
  const hand = design.parts.find((p): p is HandPart => p.kind === 'hand' && p.shows === 'minute');
  const gain = Math.round((hand ? (gainOf(design, train, hand) ?? 0) : 0) + trim);
  const shown = simulation.time();
  const lever = beats.type === 'lever';
  return (
    <>
      <dl className="facts">
        <Fact
          icon="beat"
          name="Ticks"
          value={`${Number(((clock?.beatsPerHour ?? 0) / 3600).toFixed(2))} a second`}
        />
        <Fact icon="wind" name="Runs for" value={duration(Math.max(0, ...lasts))} />
        <Fact icon="gear" name="Escape wheel" value={`${beats.teeth} teeth`} />
        {lever ? (
          <Fact icon="clock" name="Balance" value={`${fixed(beats.balanceRadius * 2, 1)} mm`} />
        ) : (
          <Fact icon="clock" name="Pendulum" value={`${fixed(beats.pendulum / 10, 1)} cm`} />
        )}
      </dl>
      <h3>Right now</h3>
      <div className="meter" style={{ '--share': clock?.reserve ?? 0 } as CSSProperties}>
        <p>
          Power left <b>{duration(clock?.remaining ?? 0)}</b>
        </p>
        <i />
      </div>
      <dl>
        {shown !== null && <Row name="Time shown" value={timeOf(shown)} />}
        <Row name="Swing each way" value={`${fixed(clock?.amplitude ?? 0, lever ? 0 : 1)}°`} />
        {hand && Math.abs(gain) < 3600 && (
          <Row name={gain < 0 ? 'Loses each day' : 'Gains each day'} value={duration(Math.abs(gain))} />
        )}
      </dl>
    </>
  );
}

const timeOf = (seconds: number) => {
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return `${Math.floor(seconds / 3600) % 12 || 12}:${two((seconds / 60) % 60)}:${two(seconds % 60)}`;
};

/** Power that goes in and what comes out, W, over everything that drives and everything that is worked for. */
function usePower(design: Design) {
  const arbors = useReadings((r) => r.arbors);
  const sum = (parts: Part[]) =>
    [...new Set(parts.map((p) => p.arborId))].reduce((all, id) => all + Math.abs(arbors[id]?.power ?? 0), 0);
  const loads = design.parts.filter(isLoad);
  return { given: sum(design.parts.filter(isSource)), taken: loads.length > 0 ? sum(loads) : null };
}

function MachineFacts({ design }: { design: Design }) {
  const { train } = analyse(design);
  const all = overall(spineOf(design, train));
  const { given, taken } = usePower(design);
  const motors = design.parts.filter((p): p is MotorPart => p.kind === 'motor');
  const [motor] = motors;
  const driven = design.parts.some(isSource);
  const over = useReadings((r) => rolling(design, (id) => r.arbors[id]?.rpm ?? 0));
  return (
    <>
      {over !== null && (
        <p className="figure">
          {fixed(over, 1)}
          <span>km/h on the rails</span>
        </p>
      )}
      {all !== null && over === null && (
        <p className="figure">
          {ratio(all)}
          <span>{all < 1 ? 'speed increase' : 'speed reduction'}</span>
        </p>
      )}
      {motor && motors.length === 1 && <MotorCurve motor={motor} />}
      {driven && (taken !== null || given > 1e-6) && (
        <dl>
          <Row name="Power in" value={significant(given)} unit="W" />
          {taken !== null && (
            <>
              <Row name="Power out" value={significant(taken)} unit="W" />
              <Row
                name="Efficiency"
                value={given > 1e-9 ? fixed(Math.min(1, taken / given) * 100, 1) : '0'}
                unit="%"
              />
            </>
          )}
        </dl>
      )}
    </>
  );
}

/** How a body turns right now: with the time for one turn in something that keeps time, and else its speed. */
function Turning({ design, body }: { design: Design; body: string }) {
  const { train } = analyse(design);
  const r = useReadings((s) => s.arbors[body]);
  const period = periodOf(design, train, body);
  const [time, unit] = briefly(period ?? 0);
  const [force, size] = torque(Math.abs(r?.torque ?? 0));
  if (levelsOf(design, train)(body) === null) return <Row name="Speed" value="Stands still" />;
  if (!sourceOf(design)) return <Row name="Speed" value="Turned by hand" />;
  return (
    <>
      {period ? (
        <Row name="One turn takes" value={time} unit={unit} />
      ) : (
        <Row name="Speed" value={significant(Math.abs(r?.rpm ?? 0))} unit="rpm" />
      )}
      <Row name="Torque" value={force} unit={size} />
    </>
  );
}

function PartFacts({ design, part }: { design: Design; part: Part }) {
  const body = bodyOf(part);
  return (
    <>
      <Acts part={part} />
      {isGear(part) && (
        <p className="figure">
          {part.teeth}
          <span>{part.type === 'worm' ? 'starts' : 'teeth'}</span>
        </p>
      )}
      {part.kind === 'motor' && <MotorCurve motor={part} />}
      <dl>
        <Turning design={design} body={body} />
        {isGear(part) ? <GearFacts design={design} gear={part} /> : <Sizes design={design} part={part} />}
      </dl>
    </>
  );
}

function GearFacts({ design, gear }: { design: Design; gear: GearPart }) {
  const { train } = analyse(design);
  const r = useReadings((s) => s.arbors[bodyOf(gear)]);
  const pairs = train.contacts.filter((c) => (c.a.id === gear.id || c.b.id === gear.id) && !c.fault);
  const radius = (gear.module * gear.teeth) / 2;
  const [force] = gear.type === 'worm' ? [null] : [((r?.torque ?? 0) * 1000) / radius];
  return (
    <>
      {force !== null && !timed(design) && (
        <Row name="Force on teeth" value={significant(Math.abs(force))} unit="N" />
      )}
      {gear.type !== 'worm' && <Row name="Diameter" value={significant(radius * 2)} unit="mm" />}
      <Row name="Tooth size" value={String(gear.module)} unit="mm" />
      <Row name="Width" value={significant(gear.width)} unit="mm" />
      {pairs.map((c) => {
        const other = c.a.id === gear.id ? c.b : c.a;
        return <Row key={c.id} name="Runs with" value={other.name} />;
      })}
    </>
  );
}

/** The most telling lines of its panel in the workshop. */
function Sizes({ design, part }: { design: Design; part: Part }) {
  const fields = specOf(part).fields?.(part, design) ?? [];
  return fields
    .filter((f) => !f.deep)
    .flatMap((f): ReactNode[] => {
      if (f.type === 'number')
        return [
          <Row key={f.label} name={f.label} value={String(Number(f.value.toFixed(3)))} unit={f.unit ?? ''} />,
        ];
      if (f.type === 'fact') return [<Row key={f.label} name={f.label} value={f.text} />];
      return [];
    })
    .slice(0, 7);
}

/** Its own buttons, such as those of a stopwatch, and what it shows. */
function Acts({ part }: { part: Part }) {
  // They change while it runs, and with each press.
  useReadings();
  const { buttons, reads } = simulation.actsOf(part.id);
  if (buttons.length + reads.length === 0) return null;
  return (
    <>
      {buttons.map((b) => (
        <button
          type="button"
          key={b.key}
          className="second"
          disabled={b.off}
          onClick={() => simulation.push(part.id, b.key)}
        >
          {b.label}
        </button>
      ))}
      {reads.length > 0 && (
        <dl>
          {reads.map((r) => (
            <Row key={r.label} name={r.label} value={r.text} />
          ))}
        </dl>
      )}
    </>
  );
}

function PlateFacts({ plate }: { plate: Plate }) {
  return (
    <dl>
      <Row name="Material" value={MATERIALS[plate.material].name} />
      <Row name="Thickness" value={significant(plate.thickness)} unit="mm" />
    </dl>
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

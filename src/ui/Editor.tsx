import type { ReactNode } from 'react';
import { setHands, turnBalance } from '../engine/build';
import type { Drivetrain } from '../engine/drivetrain';
import {
  addGearOnShaft,
  addMeshingGear,
  attachBrake,
  attachMotor,
  directionOf,
  MAX_LAYER,
  MODULES,
  removePart,
  setDirection,
  TEETH,
  updateGear,
  updatePlanetary,
} from '../engine/edit';
import { mountingSides } from '../engine/layout';
import {
  BRAKE,
  type ClockSpec,
  type GearFinish,
  type GearSpec,
  HANDS,
  hasBrake,
  type Machine,
  MOTOR,
  type PlanetarySpec,
  partsOf,
  ringTeeth,
} from '../engine/machine';
import { lasting } from '../state/designs';
import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { Back } from './Back';
import { Choice } from './Choice';
import { NumberField, TextField } from './Fields';
import { duration, ratio } from './format';
import { runTime } from './guide';

const FINISHES: { id: GearFinish; label: string; swatch: string }[] = [
  { id: 'steel', label: 'Steel', swatch: '#b5b0a9' },
  { id: 'titanium', label: 'Titanium', swatch: '#8f887f' },
  { id: 'bronze', label: 'Bronze', swatch: '#b58453' },
  { id: 'umber', label: 'Umber', swatch: '#6b5848' },
];

const SIDES = [
  { value: 'front', label: 'Front' },
  { value: 'back', label: 'Rear' },
] as const;

/** Right-hand panel in design mode: everything that can be changed about the selected part. */
export function Editor() {
  const { machine, selected } = useStore();
  const { train } = useAnalysis();
  const part = partsOf(machine).find((p) => p.id === selected);
  const gear = machine.gears.find((g) => g.id === selected);
  const planetary = machine.planetaries.find((p) => p.id === selected);

  return (
    <aside className="inspector card" aria-label="Edit part" data-part={part !== undefined}>
      {part && <Back />}
      <header>
        <h2>{part?.label ?? machine.name}</h2>
      </header>
      {!part && <Kept />}
      {gear && <GearEditor key={gear.id} gear={gear} train={train} />}
      {planetary && <PlanetaryEditor key={planetary.id} stage={planetary} />}
      {!gear && !planetary && machine.clock && (
        <ClockEditor clock={machine.clock} part={selected} train={train} />
      )}
      {!gear && !planetary && !machine.clock && (
        <Overview train={train}>
          {selected === MOTOR ? (
            <Mounted name="motor" />
          ) : selected === BRAKE ? (
            <Mounted name="brake" />
          ) : (
            <p className="hint">
              Click a gear to change its teeth or remove it. Drag a gear to move it: it snaps into mesh, and
              everything it drives comes along.
            </p>
          )}
        </Overview>
      )}
    </aside>
  );
}

/** The name of the design, and what happens to it when it is left. */
function Kept() {
  const { machine, edit } = useStore();
  return (
    <>
      <div className="fields">
        <TextField
          id="design-name"
          label="Name"
          value={machine.name}
          onChange={(name) => edit({ ...machine, name })}
        />
      </div>
      <p className="hint" role="status">
        {!machine.id
          ? 'Your changes will be kept as a design of your own.'
          : lasting()
            ? 'Every change is saved in this browser.'
            : 'This browser does not allow saving, so your designs last until you close the page.'}
      </p>
    </>
  );
}

function Overview({ train, children }: { train: Drivetrain; children: ReactNode }) {
  const { reduction, machine } = train;
  return (
    <>
      <p
        className="figure"
        hidden={machine.gears.length + machine.planetaries.length < 2 && !hasBrake(machine)}
      >
        {reduction === null ? 'None' : ratio(reduction)}
        <span>{reduction !== null && reduction < 1 ? 'speed increase' : 'speed reduction'}</span>
      </p>
      {children}
    </>
  );
}

/** Motor or brake: which end of its shaft it sits on. */
function Mounted({ name }: { name: 'motor' | 'brake' }) {
  const { machine, edit } = useStore();
  const side = mountingSides(machine)[name];
  return (
    <>
      <div className="fields">
        <div className="field">
          <span aria-hidden="true">Side</span>
          <Choice
            name="side"
            legend="Side"
            quiet
            value={side}
            options={SIDES}
            onChange={(s) => edit({ ...machine, [name]: { ...machine[name], side: s } })}
          />
        </div>
      </div>
      <p className="hint">To move the {name}, drag it from the tray onto another gear.</p>
    </>
  );
}

function GearEditor({ gear, train }: { gear: GearSpec; train: Drivetrain }) {
  const { machine, edit } = useStore();
  const direction = directionOf(train, gear.shaftId);
  const change = (patch: Partial<GearSpec>) => edit(updateGear(machine, gear.id, patch));

  return (
    <>
      <div className="fields">
        <TextField id="label" label="Name" value={gear.label} onChange={(label) => change({ label })} />
        <NumberField
          id="teeth"
          label="Teeth"
          value={gear.teeth}
          {...TEETH}
          onChange={(teeth) => change({ teeth })}
        />
        <ModuleField value={gear.module} onChange={(module) => change({ module })} />
        <NumberField
          id="width"
          label="Face width"
          unit="mm"
          value={gear.width}
          min={2}
          max={24}
          onChange={(width) => change({ width })}
        />
        <NumberField
          id="layer"
          label="Layer"
          value={gear.layer + 1}
          min={1}
          max={MAX_LAYER + 1}
          onChange={(layer) => change({ layer: layer - 1 })}
        />
        {direction !== null && !gear.motion && (
          <NumberField
            id="direction"
            label="Angle"
            unit="°"
            value={Math.round(direction)}
            min={0}
            max={360}
            step={5}
            onChange={(deg) => edit(setDirection(machine, gear.shaftId, deg))}
          />
        )}
        <FinishField value={gear.finish} onChange={(finish) => change({ finish })} />
      </div>
      {gear.motion ? (
        <p className="hint">This wheel comes with the hands. It turns the hour hand once in twelve hours.</p>
      ) : (
        <>
          <Remove id={gear.id} />
          <Build shaftId={gear.shaftId} gearId={gear.id} />
        </>
      )}
    </>
  );
}

function PlanetaryEditor({ stage }: { stage: PlanetarySpec }) {
  const { machine, edit } = useStore();
  const change = (patch: Partial<PlanetarySpec>) => edit(updatePlanetary(machine, stage.id, patch));
  const ring = ringTeeth(stage);
  return (
    <>
      <p className="hint">
        {ratio(1 + ring / stage.sunTeeth)} reduction. The ring has {ring} teeth and stays still.
      </p>
      <div className="fields">
        <TextField id="label" label="Name" value={stage.label} onChange={(label) => change({ label })} />
        <NumberField
          id="sun"
          label="Sun teeth"
          value={stage.sunTeeth}
          min={12}
          max={80}
          onChange={(sunTeeth) => change({ sunTeeth })}
        />
        <NumberField
          id="planet"
          label="Planet teeth"
          value={stage.planetTeeth}
          min={12}
          max={60}
          onChange={(planetTeeth) => change({ planetTeeth })}
        />
        <NumberField
          id="planets"
          label="Planets"
          value={stage.planets}
          min={2}
          max={6}
          onChange={(planets) => change({ planets })}
        />
        <ModuleField value={stage.module} onChange={(module) => change({ module })} />
        <NumberField
          id="width"
          label="Face width"
          unit="mm"
          value={stage.width}
          min={2}
          max={18}
          onChange={(width) => change({ width })}
        />
        <FinishField value={stage.finish} onChange={(finish) => change({ finish })} />
      </div>
      <Remove id={stage.id} />
      <Build shaftId={stage.carrierShaftId} />
    </>
  );
}

function ModuleField({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="field">
      <label htmlFor="module">
        Tooth size<small> mm</small>
      </label>
      <select id="module" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {[...new Set([...MODULES, value])]
          .sort((a, b) => a - b)
          .map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
      </select>
    </div>
  );
}

function FinishField({ value, onChange }: { value: GearFinish; onChange: (v: GearFinish) => void }) {
  return (
    <div className="field">
      <span id="finish">Metal</span>
      <fieldset className="swatches" aria-labelledby="finish">
        {FINISHES.map((f) => (
          <label key={f.id} title={f.label}>
            <input type="radio" name="finish" checked={value === f.id} onChange={() => onChange(f.id)} />
            <span style={{ background: f.swatch }} />
            <span className="sr">{f.label}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

/** Ways to grow the machine from the selected part, for those who would rather click than drag. */
function Build({ shaftId, gearId }: { shaftId: string; gearId?: string }) {
  const { machine, edit, set } = useStore();
  const { clock } = machine;
  const attempt = (made: { machine: Machine; id: string } | null) => {
    if (made) edit(made.machine, made.id);
    else set({ notice: 'There is no free layer for another gear here.' });
  };
  const mounts = [
    { name: clock ? partName(machine, MOTOR) : 'Motor', on: machine.motor.shaftId, move: attachMotor },
    { name: clock ? 'Escape wheel' : 'Brake', on: machine.brake.shaftId, move: attachBrake },
    ...(clock ? [{ name: 'Hands', on: clock.hands.minute, move: setHands }] : []),
  ];

  return (
    <div className="actions">
      <h3>Build on from here</h3>
      {gearId && (
        <button type="button" onClick={() => attempt(addMeshingGear(machine, gearId))}>
          Add a gear that meshes
        </button>
      )}
      <button type="button" onClick={() => attempt(addGearOnShaft(machine, shaftId))}>
        Add a gear on {gearId ? 'the same' : 'the output'} shaft
      </button>
      <h3>Move to this shaft</h3>
      <div className="pair">
        {mounts.map((m) => (
          <button
            type="button"
            key={m.name}
            disabled={m.on === shaftId}
            onClick={() => edit(m.move(machine, shaftId))}
          >
            {m.name}
          </button>
        ))}
      </div>
    </div>
  );
}

const partName = (machine: Machine, id: string) => partsOf(machine).find((p) => p.id === id)?.label ?? id;

const TICKS = [
  { value: 2.5, label: '5' },
  { value: 3, label: '6' },
  { value: 4, label: '8' },
];

/** What drives a clock and what keeps its time. Shows only what belongs to the selected part, if any. */
function ClockEditor(props: { clock: ClockSpec; part: string | null; train: Drivetrain }) {
  const { clock, part, train } = props;
  const { machine, edit } = useStore();
  const { source, oscillator, escapement } = clock;
  const change = (patch: Partial<ClockSpec>) => edit({ ...machine, clock: { ...clock, ...patch } });
  if (part === HANDS)
    return <p className="hint">To move the hands, drag them from the tray onto another gear.</p>;

  const wind = (turns: number) =>
    change({
      source:
        source.type === 'weight'
          ? { ...source, turns, drop: (source.drop * turns) / source.turns }
          : { ...source, turns },
    });
  return (
    <>
      <p className="about">One winding lasts {duration(runTime(train, clock))}.</p>
      <div className="fields">
        {part === null || part === MOTOR ? (
          <NumberField
            id="turns"
            label={source.type === 'spring' ? 'Spring turns' : 'Turns of cord'}
            value={source.turns}
            min={1.5}
            max={source.type === 'spring' ? 9 : 4}
            step={0.5}
            onChange={wind}
          />
        ) : null}
        {part === MOTOR ? null : oscillator.type === 'balance' ? (
          <>
            <div className="field">
              <span aria-hidden="true">Ticks a second</span>
              <Choice
                name="ticks"
                legend="Ticks a second"
                quiet
                value={oscillator.hz}
                options={TICKS}
                onChange={(hz) => change({ oscillator: { ...oscillator, hz } })}
              />
            </div>
            <NumberField
              id="axis"
              label="Balance angle"
              unit="°"
              value={Math.round((((escapement.axis * 180) / Math.PI) % 360) + 360) % 360}
              min={0}
              max={350}
              step={10}
              onChange={(deg) => edit(turnBalance(machine, deg))}
            />
          </>
        ) : (
          <NumberField
            id="length"
            label="Pendulum length"
            unit="mm"
            value={Number(oscillator.length.toFixed(1))}
            min={150}
            max={400}
            step={0.1}
            onChange={(length) => change({ oscillator: { ...oscillator, length } })}
          />
        )}
      </div>
      <p className="hint">
        {part === null
          ? 'Click a gear to change its teeth or remove it. Drag a gear to move it: it snaps into mesh, and everything it drives comes along.'
          : `To move the ${part === MOTOR ? (source.type === 'spring' ? 'spring' : 'weight') : 'escape wheel and what it drives'}, drag ${part === MOTOR ? 'it' : oscillator.type === 'balance' ? 'the balance' : 'the pendulum'} from the tray onto another gear.`}
      </p>
    </>
  );
}

function Remove({ id }: { id: string }) {
  const { machine, edit } = useStore();
  return (
    <button type="button" className="link remove" onClick={() => edit(removePart(machine, id), null)}>
      Remove this part
    </button>
  );
}

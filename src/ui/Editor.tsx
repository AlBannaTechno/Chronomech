import { type ReactNode, useEffect, useState } from 'react';
import type { Drivetrain } from '../engine/drivetrain';
import {
  addGearOnShaft,
  addMeshingGear,
  addPlanetary,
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
import { mountingSides, shaftSpan } from '../engine/layout';
import {
  BRAKE,
  type GearFinish,
  type GearSpec,
  type Machine,
  MOTOR,
  type PlanetarySpec,
  partsOf,
  ringTeeth,
} from '../engine/machine';
import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { Choice } from './Choice';
import { NumberField, TextField } from './Fields';
import { duration, ratio } from './format';
import { runTime } from './guide';
import { Icon } from './Icon';

const FINISHES: { id: GearFinish; label: string; swatch: string }[] = [
  { id: 'steel', label: 'Steel', swatch: '#b5b0a9' },
  { id: 'titanium', label: 'Titanium', swatch: '#8f887f' },
  { id: 'bronze', label: 'Bronze', swatch: '#b58453' },
  { id: 'umber', label: 'Umber', swatch: '#6b5848' },
];

const SIDES = [
  { value: 'front', label: 'Front' },
  { value: 'back', label: 'Back' },
] as const;

/** Right-hand panel in design mode: everything that can be changed about the selected part. */
export function Editor() {
  const { machine, selected, set } = useStore();
  const { train } = useAnalysis();
  const part = partsOf(machine).find((p) => p.id === selected);
  const gear = machine.gears.find((g) => g.id === selected);
  const planetary = machine.planetaries.find((p) => p.id === selected);

  return (
    <aside className="inspector card" aria-label="Edit part" data-part={part !== undefined}>
      <header>
        <h2>{part?.label ?? 'Design'}</h2>
        {part && (
          <button
            type="button"
            className="round"
            aria-label="Show all"
            onClick={() => set({ selected: null })}
          >
            <Icon name="close" />
          </button>
        )}
      </header>
      {gear && <GearEditor key={gear.id} gear={gear} train={train} />}
      {planetary && <PlanetaryEditor key={planetary.id} stage={planetary} />}
      {!gear && !planetary && machine.clock && (
        <>
          <p className="about">
            One winding lasts {duration(runTime(train, machine.clock))}. Select a wheel to change its teeth,
            tooth size or metal. The hands will show at once whether the clock still keeps time.
          </p>
          <p className="hint">The spring, the escapement and the balance come with the clock.</p>
        </>
      )}
      {!gear && !planetary && !machine.clock && (
        <Overview train={train}>
          {selected === MOTOR ? (
            <Mounted name="motor" />
          ) : selected === BRAKE ? (
            <Mounted name="brake" />
          ) : (
            <p className="hint">
              Select a gear to change it or to build on from it. Drag a gear to move it. It snaps into mesh,
              and everything it drives comes along.
            </p>
          )}
        </Overview>
      )}
    </aside>
  );
}

function Overview({ train, children }: { train: Drivetrain; children: ReactNode }) {
  const { reduction } = train;
  return (
    <>
      <p className="figure">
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
      <p className="hint">
        To move the {name} to another shaft, select a gear on that shaft and use “Mount on this shaft”.
      </p>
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
        {direction !== null && !machine.clock && (
          <NumberField
            id="direction"
            label="Angle from driver"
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
      {!machine.clock && (
        <>
          <Build shaftId={gear.shaftId} gearId={gear.id} />
          <Remove id={gear.id} />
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
      <Build shaftId={stage.carrierShaftId} />
      <Remove id={stage.id} />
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
        {MODULES.map((m) => (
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

/** Ways to grow the machine from the selected part. */
function Build({ shaftId, gearId }: { shaftId: string; gearId?: string }) {
  const { machine, edit } = useStore();
  const [problem, setProblem] = useState('');
  useEffect(() => setProblem(''), [machine]);

  const attempt = (made: { machine: Machine; id: string } | null, otherwise: string) => {
    if (made) edit(made.machine, made.id);
    else setProblem(otherwise);
  };
  const endsInStage = Number.isFinite(shaftSpan(machine, shaftId).to);

  return (
    <div className="actions">
      <h3>Add</h3>
      {gearId && (
        <button type="button" onClick={() => attempt(addMeshingGear(machine, gearId), '')}>
          Gear that meshes with this one
        </button>
      )}
      <button
        type="button"
        onClick={() =>
          attempt(addGearOnShaft(machine, shaftId), 'There is no free layer for another gear here.')
        }
      >
        Gear on {gearId ? 'the same' : 'the output'} shaft
      </button>
      {!endsInStage && (
        <button
          type="button"
          onClick={() =>
            attempt(addPlanetary(machine, shaftId), 'There is no room for a planetary stage here.')
          }
        >
          Planetary stage
        </button>
      )}
      <h3>Mount on this shaft</h3>
      <div className="pair">
        <button
          type="button"
          disabled={machine.motor.shaftId === shaftId}
          onClick={() => edit(attachMotor(machine, shaftId))}
        >
          Motor
        </button>
        <button
          type="button"
          disabled={machine.brake.shaftId === shaftId}
          onClick={() => edit(attachBrake(machine, shaftId))}
        >
          Brake
        </button>
      </div>
      <p role="status" className="problem">
        {problem}
      </p>
    </div>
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

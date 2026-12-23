import type { ReactNode } from 'react';
import {
  arborsOf,
  arrange,
  closeGap,
  defaultMaterial,
  defaultWidth,
  duplicate,
  gearSettings,
  group,
  remove,
  rename,
  setDirection,
  teethFor,
  ungroup,
  updateArbor,
  updatePart,
  updatePlate,
} from '../engine/compose';
import { centreDistance } from '../engine/contact';
import {
  type Arbor,
  type Design,
  GEAR_TYPES,
  type GearPart,
  isGear,
  KITS,
  leadAngle,
  MATERIALS,
  type MaterialId,
  nameOf,
  outerRadius,
  type Part,
  type Plate,
  partsOn,
  ringOfPlanetary,
  sourceOf,
} from '../engine/design';
import { pitchRadius, rootRadius } from '../engine/gear';
import { gainOf, periodOf, storeTurns, tooFar, usualSwing } from '../engine/regulator';
import { driverOf, toothLoad } from '../engine/train';
import { analyse } from '../state/analysis';
import { useShown, useStore } from '../state/store';
import { millimetres } from './Dimension';
import { Check, Fact, NumberField, SelectField, TextField } from './Fields';
import { duration, fixed, ratio, signed, significant, torque } from './format';
import { Icon, type IconName } from './Icon';
import { stepsOf } from './tools';

const DEG = 180 / Math.PI;
const materials = (Object.keys(MATERIALS) as MaterialId[]).map((id) => ({
  value: id,
  label: MATERIALS[id].name,
}));

/** The panel on the right: settings of the tool in use, else of what is selected, else the whole design. */
export function Properties() {
  const design = useShown();
  const { tool, selection } = useStore();
  const [id] = selection;
  const inside = () => {
    if (tool === 'gear') return <GearTool design={design} />;
    if (id === undefined) return <Overview design={design} />;
    if (selection.length > 1) return <Several design={design} ids={selection} />;
    const held = design.groups.find((g) => g.id === id);
    if (held) return <GroupPanel design={design} id={id} />;
    const plate = design.plates.find((p) => p.id === id);
    if (plate) return <PlatePanel design={design} plate={plate} />;
    const arbor = design.arbors.find((a) => a.id === id);
    if (arbor) return <ArborPanel design={design} arbor={arbor} />;
    const part = design.parts.find((p) => p.id === id);
    return part ? <PartPanel design={design} part={part} /> : <Overview design={design} />;
  };
  return (
    <aside className="properties scroll" aria-label="Properties">
      {inside()}
    </aside>
  );
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
);

function Head({ design, id, kind }: { design: Design; id: string; kind: string }) {
  const { edit } = useStore();
  return (
    <header className="head">
      <small>{kind}</small>
      <TextField
        label="Name"
        value={nameOf(design, id)}
        onChange={(name) => edit(rename(design, id, name))}
      />
    </header>
  );
}

const Act = (props: { icon: IconName; label: string; onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="act" onClick={props.onClick} disabled={props.disabled}>
    <Icon name={props.icon} />
    {props.label}
  </button>
);

/** What is wrong with the selected things, and with a click what it is about. */
function Issues({ design, ids }: { design: Design; ids?: string[] }) {
  const { set } = useStore();
  const issues = analyse(design).issues.filter((i) => !ids || i.parts.some((p) => ids.includes(p)));
  if (issues.length === 0) return null;
  const ranked = [...issues].sort((a, b) => a.level.localeCompare(b.level));
  return (
    <ul className="issues">
      {ranked.map((i) => (
        <li key={i.text} data-level={i.level}>
          <button type="button" onClick={() => set({ selection: i.parts.slice(0, 1), tool: 'select' })}>
            <Icon name="alert" />
            <span>{i.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- nothing selected

function Overview({ design }: { design: Design }) {
  const { pick } = useStore();
  const { issues } = analyse(design);
  const steps = stepsOf(design);
  const next = steps.find((s) => !s.done);
  const empty = design.plates.length + design.arbors.length === 0;
  return (
    <>
      {next && (
        <Block title={empty ? 'Start here' : 'What is still missing'}>
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.name} data-done={s.done} data-next={s === next}>
                <button type="button" onClick={() => pick(s.tool, s.type)}>
                  <i>{s.done && <Icon name="check" />}</i>
                  <b>{s.name}</b>
                  {s === next && <span>{s.text}</span>}
                </button>
              </li>
            ))}
          </ol>
          <p className="none">In any order you like. A click picks the tool.</p>
        </Block>
      )}
      {!empty && (
        <Block title="Check">
          {issues.length > 0 ? (
            <Issues design={design} />
          ) : (
            <p className="fine">
              <Icon name="check" /> No clashes, every gear meshes, and every arbor is held.
            </p>
          )}
        </Block>
      )}
      {!empty && <Performance design={design} />}
      {!empty && <Size design={design} />}
    </>
  );
}

function Performance({ design }: { design: Design }) {
  const { train, speed } = analyse(design);
  const clock = useStore((s) => s.readings.clock);
  const source = sourceOf(design);
  const escapement = design.parts.find((p) => p.kind === 'escapement');
  const hand = design.parts.find((p) => p.kind === 'hand' && p.shows === 'minute');
  if (!source || train.conflicts.length > 0) return null;
  if (source.kind !== 'motor') {
    if (escapement?.kind !== 'escapement' || train.ratio(escapement.arborId) === 0) return null;
    const swing = usualSwing(design, train, escapement);
    const gain = hand?.kind === 'hand' ? gainOf(design, train, hand) : null;
    const period = periodOf(design, train, source.arborId);
    return (
      <Block title="Performance">
        {clock && <Fact label="Beats per hour">{fixed(clock.beatsPerHour, 0)}</Fact>}
        <Fact
          label={escapement.type === 'lever' ? 'Swing of the balance' : 'Swing of the pendulum'}
          bad={tooFar(escapement, swing)}
        >
          ±{fixed(swing * DEG, escapement.type === 'lever' ? 0 : 1)}°
        </Fact>
        {period !== null && <Fact label="Runs for">{duration(storeTurns(source) * period)}</Fact>}
        {gain !== null && Math.abs(gain) < 3600 && (
          <Fact label="Hands gain" bad={Math.abs(gain) > 60}>
            {signed(gain)} s a day
          </Fact>
        )}
      </Block>
    );
  }
  const loads = design.parts.filter((p) => p.kind === 'brake' && train.ratio(p.arborId) !== 0);
  if (loads.length === 0) return null;
  return (
    <Block title="Performance">
      <Fact label="Motor speed under load" bad={speed === 0}>
        {significant(speed)} rpm
      </Fact>
      {loads.map((l) => {
        const r = train.ratio(l.arborId);
        return (
          <div key={l.id} className="lot">
            <Fact label={`Ratio to ${l.name}`}>{ratio(1 / Math.abs(r))}</Fact>
            <Fact label="Its speed">{significant(Math.abs(speed * r))} rpm</Fact>
          </div>
        );
      })}
    </Block>
  );
}

function Size({ design }: { design: Design }) {
  const gears = design.parts.filter(isGear).length;
  return (
    <Block title="Contents">
      <Fact label="Plates and bridges">{design.plates.length}</Fact>
      <Fact label="Arbors">{design.arbors.length}</Fact>
      <Fact label="Gears">{gears}</Fact>
    </Block>
  );
}

// ---------------------------------------------------------------- the gear tool

function GearTool({ design }: { design: Design }) {
  const { gear, set } = useStore();
  const kit = KITS[design.kind];
  const change = (patch: Partial<typeof gear>) => set({ gear: { ...gear, ...patch } });
  const type = GEAR_TYPES[gear.type];
  const teeth = (n: number) => {
    const usual = gear.width === defaultWidth(design, gear.type, gear.teeth, gear.module);
    change({
      ...{ teeth: n, material: defaultMaterial(design, gear.type, n) },
      ...(usual ? { width: defaultWidth(design, gear.type, n, gear.module) } : {}),
    });
  };
  const usual =
    gear.type === 'worm'
      ? [1, 2, 4]
      : design.kind === 'machine'
        ? [18, 24, 36, 48, 60]
        : [7, 8, 10, 12, 60, 75, 80];
  return (
    <>
      <header className="head">
        <small>New gear</small>
        <h1>
          {type.name}
          {gear.type === 'worm' ? '' : ' gear'}
        </h1>
        <p>{type.use}</p>
      </header>
      <Block title="Teeth">
        <NumberField
          {...{
            label: gear.type === 'worm' ? 'Starts' : 'Teeth',
            value: gear.teeth,
            whole: true,
            buttons: true,
          }}
          {...{ min: gear.type === 'worm' ? 1 : 6, max: gear.type === 'worm' ? 8 : 400, onChange: teeth }}
        />
        {gear.type !== 'internal' && (
          <div className="quick">
            {usual.map((n) => (
              <button type="button" key={n} aria-pressed={gear.teeth === n} onClick={() => teeth(n)}>
                {n}
              </button>
            ))}
          </div>
        )}
        <SelectField
          label="Module"
          value={gear.module}
          options={kit.modules.map((m) => ({ value: m, label: `${m} mm` }))}
          onChange={(module) => change({ module })}
        />
        <Check
          label="Take the module of the gear it meets"
          checked={gear.match}
          onChange={(match) => change({ match })}
        />
      </Block>
      <Block title="Body">
        <NumberField
          {...{ label: gear.type === 'worm' ? 'Length' : 'Width', value: gear.width, unit: 'mm' }}
          {...{
            min: kit.step,
            max: kit.extent,
            step: kit.step * 5,
            onChange: (width: number) => change({ width }),
          }}
        />
        <SelectField
          label="Material"
          value={gear.material}
          options={materials}
          onChange={(material) => change({ material })}
        />
        <Fact label="Pitch diameter">
          {millimetres(gear.module * (gear.type === 'worm' ? 10 : gear.teeth))}
        </Fact>
      </Block>
      <button type="button" className="link" onClick={() => set({ gear: gearSettings(design, gear.type) })}>
        Back to the usual values
      </button>
    </>
  );
}

// ---------------------------------------------------------------- one thing selected

function PlatePanel({ design, plate }: { design: Design; plate: Plate }) {
  const { edit } = useStore();
  const kit = KITS[design.kind];
  const change = (patch: Partial<Plate>) => edit(updatePlate(design, plate.id, patch));
  const { shape } = plate;
  const mm = { unit: 'mm', step: kit.grid / 5 };
  const least = kit.step * 5;
  return (
    <>
      <Head
        {...{ design, id: plate.id, kind: { plate: 'Plate', bridge: 'Bridge', dial: 'Dial' }[plate.role] }}
      />
      <Issues design={design} ids={[plate.id]} />
      <Block title="Shape">
        {shape.type === 'round' && (
          <NumberField
            label="Diameter"
            value={shape.radius * 2}
            min={least}
            {...mm}
            onChange={(d) => change({ shape: { ...shape, radius: d / 2 } })}
          />
        )}
        {shape.type === 'rect' && (
          <>
            <NumberField
              label="Width"
              value={shape.width}
              min={least}
              {...mm}
              onChange={(width) => change({ shape: { ...shape, width } })}
            />
            <NumberField
              label="Height"
              value={shape.height}
              min={least}
              {...mm}
              onChange={(height) => change({ shape: { ...shape, height } })}
            />
          </>
        )}
        {shape.type === 'bridge' && (
          <NumberField
            label="Arm width"
            value={shape.radius * 2}
            min={least}
            {...mm}
            onChange={(d) => change({ shape: { ...shape, radius: d / 2 } })}
          />
        )}
        <NumberField
          label="Thickness"
          value={plate.thickness}
          unit="mm"
          min={kit.step}
          step={kit.step * 5}
          onChange={(thickness) => change({ thickness })}
        />
        <SelectField
          label="Material"
          value={plate.material}
          options={materials}
          onChange={(material) => change({ material })}
        />
      </Block>
      <Block title="Position">
        <NumberField label="X" value={plate.x} {...mm} onChange={(x) => change({ x })} />
        <NumberField label="Y" value={plate.y} {...mm} onChange={(y) => change({ y })} />
        <NumberField
          label="Underside at"
          value={plate.z}
          unit="mm"
          step={kit.step * 5}
          onChange={(z) => change({ z })}
        />
      </Block>
      <Actions design={design} ids={[plate.id]} />
    </>
  );
}

/** Where an arbor stands: as a point, and as a direction from what drives it. */
function Position({ design, arbor }: { design: Design; arbor: Arbor }) {
  const { edit } = useStore();
  const { train } = analyse(design);
  const kit = KITS[design.kind];
  const mm = { unit: 'mm', step: kit.grid / 5 };
  const driver = driverOf(design, train, arbor.id);
  const place = (patch: Partial<Arbor>) => edit(updateArbor(design, arbor.id, patch));
  const { lying } = arbor;
  return (
    <Block title="Position">
      <NumberField label="X" value={arbor.x} {...mm} onChange={(x) => place({ x })} />
      <NumberField label="Y" value={arbor.y} {...mm} onChange={(y) => place({ y })} />
      {driver && !lying && driver.distance > 1e-6 && !driver.arbor.lying && (
        <>
          <NumberField
            {...{
              label: `Direction from ${driver.driver.name}`,
              value: Number(driver.angle.toFixed(1)),
              unit: '°',
            }}
            {...{ min: -360, max: 720, step: 5 }}
            onChange={(a) => edit(setDirection(design, arbor.id, a))}
          />
          <Fact label="Distance to it">{millimetres(driver.distance)}</Fact>
        </>
      )}
      {lying && (
        <>
          <NumberField
            label="Direction"
            value={lying.angle}
            unit="°"
            step={5}
            onChange={(angle) => place({ lying: { ...lying, angle } })}
          />
          <NumberField
            label="Height"
            value={lying.z}
            {...mm}
            onChange={(z) => place({ lying: { ...lying, z } })}
          />
        </>
      )}
    </Block>
  );
}

function Motion({ design, arborId }: { design: Design; arborId: string }) {
  const { train, torques, speed } = analyse(design);
  if (train.ratio(arborId) === 0) return <p className="none">Nothing drives this arbor yet.</p>;
  const period = periodOf(design, train, arborId);
  const full = torques.get(arborId) ?? 0;
  const [value, unit] = torque(full);
  const root = train.root?.arbor;
  const r = train.ratio(arborId);
  return (
    <>
      {period !== null ? (
        <Fact label="One turn takes">{duration(period)}</Fact>
      ) : speed === 0 ? null : (
        <Fact label="Speed under load">{significant(Math.abs(speed * r))} rpm</Fact>
      )}
      {root && root.id !== arborId && (
        <Fact label={`Turns per turn of ${root.name}`}>{significant(Math.abs(r))}</Fact>
      )}
      {full !== 0 && (
        <Fact label="Torque">
          {value} {unit}
        </Fact>
      )}
    </>
  );
}

function ArborPanel({ design, arbor }: { design: Design; arbor: Arbor }) {
  const { edit, select } = useStore();
  const { staffs } = analyse(design);
  const kit = KITS[design.kind];
  const staff = staffs.find((s) => s.id === arbor.id);
  const change = (patch: Partial<Arbor>) => edit(updateArbor(design, arbor.id, patch));
  const carried = partsOn(design, arbor.id);
  const hosts = design.arbors.filter((a) => a.id !== arbor.id && a.x === arbor.x && a.y === arbor.y);
  const automatic = arbor.from === undefined && arbor.to === undefined;
  return (
    <>
      <Head {...{ design, id: arbor.id, kind: arbor.lying ? 'Arbor, lying flat' : 'Arbor' }} />
      <Issues design={design} ids={[arbor.id]} />
      <Position design={design} arbor={arbor} />
      <Block title="Arbor">
        <NumberField
          label="Diameter"
          value={arbor.diameter}
          unit="mm"
          min={kit.step}
          step={kit.step}
          onChange={(diameter) => change({ diameter })}
        />
        {!arbor.lying && (
          <SelectField
            label="Held by"
            value={arbor.hold}
            options={[
              { value: 'pivots', label: 'Pivots in two plates' },
              { value: 'post', label: 'A post on one plate' },
              ...(hosts.length > 0 || arbor.on
                ? [
                    {
                      value: 'sleeve' as const,
                      label: `${nameOf(design, arbor.on ?? hosts[0]?.id ?? '')}, as a sleeve`,
                    },
                  ]
                : []),
            ]}
            onChange={(hold) =>
              change({ hold, ...(hold === 'sleeve' && !arbor.on && hosts[0] ? { on: hosts[0].id } : {}) })
            }
          />
        )}
        {staff && staff.bearings.length > 0 && (
          <Fact label="Turns in">{staff.bearings.map((b) => b.name).join(', ')}</Fact>
        )}
        {staff && (
          <>
            <Check
              label="Reach from plate to plate"
              checked={automatic}
              onChange={(on) => {
                if (!on) return change({ from: staff.from, to: staff.to });
                const { from: _from, to: _to, ...rest } = arbor;
                edit({ ...design, arbors: design.arbors.map((a) => (a.id === arbor.id ? rest : a)) });
              }}
            />
            {automatic ? (
              <Fact label="From, to">
                {staff.from.toFixed(2)} to {millimetres(staff.to)}
              </Fact>
            ) : (
              <>
                <NumberField
                  label="Lower end"
                  value={staff.from}
                  unit="mm"
                  step={kit.step * 5}
                  onChange={(from) => change({ from })}
                />
                <NumberField
                  label="Upper end"
                  value={staff.to}
                  unit="mm"
                  step={kit.step * 5}
                  onChange={(to) => change({ to })}
                />
              </>
            )}
          </>
        )}
      </Block>
      <Block title="Motion">
        <Motion design={design} arborId={arbor.id} />
      </Block>
      <Block title="On this arbor">
        {carried.length === 0 && <p className="none">Nothing yet. Pick a gear above and click this arbor.</p>}
        <ul className="links">
          {carried.map((p) => (
            <li key={p.id}>
              <button type="button" className="link" onClick={() => select(p.id)}>
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      </Block>
      <Actions design={design} ids={[arbor.id]} />
    </>
  );
}

const KIND_NAMES: Record<Part['kind'], string> = {
  gear: 'Gear',
  motor: 'Motor',
  spring: 'Mainspring',
  weight: 'Weight',
  brake: 'Load',
  escapement: 'Escapement',
  hand: 'Hand',
  planetary: 'Planetary gears',
};

function PartPanel({ design, part }: { design: Design; part: Part }) {
  const { edit, select } = useStore();
  const arbor = design.arbors.find((a) => a.id === part.arborId);
  const kit = KITS[design.kind];
  if (!arbor) return null;
  const change = (patch: Partial<Part>) => edit(updatePart(design, part.id, patch));
  const fine = { unit: 'mm', step: kit.step * 5, min: kit.step };
  const height = (
    <NumberField
      {...{ label: arbor.lying ? 'Along its arbor' : 'Height of its middle', value: part.at, unit: 'mm' }}
      {...{ step: kit.step * 5, onChange: (at: number) => change({ at }) }}
    />
  );
  const kind =
    part.kind === 'gear'
      ? `${GEAR_TYPES[part.type].name}${part.type === 'worm' ? '' : ' gear'}`
      : KIND_NAMES[part.kind];
  return (
    <>
      <Head design={design} id={part.id} kind={kind} />
      <Issues design={design} ids={[part.id]} />
      {part.kind === 'gear' ? (
        <GearFields {...{ design, gear: part, change, height }} />
      ) : (
        <Block title="Settings">
          <Settings {...{ design, part, change, fine }} />
          {height}
        </Block>
      )}
      <Position design={design} arbor={arbor} />
      <Block title="Motion">
        <Motion design={design} arborId={part.arborId} />
        <button type="button" className="link" onClick={() => select(arbor.id)}>
          Go to {arbor.name}
        </button>
      </Block>
      <Actions design={design} ids={[part.id]} />
    </>
  );
}

function GearFields(props: {
  design: Design;
  gear: GearPart;
  change: (patch: Partial<GearPart>) => void;
  height: ReactNode;
}) {
  const { design, gear, change, height } = props;
  const { edit, select } = useStore();
  const { train, torques } = analyse(design);
  const kit = KITS[design.kind];
  const worm = gear.type === 'worm';
  const contacts = train.contacts.filter((c) => c.a.id === gear.id || c.b.id === gear.id);
  const load = toothLoad(gear, torques.get(gear.arborId) ?? 0);
  const modules = kit.modules.includes(gear.module)
    ? kit.modules
    : [...kit.modules, gear.module].sort((a, b) => a - b);
  return (
    <>
      <Block title="Teeth">
        <NumberField
          {...{ label: worm ? 'Starts' : 'Teeth', value: gear.teeth, whole: true, buttons: true }}
          {...{ min: worm ? 1 : 6, max: worm ? 8 : 400, onChange: (teeth: number) => change({ teeth }) }}
        />
        <SelectField
          label="Module"
          value={gear.module}
          options={modules.map((m) => ({ value: m, label: `${m} mm` }))}
          onChange={(module) => change({ module })}
        />
        {gear.type === 'spur' && (
          <SelectField
            label="Tooth shape"
            value={gear.profile ?? 'involute'}
            options={[
              { value: 'watch', label: 'Watch' },
              { value: 'involute', label: 'Involute 20°' },
            ]}
            onChange={(profile) => change({ profile })}
          />
        )}
        {gear.type === 'helical' && (
          <NumberField
            label="Slant"
            value={gear.helix ?? 20}
            unit="°"
            min={-45}
            max={45}
            step={1}
            onChange={(helix) => change({ helix })}
          />
        )}
        {worm && (
          <>
            <NumberField
              label="Diameter in modules"
              value={gear.worm ?? 10}
              min={6}
              max={20}
              step={1}
              onChange={(w) => change({ worm: w })}
            />
            <Fact label="Angle of the thread">{fixed(leadAngle(gear) * DEG, 1)}°</Fact>
          </>
        )}
        {gear.type === 'bevel' && (
          <NumberField
            label="Runs with a gear of"
            value={gear.mateTeeth ?? gear.teeth}
            whole
            min={6}
            max={400}
            unit="teeth"
            onChange={(mateTeeth) => change({ mateTeeth })}
          />
        )}
        <Fact label="Pitch diameter">
          {millimetres(worm ? (gear.worm ?? 10) * gear.module : 2 * pitchRadius(gear))}
        </Fact>
        <Fact label="Outside diameter">{millimetres(2 * outerRadius(gear))}</Fact>
        {!worm && gear.type !== 'internal' && (
          <Fact label="Root diameter">{millimetres(2 * rootRadius(gear))}</Fact>
        )}
      </Block>
      {contacts.length > 0 && (
        <Block title="Meshes with">
          {contacts.map((c) => {
            const mate = c.a.id === gear.id ? c.b : c.a;
            const own = gear.teeth / mate.teeth;
            const needed = c.needed || centreDistance(c.a, c.b);
            return (
              <div key={c.id} className="lot">
                <button type="button" className="link" onClick={() => select(mate.id)}>
                  {mate.name}, {mate.teeth} {mate.type === 'worm' ? 'starts' : 'teeth'}
                </button>
                {!worm && mate.type !== 'worm' && (
                  <NumberField
                    {...{
                      label: 'Teeth ratio to it',
                      value: Number(own.toFixed(3)),
                      min: 0.05,
                      max: 20,
                      step: 0.5,
                    }}
                    onChange={(r) => change({ teeth: teethFor(mate.teeth, r) })}
                  />
                )}
                {needed > 0 && (
                  <Fact label="Distance" bad={c.fault !== null}>
                    {millimetres(c.distance)}
                    {c.fault && `, needs ${millimetres(needed)}`}
                  </Fact>
                )}
                {(c.fault?.kind === 'far' || c.fault?.kind === 'close') && (
                  <button type="button" className="act" onClick={() => edit(closeGap(design, mate, gear))}>
                    Set the right distance
                  </button>
                )}
              </div>
            );
          })}
        </Block>
      )}
      <Block title="Body">
        <NumberField
          {...{
            label: worm ? 'Length' : 'Width',
            value: gear.width,
            unit: 'mm',
            min: kit.step,
            step: kit.step * 5,
          }}
          onChange={(width) => change({ width })}
        />
        {height}
        <SelectField
          label="Material"
          value={gear.material}
          options={materials}
          onChange={(material) => change({ material })}
        />
        {gear.type !== 'worm' && gear.type !== 'bevel' && gear.type !== 'internal' && gear.teeth > 14 && (
          <NumberField
            label="Spokes"
            value={gear.spokes}
            whole
            min={0}
            max={8}
            buttons
            onChange={(spokes) => change({ spokes })}
          />
        )}
        {gear.type === 'bevel' && (
          <button
            type="button"
            className="act"
            onClick={() => change({ facing: gear.facing === -1 ? 1 : -1 })}
          >
            Turn the cone around
          </button>
        )}
      </Block>
      {load.stress > 0 && (
        <Block title="Strength">
          <Fact label="Force on a tooth">
            {load.force < 0.1 ? `${significant(load.force * 1000)} mN` : `${significant(load.force)} N`}
          </Fact>
          <Fact label="Bending stress">{significant(load.stress)} MPa</Fact>
          <Fact label="Safety" bad={load.safety < 1.5}>
            {load.safety > 100 ? 'over 100' : `${fixed(load.safety, 1)} times`}
          </Fact>
        </Block>
      )}
    </>
  );
}

const BEATS = [14400, 18000, 19800, 21600, 25200, 28800, 36000];

/** The numbers that belong to each kind of part. */
function Settings(props: {
  design: Design;
  part: Exclude<Part, GearPart>;
  change: (patch: Partial<Part>) => void;
  fine: { unit: string; step: number; min: number };
}) {
  const { part, change, fine } = props;
  const micro = props.design.kind === 'watch';
  switch (part.kind) {
    case 'motor':
      return (
        <>
          <NumberField
            label="Speed without load"
            value={part.rpm}
            unit="rpm"
            min={1}
            max={60000}
            step={50}
            onChange={(rpm) => change({ rpm })}
          />
          <NumberField
            label="Torque when held still"
            value={part.torque}
            unit="N·m"
            min={0.001}
            step={0.1}
            onChange={(t) => change({ torque: t })}
          />
        </>
      );
    case 'brake':
      return (
        <NumberField
          label="Torque it needs"
          value={part.torque}
          unit="N·m"
          min={0}
          step={0.5}
          onChange={(t) => change({ torque: t })}
        />
      );
    case 'spring':
      return (
        <>
          <NumberField
            {...{
              label: 'Torque when wound',
              value: part.torque * 1000,
              unit: 'mN·m',
              min: 0.01,
              max: 1e5,
              step: micro ? 0.5 : 10,
            }}
            onChange={(t) => change({ torque: t / 1000 })}
          />
          <NumberField
            label="Turns until empty"
            value={part.turns}
            min={0.5}
            max={50}
            step={0.5}
            onChange={(turns) => change({ turns })}
          />
          <NumberField
            label="Torque left at the end"
            value={part.fade * 100}
            unit="%"
            min={10}
            max={100}
            step={5}
            onChange={(f) => change({ fade: f / 100 })}
          />
          <NumberField
            label="Barrel radius"
            value={part.radius}
            {...fine}
            onChange={(radius) => change({ radius })}
          />
          <NumberField
            label="Barrel height"
            value={part.height}
            {...fine}
            onChange={(height) => change({ height })}
          />
        </>
      );
    case 'weight':
      return (
        <>
          <NumberField
            label="Mass"
            value={part.mass}
            unit="kg"
            min={0.01}
            step={0.1}
            onChange={(mass) => change({ mass })}
          />
          <NumberField
            label="Drum radius"
            value={part.drum}
            {...fine}
            onChange={(drum) => change({ drum })}
          />
          <NumberField
            label="Drop"
            value={part.drop}
            unit="mm"
            min={10}
            step={50}
            onChange={(drop) => change({ drop })}
          />
        </>
      );
    case 'hand':
      return (
        <NumberField label="Length" value={part.length} {...fine} onChange={(length) => change({ length })} />
      );
    case 'planetary':
      return (
        <>
          <NumberField
            label="Sun teeth"
            value={part.sun}
            whole
            buttons
            min={10}
            max={100}
            onChange={(sun) => change({ sun })}
          />
          <NumberField
            label="Planet teeth"
            value={part.planet}
            whole
            buttons
            min={10}
            max={100}
            onChange={(planet) => change({ planet })}
          />
          <Fact label="Ring teeth">{ringOfPlanetary(part)}</Fact>
          <NumberField
            label="Planets"
            value={part.planets}
            whole
            buttons
            min={2}
            max={6}
            onChange={(planets) => change({ planets })}
          />
          <Fact label="Reduction">{ratio(1 + ringOfPlanetary(part) / part.sun)}</Fact>
          <NumberField
            label="Module"
            value={part.module}
            unit="mm"
            min={0.2}
            max={10}
            step={0.5}
            onChange={(module) => change({ module })}
          />
          <NumberField label="Width" value={part.width} {...fine} onChange={(width) => change({ width })} />
        </>
      );
    case 'escapement': {
      const beats = Math.round(part.hz * 7200);
      return (
        <>
          <NumberField
            label="Escape wheel teeth"
            value={part.teeth}
            whole
            buttons
            min={10}
            max={40}
            onChange={(teeth) => change({ teeth })}
          />
          <NumberField
            label="Escape wheel radius"
            value={part.radius}
            {...fine}
            onChange={(radius) => change({ radius })}
          />
          {part.type === 'lever' ? (
            <>
              <SelectField
                label="Beats per hour"
                value={beats}
                options={(BEATS.includes(beats) ? BEATS : [...BEATS, beats]).map((b) => ({
                  value: b,
                  label: fixed(b, 0),
                }))}
                onChange={(b) => change({ hz: b / 7200 })}
              />
              <NumberField
                label="Balance radius"
                value={part.balanceRadius}
                {...fine}
                onChange={(balanceRadius) => change({ balanceRadius })}
              />
              <NumberField
                label="Balance height"
                value={part.balanceAt}
                unit="mm"
                step={fine.step}
                onChange={(balanceAt) => change({ balanceAt })}
              />
              <NumberField
                label="Direction to the lever"
                value={part.direction}
                unit="°"
                step={5}
                onChange={(direction) => change({ direction })}
              />
              <NumberField
                label="Direction to the balance"
                value={part.balanceDirection}
                unit="°"
                step={5}
                onChange={(balanceDirection) => change({ balanceDirection })}
              />
            </>
          ) : (
            <>
              <NumberField
                label="Pendulum length"
                value={part.pendulum}
                unit="mm"
                min={20}
                step={1}
                onChange={(pendulum) => change({ pendulum })}
              />
              <NumberField
                label="Bob radius"
                value={part.bob}
                {...fine}
                onChange={(bob) => change({ bob })}
              />
            </>
          )}
        </>
      );
    }
  }
}

// ---------------------------------------------------------------- several things, groups

function Several({ design, ids }: { design: Design; ids: string[] }) {
  const { select } = useStore();
  return (
    <>
      <header className="head">
        <small>Selected</small>
        <h1>{ids.length} things</h1>
      </header>
      <Arranging design={design} ids={ids} />
      <Actions design={design} ids={ids} />
      <Block title="Which ones">
        <ul className="links">
          {ids.map((id) => (
            <li key={id}>
              <button type="button" className="link" onClick={() => select(id)}>
                {nameOf(design, id)}
              </button>
            </li>
          ))}
        </ul>
      </Block>
    </>
  );
}

function GroupPanel({ design, id }: { design: Design; id: string }) {
  const { edit, select } = useStore();
  const members = design.groups.find((g) => g.id === id)?.members ?? [];
  return (
    <>
      <Head design={design} id={id} kind="Group" />
      <p className="none">Its members move, turn, hide and lock together.</p>
      <Block title="Members">
        <ul className="links">
          {members.map((m) => (
            <li key={m}>
              <button type="button" className="link" onClick={() => select(m)}>
                {nameOf(design, m)}
              </button>
            </li>
          ))}
        </ul>
        <Act icon="group" label="Take the group apart" onClick={() => edit(ungroup(design, id), members)} />
      </Block>
      <Arranging design={design} ids={[id]} />
      <Actions design={design} ids={[id]} />
    </>
  );
}

const ARRANGE: { how: Parameters<typeof arrange>[2]; icon: IconName; label: string; least: number }[] = [
  { how: 'column', icon: 'column', label: 'Same X', least: 2 },
  { how: 'row', icon: 'row', label: 'Same Y', least: 2 },
  { how: 'spaceX', icon: 'row', label: 'Space out X', least: 3 },
  { how: 'spaceY', icon: 'column', label: 'Space out Y', least: 3 },
  { how: 'mirrorX', icon: 'mirrorX', label: 'Mirror in X', least: 2 },
  { how: 'mirrorY', icon: 'mirrorY', label: 'Mirror in Y', least: 2 },
  { how: 'left', icon: 'left', label: 'Turn 15° left', least: 2 },
  { how: 'right', icon: 'right', label: 'Turn 15° right', least: 2 },
];

function Arranging({ design, ids }: { design: Design; ids: string[] }) {
  const { edit } = useStore();
  const count = arborsOf(design, ids).size + design.plates.filter((p) => ids.includes(p.id)).length;
  return (
    <Block title="Arrange">
      <div className="acts">
        {ARRANGE.map((a) => (
          <Act
            key={a.how}
            {...a}
            disabled={count < a.least}
            onClick={() => edit(arrange(design, ids, a.how))}
          />
        ))}
      </div>
    </Block>
  );
}

function Actions({ design, ids }: { design: Design; ids: string[] }) {
  const { edit } = useStore();
  const act = (made: { design: Design; id: string } | null) => made && edit(made.design, [made.id]);
  const several = ids.length > 1;
  return (
    <section className="acts last">
      {several && <Act icon="group" label="Group" onClick={() => act(group(design, ids))} />}
      <Act icon="copy" label="Duplicate" onClick={() => act(duplicate(design, ids))} />
      <Act icon="bin" label="Delete" onClick={() => edit(remove(design, ids), [])} />
    </section>
  );
}

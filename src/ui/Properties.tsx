import type { ReactNode } from 'react';
import { pendulumOf, standOf, updateBase } from '../engine/base';
import {
  BUILT,
  buildAs,
  FACES,
  HELD,
  type Held,
  heldBy,
  noFace,
  opened,
  SEATS,
  type Seat,
  seatAs,
  seatOf,
} from '../engine/build';
import { CASES, caseAs, caseOf, hasCrown, updateCase } from '../engine/case';
import {
  addArbor,
  addFoot,
  arborsOf,
  arrange,
  bridgePoints,
  bringInLine,
  closeGap,
  closeHeight,
  defaultMaterial,
  defaultWidth,
  duplicate,
  faceAs,
  gearSettings,
  group,
  layArbor,
  matchTeeth,
  moveToArbor,
  outOfLine,
  remove,
  removeFoot,
  rename,
  setDirection,
  stretchTo,
  teethFor,
  toggleHeld,
  ungroup,
  updateArbor,
  updatePart,
  updatePlate,
} from '../engine/compose';
import { centreDistance } from '../engine/contact';
import {
  type Arbor,
  arborLabel,
  BASE,
  type Base,
  bodyOf,
  CASE,
  type Case,
  type Design,
  type EnginePart,
  type EscapementPart,
  GEAR_TYPES,
  type GearPart,
  type HandPart,
  isEngine,
  isGear,
  isLoad,
  isMachine,
  isSource,
  KITS,
  leadAngle,
  nameOf,
  outerRadius,
  type Part,
  type Plate,
  partsOn,
  sameSpot,
} from '../engine/design';
import { lyingSpan, mainPlate } from '../engine/frame';
import { pitchRadius, rootRadius } from '../engine/gear';
import { armOf, isOpen, marksOf } from '../engine/openframe';
import { linksOf, specOf } from '../engine/parts';
import { rolling } from '../engine/parts/rails';
import { gainOf, periodOf, storesOf, storeTurns, tooFar, usualSwing } from '../engine/regulator';
import { driverOf } from '../engine/train';
import { analyse } from '../state/analysis';
import { useReadings } from '../state/readings';
import { type Tool, useShown, useStore } from '../state/store';
import { Fix } from './Advice';
import { millimetres } from './Dimension';
import { Check, Fact, More, NumberField, SelectField, TextField } from './Fields';
import { duration, fixed, ratio, signed, significant, torque } from './format';
import { BackToWish } from './Helper';
import { Explained } from './Hint';
import { Icon, type IconName } from './Icon';
import { materials, rodOf } from './materials';
import { Acts } from './parts/Acts';
import { ArborDetails, GearDetails, PowerDetails } from './parts/details';
import { Controls, PartFields } from './parts/fields';
import { Setting } from './parts/setting';
import { AddGear } from './Quick';
import { StrengthBlock, Weakness } from './Strength';
import { keyOf, madeBy, stepsOf, TOOLS } from './tools';

const DEG = 180 / Math.PI;
/** The panel on the right: settings of the tool in use, else of what is selected, else the whole design. */
export function Properties() {
  const design = useShown();
  const { tool, selection } = useStore();
  const [id] = selection;
  const inside = () => {
    if (tool === 'gear') return <GearTool design={design} />;
    if (tool !== 'select' && tool !== 'measure' && id === undefined) return <ToolPanel tool={tool} />;
    if (id === undefined) return <Overview design={design} />;
    if (id === BASE && design.base && selection.length === 1)
      return <BasePanel design={design} base={design.base} />;
    if (id === CASE && design.case && selection.length === 1)
      return <CasePanel design={design} around={design.case} />;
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
      <What of={madeBy(design, id)} />
    </header>
  );
}

/** What a part is, for whoever wants to know. Once open, it stays open from one part to the next. */
const What = ({ of }: { of: string | undefined }) =>
  of && (
    <More label="What is this?">
      <Explained of={of} />
    </More>
  );

/** What the tool in hand makes, until it is put on the drawing. */
function ToolPanel({ tool }: { tool: Tool }) {
  const { set } = useStore();
  const entry = TOOLS.find((t) => t.tool === tool);
  if (!entry) return null;
  return (
    <>
      <header className="head">
        <small>In your hand</small>
        <h1>{entry.label}</h1>
        <p>The line below the drawing says where to click.</p>
      </header>
      <section className="roomy">
        <Explained of={keyOf(entry)} />
      </section>
      <button type="button" className="link" onClick={() => set({ tool: 'select' })}>
        Put it back
      </button>
    </>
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
      <BackToWish id={design.id} />
      {mainPlate(design) && <Built design={design} />}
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
          <p className="none">
            In any order you like. A click picks the tool. Point at a word with dots below it to see what it
            means.
          </p>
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
      {!empty && <Controls design={design} />}
      {!empty && <Setting design={design} />}
      {!empty && <Performance design={design} />}
      {!empty && <StrengthBlock design={design} />}
      {!empty && <PowerDetails design={design} />}
      {!empty && <Size design={design} />}
    </>
  );
}

/** What holds the design, and how it sits. Both can be changed at any time, and everything stays in its place. */
function Built({ design }: { design: Design }) {
  const { edit, set } = useStore();
  const face = design.face ?? 'behind';
  return (
    <Block title="How it is built">
      <Segments
        {...{ label: 'Held by', names: HELD, now: heldBy(design) }}
        onPick={(held: Held) => edit(buildAs(design, held))}
      />
      {design.kind === 'watch' && (
        <>
          <Segments
            {...{ label: 'Dial', names: FACES, now: face }}
            onPick={(side: keyof typeof FACES) => {
              const why = side === face ? null : noFace(design);
              if (why) set({ notice: why });
              else edit(faceAs(design, side));
            }}
          />
          <Segments
            {...{ label: 'Case', names: CASES, now: design.case?.style ?? 'none' }}
            onPick={(style: keyof typeof CASES) => edit(caseAs(design, style))}
          />
        </>
      )}
      <Segments
        {...{ label: 'How it sits', names: SEATS, now: seatOf(design) }}
        onPick={(seat: Seat) => edit(seatAs(design, seat))}
      />
      <p className="none">Change it at any time. The gears stay where they are.</p>
    </Block>
  );
}

/** A few buttons in a row, of which one is on. */
function Segments<T extends string>(props: {
  label: string;
  names: Record<T, string>;
  now: T | null;
  onPick: (value: T) => void;
}) {
  const { label, names, now, onPick } = props;
  return (
    <fieldset className="built">
      <legend>{label}</legend>
      <span className="segments">
        {(Object.keys(names) as T[]).map((value) => (
          <button key={value} type="button" aria-pressed={now === value} onClick={() => onPick(value)}>
            {names[value]}
          </button>
        ))}
      </span>
    </fieldset>
  );
}

/** What each train in the design achieves. */
function Performance({ design }: { design: Design }) {
  const { train } = analyse(design);
  if (train.conflicts.length > 0) return null;
  const timed = design.parts.filter(
    (p): p is EscapementPart => p.kind === 'escapement' && storesOf(train, p.arborId).length > 0,
  );
  return (
    <>
      {timed.map((e) => (
        <Timing key={e.id} design={design} escapement={e} title={timed.length > 1 ? e.name : 'Performance'} />
      ))}
      <Driving design={design} drives={design.parts.filter(isEngine)} />
    </>
  );
}

function Timing(props: { design: Design; escapement: EscapementPart; title: string }) {
  const { design, escapement, title } = props;
  const { train } = analyse(design);
  const clock = useReadings((r) => r.clocks[escapement.id]);
  const stores = storesOf(train, escapement.arborId);
  const swing = usualSwing(train, escapement);
  const home = train.mechanism(escapement.arborId);
  const hand = design.parts.find(
    (p): p is HandPart => p.kind === 'hand' && p.shows === 'minute' && train.mechanism(p.arborId) === home,
  );
  const gain = hand ? gainOf(design, train, hand) : null;
  const lasts = stores.map((s) => storeTurns(s) * (periodOf(design, train, s.arborId) ?? 0));
  return (
    <Block title={title}>
      {clock && <Fact label="Beats per hour">{fixed(clock.beatsPerHour, 0)}</Fact>}
      <Fact
        label={escapement.type === 'lever' ? 'Swing of the balance' : 'Swing of the pendulum'}
        bad={tooFar(escapement, swing)}
      >
        ±{fixed(swing * DEG, escapement.type === 'lever' ? 0 : 1)}°
      </Fact>
      <Fact label="Runs for">{duration(Math.max(...lasts))}</Fact>
      {gain !== null && Math.abs(gain) < 3600 && (
        <Fact label="Hands gain" bad={Math.abs(gain) > 60}>
          {signed(gain)} s a day
        </Fact>
      )}
    </Block>
  );
}

function Driving({ design, drives }: { design: Design; drives: EnginePart[] }) {
  const { train, speedOf } = analyse(design);
  const loads = design.parts.filter((p) => isLoad(p) && train.ratio(p.arborId) !== 0);
  const works = design.parts.filter(
    (p) => (p.kind === 'slider' || p.kind === 'cam' || p.kind === 'geneva') && train.ratio(p.arborId) !== 0,
  );
  if (drives.length === 0 || loads.length + works.length === 0) return null;
  const [first] = drives;
  const over = rolling(design, speedOf);
  return (
    <Block title="Performance">
      {drives.map((d) => {
        const speed = speedOf(d.arborId);
        const label = `${specOf(d).label} speed under load`;
        return (
          <Fact key={d.id} label={d === first ? label : `${d.name}, speed`} bad={speed === 0}>
            {significant(speed)} rpm
          </Fact>
        );
      })}
      {over !== null && <Fact label="On the rails">{significant(over)} km/h</Fact>}
      {loads.map((l) => (
        <div key={l.id} className="lot">
          {!train.dependsOnLoad(l.arborId) && (
            <Fact label={`Ratio to ${l.name}`}>{ratio(1 / Math.abs(train.ratio(l.arborId)))}</Fact>
          )}
          <Fact label={train.dependsOnLoad(l.arborId) ? `Speed of ${l.name}` : 'Its speed'}>
            {significant(Math.abs(speedOf(l.arborId)))} rpm
          </Fact>
        </div>
      ))}
      {works.map((p) => (
        <Fact key={p.id} label={p.name}>
          {significant(Math.abs(speedOf(p.arborId)))} times a minute
        </Fact>
      ))}
    </Block>
  );
}

function Size({ design }: { design: Design }) {
  const gears = design.parts.filter(isGear).length;
  return (
    <Block title="Contents">
      <Fact label="Plates and bridges">{design.plates.length}</Fact>
      <Fact label="Arbors">{design.arbors.length}</Fact>
      {gears > 0 && <Fact label="Gears">{gears}</Fact>}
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
    gear.type === 'worm' ? [1, 2, 4] : isMachine(design) ? [18, 24, 36, 48, 60] : [7, 8, 10, 12, 60, 75, 80];
  return (
    <>
      <header className="head">
        <small>New gear</small>
        <h1>
          {type.name}
          {gear.type === 'worm' ? '' : ' gear'}
        </h1>
        <p>{type.use}</p>
        <What of={`gear ${gear.type}`} />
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
        <Fact label="Pitch diameter">
          {millimetres(gear.module * (gear.type === 'worm' ? 10 : gear.teeth))}
        </Fact>
        <More>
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
          <Check
            label="Take the module of the gear it meets"
            checked={gear.match}
            onChange={(match) => change({ match })}
          />
        </More>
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
  const [open, ring] = [isOpen(plate), plate.role === 'dial'];
  const housed = isMachine(design) && mainPlate(design)?.id === plate.id && !open;
  return (
    <>
      <Head
        {...{ design, id: plate.id }}
        kind={
          plate.role === 'dial'
            ? 'Dial'
            : plate.role === 'bridge'
              ? open
                ? 'Slim bridge'
                : 'Bridge'
              : open
                ? 'Open frame'
                : 'Plate'
        }
      />
      <Issues design={design} ids={[plate.id]} />
      <Block title="Shape">
        <SelectField
          label="Built as"
          value={open ? 'frame' : 'plates'}
          options={(['plates', 'frame'] as const).map((value) => ({
            value,
            label: BUILT[plate.role][value],
          }))}
          onChange={(as) => edit(opened(design, plate.id, as === 'frame'))}
        />
        {ring && (
          <SelectField
            label="Hours"
            value={marksOf(design, plate)}
            options={[
              { value: 'bars', label: 'Bars' },
              { value: 'roman', label: 'Roman numerals' },
            ]}
            onChange={(marks) => change({ marks })}
          />
        )}
        {open && (
          <NumberField
            label={ring ? 'Width of the ring' : 'Width of the bars'}
            value={armOf(design, plate)}
            min={least}
            {...mm}
            onChange={(arm) => change({ arm })}
          />
        )}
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
        {shape.type === 'bridge' && !open && (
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
        {housed && (
          <Check
            label="Walls around it, as a housing"
            checked={plate.walls ?? false}
            onChange={(walls) => change({ walls })}
          />
        )}
      </Block>
      {plate.role === 'bridge' && <Bridged design={design} plate={plate} />}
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

/** The slab under a design that stands, and its legs. */
function BasePanel({ design, base }: { design: Design; base: Base }) {
  const { edit } = useStore();
  const kit = KITS[design.kind];
  const stand = standOf(design);
  const change = (patch: Partial<Base>) => edit(updateBase(design, patch));
  const mm = { unit: 'mm', step: kit.grid / 5, min: kit.step * 5 };
  const swings = pendulumOf(design) !== undefined;
  const { width: _width, depth: _depth, air: _air, ...usual } = base;
  const own = Object.keys(usual).length < Object.keys(base).length;
  const round = (v: number) => Number(v.toFixed(2));
  return (
    <>
      <Head {...{ design, id: BASE, kind: 'Base' }} />
      <Issues design={design} ids={[BASE]} />
      <Block title="Shape">
        <SelectField
          label="Slab"
          value={base.round ? 'round' : 'square'}
          options={[
            { value: 'square', label: 'With corners' },
            { value: 'round', label: 'Round' },
          ]}
          onChange={(slab) => change({ round: slab === 'round' })}
        />
        {swings && (
          <SelectField
            label="Carried by"
            value={base.board ? 'board' : 'legs'}
            options={[
              { value: 'board', label: 'A board behind it' },
              { value: 'legs', label: 'Legs' },
            ]}
            onChange={(by) => change({ board: by === 'board' })}
          />
        )}
        {stand && (
          <>
            <NumberField
              label={base.round ? 'Diameter' : 'Width'}
              value={round(stand.right - stand.left)}
              {...mm}
              onChange={(width) => change({ width })}
            />
            {!base.round && (
              <NumberField
                label="Depth"
                value={round(stand.front - stand.back)}
                {...mm}
                onChange={(depth) => change({ depth })}
              />
            )}
            <NumberField
              label="Gap to the machine"
              value={round(stand.air)}
              {...{ ...mm, min: 0 }}
              onChange={(air) => change({ air })}
            />
          </>
        )}
        <NumberField
          label="Thickness"
          value={base.thickness}
          {...mm}
          onChange={(thickness) => change({ thickness })}
        />
        <SelectField
          label="Material"
          value={base.material}
          options={materials}
          onChange={(material) => change({ material })}
        />
      </Block>
      {own ? (
        <button type="button" className="link" onClick={() => edit({ ...design, base: usual })}>
          As large as the machine needs
        </button>
      ) : (
        <p className="none">It grows with the machine, until you type a size.</p>
      )}
      <Block title="Actions">
        <Act icon="bin" label="Take the base away" onClick={() => edit(remove(design, [BASE]), [])} />
      </Block>
    </>
  );
}

/** The case around a watch. How large it is follows from the movement in it. */
function CasePanel({ design, around }: { design: Design; around: Case }) {
  const { edit } = useStore();
  const kit = KITS[design.kind];
  const shell = caseOf(design);
  const { wall: _wall, ...usual } = around;
  const round = (v: number) => Number(v.toFixed(2));
  return (
    <>
      <Head {...{ design, id: CASE, kind: 'Case' }} />
      <Issues design={design} ids={[CASE]} />
      <Block title="Shape">
        <SelectField
          label="Made for"
          value={around.style}
          options={[
            { value: 'pocket', label: 'The pocket' },
            { value: 'wrist', label: 'The wrist' },
          ]}
          onChange={(style) => edit(caseAs(design, style))}
        />
        {shell && (
          <>
            <NumberField
              {...{ label: 'Thickness', unit: 'mm', step: kit.grid / 5, min: kit.step * 5 }}
              value={round(shell.outer - shell.inner)}
              onChange={(wall) => edit(updateCase(design, { wall }))}
            />
            <Fact label="Diameter outside">{millimetres(shell.outer * 2)}</Fact>
            <Fact label="Height of the case">{millimetres(shell.high - shell.low)}</Fact>
          </>
        )}
        <SelectField
          label="Material"
          value={around.material}
          options={materials}
          onChange={(material) => edit(updateCase(design, { material }))}
        />
      </Block>
      {around.wall === undefined ? (
        <p className="none">It is as large as the movement in it, and grows with it.</p>
      ) : (
        <button type="button" className="link" onClick={() => edit({ ...design, case: usual })}>
          Back to the usual thickness
        </button>
      )}
      {!hasCrown(design) && (
        <p className="none">
          Its crown is only for show. Add a Winding crown to the mainspring to have one that winds the watch.
        </p>
      )}
      <Block title="Actions">
        <Act icon="bin" label="Take the case away" onClick={() => edit(remove(design, [CASE]), [])} />
      </Block>
    </>
  );
}

/** What a bridge holds and stands on. */
function Bridged({ design, plate }: { design: Design; plate: Plate }) {
  const { edit } = useStore();
  const { staffs } = analyse(design);
  const points = bridgePoints(design, plate);
  const held = new Set(points.map((p) => p.staff?.id));
  const feet = points.filter((p) => !p.staff);
  const away = (s: { x: number; y: number }) =>
    Math.min(...points.map((p) => Math.hypot(p.x - s.x, p.y - s.y)));
  const near = staffs
    .filter((s) => s.hold === 'pivots' && !held.has(s.id))
    .filter((s, i, all) => all.findIndex((o) => sameSpot(o, s)) === i)
    .sort((a, b) => away(a) - away(b))
    .slice(0, 6);
  const name = (id: string) => {
    const arbor = design.arbors.find((a) => a.id === id);
    return arbor ? arborLabel(design, arbor) : (staffs.find((s) => s.id === id)?.name ?? '');
  };
  return (
    <Block title="Holds">
      {staffs
        .filter((s) => held.has(s.id) || near.includes(s))
        .map((s) => (
          <Check
            key={s.id}
            label={name(s.id)}
            checked={held.has(s.id)}
            onChange={() => edit(toggleHeld(design, plate.id, s.id))}
          />
        ))}
      {feet.map((f, i) => (
        <div key={f.index} className="feet">
          <span>
            Foot {i + 1}, at {f.x.toFixed(1)}, {f.y.toFixed(1)}
          </span>
          <button
            type="button"
            className="link"
            onClick={() => edit(removeFoot(design, plate.id, f.index))}
            disabled={points.length < 2}
          >
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="link" onClick={() => edit(addFoot(design, plate.id))}>
        Add a foot
      </button>
    </Block>
  );
}

/** Where an arbor stands: as a point, and as a direction from what drives it. */
function Position({ design, arbor }: { design: Design; arbor: Arbor }) {
  const { edit, follow } = useStore();
  const { train } = analyse(design);
  const kit = KITS[design.kind];
  const mm = { unit: 'mm', step: kit.grid / 5 };
  const driver = driverOf(design, train, arbor.id);
  const place = (patch: Partial<Arbor>) => edit(updateArbor(design, arbor.id, patch, follow));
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

function Motion({ design, body }: { design: Design; body: string }) {
  const { train, torques, speedOf } = analyse(design);
  const home = train.mechanism(body);
  if (!home || train.ratio(body) === 0) {
    const waits = design.parts.some((p) => isSource(p) && train.couldReach(p.arborId, body));
    const advice = analyse(design).advice();
    const own = (id: string) => design.parts.some((p) => p.id === id && [p.id, p.arborId].includes(body));
    if (waits) return <p className="none">Not joined to the drive now.</p>;
    return (
      <>
        <p className="none">Nothing drives this arbor yet.</p>
        {advice?.fix && advice.parts.some(own) && (
          <p className="fix">
            <Fix fix={advice.fix} />
          </p>
        )}
      </>
    );
  }
  const period = periodOf(design, train, body);
  const full = torques.get(body) ?? 0;
  const speed = speedOf(body);
  const [value, unit] = torque(full);
  const { root } = home;
  return (
    <>
      {period !== null ? (
        <Fact label="One turn takes">{duration(period)}</Fact>
      ) : speed === 0 ? null : (
        <Fact label="Speed under load">{significant(Math.abs(speed))} rpm</Fact>
      )}
      {root.id !== body && !train.dependsOnLoad(body) && (
        <Fact label={`Turns per turn of ${nameOf(design, root.id)}`}>
          {significant(Math.abs(train.ratio(body)))}
        </Fact>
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
  const { edit, select, follow } = useStore();
  const { staffs, train } = analyse(design);
  const kit = KITS[design.kind];
  const staff = staffs.find((s) => s.id === arbor.id);
  const ends = arbor.lying ? lyingSpan(design, arbor) : staff;
  const change = (patch: Partial<Arbor>) => edit(updateArbor(design, arbor.id, patch, follow));
  /** Leaves settings out, so that they follow from the rest again. */
  const clear = (...keys: (keyof Arbor)[]) => {
    const rest = Object.fromEntries(Object.entries(arbor).filter(([k]) => !keys.includes(k as keyof Arbor)));
    edit({
      ...design,
      arbors: design.arbors.map((a) => (a.id === arbor.id ? (rest as unknown as Arbor) : a)),
    });
  };
  const carried = partsOn(design, arbor.id);
  const others = design.arbors.filter((a) => a.id !== arbor.id && !a.lying);
  const hosts = others.filter((a) => sameSpot(a, arbor));
  const host = design.arbors.find((a) => a.id === (arbor.on ?? hosts[0]?.id));
  const off = outOfLine(design).find((o) => o.arbor.id === arbor.id);
  const automatic = arbor.from === undefined && arbor.to === undefined;
  const align = (id: string) => {
    if (id === '') return clear('inLine');
    const next = updateArbor(design, arbor.id, { inLine: id });
    // One that nothing drives yet can simply go there.
    edit(driverOf(design, train, arbor.id) ? next : bringInLine(next, arbor.id));
  };
  return (
    <>
      <Head {...{ design, id: arbor.id, kind: arbor.lying ? 'Arbor, lying flat' : 'Arbor' }} />
      <Issues design={design} ids={[arbor.id]} />
      <Weakness design={design} id={arbor.id} />
      {off && (
        <section className="fix">
          <Act
            icon="check"
            label="Bring it back in line"
            onClick={() => edit(bringInLine(design, arbor.id))}
          />
        </section>
      )}
      <Position design={design} arbor={arbor} />
      <Block title="Arbor">
        <SelectField
          label="Stands"
          value={arbor.lying ? 'lying' : 'upright'}
          options={[
            { value: 'upright', label: 'Upright' },
            { value: 'lying', label: 'Lying flat' },
          ]}
          onChange={(way) => edit(layArbor(design, arbor.id, way === 'lying'))}
        />
        <NumberField
          label="Diameter"
          value={arbor.diameter}
          unit="mm"
          min={kit.step}
          step={kit.step}
          onChange={(diameter) => change({ diameter })}
        />
        {ends && (
          <NumberField
            {...{ label: 'Length', value: ends.to - ends.from, unit: 'mm', min: kit.step }}
            step={kit.step * 5}
            onChange={(length) => edit(stretchTo(design, arbor.id, 'to', ends.from + length))}
          />
        )}
        {!arbor.lying && (
          <SelectField
            label="Held by"
            value={arbor.hold}
            options={[
              { value: 'pivots', label: 'Two plates' },
              { value: 'post', label: 'A fixed post' },
              ...(host
                ? [{ value: 'sleeve' as const, label: `${arborLabel(design, host)}, as a sleeve` }]
                : []),
            ]}
            onChange={(hold) => change({ hold, ...(hold === 'sleeve' && host ? { on: host.id } : {}) })}
          />
        )}
        {staff && staff.bearings.length > 0 && (
          <Fact label="Turns in">{staff.bearings.map((b) => b.name).join(', ')}</Fact>
        )}
        <More>
          <SelectField
            label="Material"
            {...rodOf(arbor, design.kind)}
            onChange={(material) => change({ material })}
          />
          {!arbor.lying && arbor.hold !== 'sleeve' && others.length > 0 && (
            <SelectField
              label="Keep in line with"
              value={arbor.inLine ?? ''}
              options={[
                { value: '', label: 'Nothing' },
                ...others.map((a) => ({ value: a.id, label: arborLabel(design, a) })),
              ]}
              onChange={align}
            />
          )}
          {ends && (
            <>
              <Check
                label={arbor.lying ? 'As long as what it carries' : 'Reach from plate to plate'}
                checked={automatic}
                onChange={(on) => (on ? clear('from', 'to') : change({ from: ends.from, to: ends.to }))}
              />
              {automatic ? (
                <Fact label="From, to">
                  {ends.from.toFixed(2)} to {millimetres(ends.to)}
                </Fact>
              ) : (
                <>
                  <NumberField
                    label={arbor.lying ? 'Near end' : 'Lower end'}
                    value={ends.from}
                    unit="mm"
                    step={kit.step * 5}
                    max={ends.to}
                    onChange={(from) => edit(stretchTo(design, arbor.id, 'from', from))}
                  />
                  <NumberField
                    label={arbor.lying ? 'Far end' : 'Upper end'}
                    value={ends.to}
                    unit="mm"
                    step={kit.step * 5}
                    min={ends.from}
                    onChange={(to) => edit(stretchTo(design, arbor.id, 'to', to))}
                  />
                </>
              )}
            </>
          )}
        </More>
      </Block>
      <Block title="Motion">
        <Motion design={design} body={arbor.id} />
      </Block>
      <ArborDetails design={design} id={arbor.id} />
      <Block title="On this arbor">
        <ul className="links">
          {carried.map((p) => (
            <li key={p.id}>
              <button type="button" className="link" onClick={() => select(p.id)}>
                {p.name}
              </button>
            </li>
          ))}
        </ul>
        <AddGear arborId={arbor.id} />
      </Block>
      <Actions design={design} ids={[arbor.id]} />
    </>
  );
}

function PartPanel({ design, part }: { design: Design; part: Part }) {
  const { edit, select, follow } = useStore();
  const arbor = design.arbors.find((a) => a.id === part.arborId);
  const kit = KITS[design.kind];
  if (!arbor) return null;
  const change = (patch: Partial<Part>) => edit(updatePart(design, part.id, patch, follow));
  const height = (
    <NumberField
      {...{ label: arbor.lying ? 'Along its arbor' : 'Height of its middle', value: part.at, unit: 'mm' }}
      {...{ step: kit.step * 5, onChange: (at: number) => change({ at }) }}
    />
  );
  const joined = linksOf(part);
  const seat = (
    <SelectField
      label="On arbor"
      value={arbor.id}
      options={[
        ...design.arbors
          .filter((a) => !joined.includes(a.id))
          .map((a) => ({ value: a.id, label: arborLabel(design, a) })),
        { value: '', label: 'One of its own' },
      ]}
      onChange={(id) => {
        if (id !== '') return edit(moveToArbor(design, part.id, id));
        const made = addArbor(design, arbor, arbor.lying ? { lying: arbor.lying } : {});
        edit(moveToArbor(made.design, part.id, made.id));
      }}
    />
  );
  const kind =
    part.kind === 'gear'
      ? `${GEAR_TYPES[part.type].name}${part.type === 'worm' ? '' : ' gear'}`
      : specOf(part).label;
  return (
    <>
      <Head design={design} id={part.id} kind={kind} />
      <Issues design={design} ids={[part.id]} />
      <Weakness design={design} id={part.id} />
      {part.kind === 'gear' ? (
        <GearFields {...{ design, gear: part, change, height, seat }} />
      ) : (
        <Block title="Settings">
          <Acts design={design} part={part} />
          <PartFields design={design} part={part} />
          {height}
          {seat}
        </Block>
      )}
      <Setting design={design} part={part} />
      {part.kind === 'planetary' && <GearDetails design={design} id={part.id} />}
      <Position design={design} arbor={arbor} />
      <Block title="Motion">
        <Motion design={design} body={bodyOf(part)} />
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
  seat: ReactNode;
}) {
  const { design, gear, change, height, seat } = props;
  const { edit, select } = useStore();
  const { train } = analyse(design);
  const kit = KITS[design.kind];
  const worm = gear.type === 'worm';
  const contacts = train.contacts.filter((c) => c.a.id === gear.id || c.b.id === gear.id);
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
        {(gear.type === 'helical' || (gear.type === 'internal' && gear.helix)) && (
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
            <SelectField
              label="Thread"
              value={(gear.helix ?? 1) < 0 ? -1 : 1}
              options={[
                { value: 1, label: 'Right-handed' },
                { value: -1, label: 'Left-handed' },
              ]}
              onChange={(hand) => change({ helix: hand * Math.abs(gear.helix || 5) })}
            />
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
        <More label="More about the teeth">
          <Fact label="Outside diameter">{millimetres(2 * outerRadius(gear))}</Fact>
          {!worm && gear.type !== 'internal' && (
            <Fact label="Root diameter">{millimetres(2 * rootRadius(gear))}</Fact>
          )}
        </More>
      </Block>
      {contacts.length > 0 && (
        <Block title="Meshes with">
          {contacts.map((c) => {
            const mate = c.a.id === gear.id ? c.b : c.a;
            const own = gear.teeth / mate.teeth;
            const needed = c.needed || centreDistance(c.a, c.b);
            const fitted = c.fault?.kind === 'unlike' ? matchTeeth(design, mate, gear) : null;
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
                {c.fault?.kind === 'height' && (
                  <button type="button" className="act" onClick={() => edit(closeHeight(design, mate, gear))}>
                    Set the right height
                  </button>
                )}
                {c.fault?.kind === 'unlike' && fitted && (
                  <button type="button" className="act" onClick={() => edit(fitted)}>
                    Make its teeth fit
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
        {seat}
        <Check
          label="Runs loose on its arbor"
          checked={gear.loose === true}
          onChange={(loose) => change({ loose })}
        />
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
        {gear.type === 'internal' && (
          <p className="none">What joins the ring to its arbor is left out of the drawing.</p>
        )}
      </Block>
      <GearDetails design={design} id={gear.id} />
    </>
  );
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
  const copy = () => {
    const made = duplicate(design, ids);
    if (made) edit(made.design, made.ids);
  };
  const several = ids.length > 1;
  return (
    <section className="acts last">
      {several && <Act icon="group" label="Group" onClick={() => act(group(design, ids))} />}
      <Act icon="copy" label="Duplicate" onClick={copy} />
      <Act icon="bin" label="Delete" onClick={() => edit(remove(design, ids), [])} />
    </section>
  );
}

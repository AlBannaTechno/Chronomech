import { type Design, isEngine, isLoad, type Part, type SourcePart, sourceOf } from '../engine/design';
import { asked, headroom } from '../engine/spine';
import { Choice } from '../first/ui/Choice';
import { Icon } from '../first/ui/Icon';
import { Slider } from '../first/ui/Slider';
import { analyse } from '../state/analysis';
import { useReadings } from '../state/readings';
import { tryOut, useShow } from '../state/show';
import { simulation } from '../state/simulation';
import { PACES, useStore } from '../state/store';
import { fixed, signed, significant } from '../ui/format';

/** What lets more or less of its power through. A spring or a weight has nothing like that. */
const VALVES: Partial<Record<SourcePart['kind'], string>> = {
  ...{ motor: 'Throttle', steam: 'Steam', waterwheel: 'Water', sails: 'Wind', turbine: 'Wind' },
  crank: 'Push',
};
/** How far the regulator goes each way, seconds a day. */
const TRIM = 120;

export function Dock() {
  const design = useStore((s) => s.design);
  const clock = useReadings((r) => r.clock !== null);
  return (
    <section className="dock" aria-label="Controls">
      <Play />
      {clock ? <Winding /> : <Powers design={design} />}
      <Pace design={design} timed={clock} />
    </section>
  );
}

function Play() {
  const { design, running, set } = useStore();
  const { stalled, clock } = useReadings();
  const { power } = useShow((s) => s.trial);
  const { train } = analyse(design);
  const locked = train.conflicts.length > 0;
  const source = sourceOf(design);
  const stuck = running && (clock ? !clock.running : source !== undefined && stalled && power > 0.01);
  const status = locked
    ? 'It cannot turn yet'
    : !train.root
      ? 'Nothing turns yet'
      : !running
        ? 'Paused'
        : clock
          ? clock.running
            ? 'Running'
            : clock.reserve > 0
              ? 'Stopped by itself'
              : 'Run down: wind it'
          : !source
            ? 'Turned by hand'
            : stuck
              ? 'Stalled: lower the load'
              : power <= 0.01
                ? 'No power'
                : 'Running';
  return (
    <div className="run">
      <button
        type="button"
        className="play"
        aria-label={running ? 'Stop' : 'Start'}
        disabled={!running && (locked || !train.root)}
        onClick={() => set({ running: !running })}
      >
        <Icon name={running ? 'pause' : 'play'} />
      </button>
      <p role="status" data-alert={stuck || locked}>
        {status}
      </p>
    </div>
  );
}

function Winding() {
  const wound = useReadings((r) => Math.round((r.clock?.reserve ?? 1) * 100));
  const { trim } = useShow((s) => s.trial);
  return (
    <>
      <div className="wind">
        <p>
          Wound <b>{wound}</b> <small>%</small>
        </p>
        <div>
          <button type="button" onClick={() => simulation.wind()}>
            <Icon name="wind" /> Wind up
          </button>
          {simulation.time() !== null && (
            <button type="button" onClick={() => simulation.setTime(today(), true)}>
              <Icon name="clock" /> Set to now
            </button>
          )}
        </div>
      </div>
      <Slider
        id="trim"
        label="Regulator"
        value={trim}
        min={-TRIM}
        max={TRIM}
        step={1}
        readout={signed(trim)}
        unit="s a day"
        onChange={(v) => tryOut({ trim: v })}
      />
    </>
  );
}

/** Seconds since midnight on the clock of this computer. */
function today() {
  const now = new Date();
  return (now.getHours() * 60 + now.getMinutes()) * 60 + now.getSeconds() + now.getMilliseconds() / 1000;
}

/** Goes a little past what the source can turn, so that a stall can be tried out. */
function rangeFor(most: number): number {
  const size = 10 ** Math.floor(Math.log10(most));
  return size * ([1.5, 2, 3, 4, 5, 6, 8, 10, 12].find((n) => n * size >= most * 1.1) ?? 12);
}

function Powers({ design }: { design: Design }) {
  const { power, load } = useShow((s) => s.trial);
  const { train } = analyse(design);
  const engine = design.parts.find(isEngine);
  const valve = engine && VALVES[engine.kind];
  const loads = design.parts.filter((p) => isLoad(p) && train.nodes.has(p.arborId));
  return (
    <>
      {valve && (
        <Slider
          id="power"
          label={valve}
          value={power}
          max={1}
          step={0.01}
          readout={fixed(power * 100, 0)}
          unit="%"
          onChange={(v) => tryOut({ power: v })}
        />
      )}
      {loads.length > 0 && <Load loads={loads} most={headroom(design, train)} value={load} />}
    </>
  );
}

function Load({ loads, most, value }: { loads: Part[]; most: number | null; value: number }) {
  const [one, ...others] = loads as [Part, ...Part[]];
  const torque = others.length === 0 ? asked(one) : 0;
  const props = { id: 'load', label: 'Load' };
  // One load has its real torque, and several are given as a share of what each was drawn with.
  if (torque > 0) {
    const range = rangeFor(torque * (most ?? 2));
    const held = value * torque;
    return (
      <Slider
        {...{ ...props, value: held, max: range, step: range / 200, unit: 'N·m' }}
        readout={significant(held)}
        onChange={(v) => tryOut({ load: v / torque })}
      />
    );
  }
  const max = Math.max(2, Math.ceil((most ?? 0) * 1.1));
  return (
    <Slider
      {...{ ...props, value, max, step: max / 100, unit: '%' }}
      readout={fixed(value * 100, 0)}
      onChange={(v) => tryOut({ load: v })}
    />
  );
}

const short = (pace: number) => (pace === 1 ? 'Real' : pace > 1 ? `×${pace}` : `1/${Math.round(1 / pace)}`);

function Pace({ design, timed }: { design: Design; timed: boolean }) {
  const { pace, set } = useStore();
  const motor = design.parts.some((p) => p.kind === 'motor');
  return (
    <Choice
      name="pace"
      legend={timed ? 'Speed of time' : 'Playback speed'}
      value={pace}
      options={(motor ? PACES.motor : PACES.clock).map((value) => ({ value, label: short(value) }))}
      onChange={(p) => set({ pace: p })}
    />
  );
}

import { EARTH_GRAVITY } from '../engine/clockwork';
import type { ClockSpec } from '../engine/machine';
import { useStore } from '../state/store';
import { useAnalysis } from '../state/useTrain';
import { Choice } from './Choice';
import { fixed, signed, significant } from './format';
import { Icon } from './Icon';
import { Slider } from './Slider';

const SLOWDOWNS = [
  { value: 600, label: '1/600' },
  { value: 120, label: '1/120' },
  { value: 10, label: '1/10' },
  { value: 1, label: 'Real' },
];
const PACES = [
  { value: 0.05, label: '1/20' },
  { value: 1, label: 'Real' },
  { value: 60, label: '×60' },
  { value: 720, label: '×720' },
];
const PLACES = [
  { value: 1.62, label: 'Moon' },
  { value: 3.72, label: 'Mars' },
  { value: EARTH_GRAVITY, label: 'Earth' },
  { value: 24.8, label: 'Jupiter' },
];
/** How far the regulator goes each way, seconds a day. */
const TRIM = 120;

export function Dock() {
  const clock = useStore((s) => s.machine.clock);
  return (
    <section className="dock" aria-label="Controls">
      {clock ? <ClockControls clock={clock} /> : <MotorControls />}
    </section>
  );
}

function PlayButton({ what, status, alert }: { what: string; status: string; alert: boolean }) {
  const { running, set } = useStore();
  return (
    <div className="run">
      <button
        type="button"
        className="play"
        aria-label={`${running ? 'Stop' : 'Start'} ${what}`}
        onClick={() => set({ running: !running })}
      >
        <Icon name={running ? 'pause' : 'play'} />
      </button>
      <p role="status" data-alert={alert}>
        {status}
      </p>
    </div>
  );
}

function ClockControls({ clock }: { clock: ClockSpec }) {
  const { running, pace, trim, gravity, set } = useStore();
  const going = useStore((s) => s.telemetry.clock?.running) ?? true;
  const wound = useStore((s) => Math.round((s.telemetry.clock?.reserve ?? 1) * 100));
  const stopped = running && !going;
  return (
    <>
      <PlayButton
        what="the clock"
        status={
          !running ? 'Paused' : going ? 'Running' : wound > 0 ? 'Stopped by itself' : 'Run down: wind it'
        }
        alert={stopped}
      />
      <div className="wind">
        <p>
          Wound <b>{wound}</b> <small>%</small>
        </p>
        <div>
          <button type="button" onClick={() => set({ windUp: { turns: clock.source.turns } })}>
            <Icon name="wind" /> Wind up
          </button>
          <button type="button" onClick={() => set({ setHands: { seconds: 'now' } })}>
            <Icon name="clock" /> Set to now
          </button>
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
        onChange={(v) => set({ trim: v })}
      />
      {clock.oscillator.type === 'pendulum' && (
        <Choice
          name="gravity"
          legend="Gravity of"
          value={gravity}
          options={PLACES}
          onChange={(g) => set({ gravity: g })}
        />
      )}
      <Choice
        name="pace"
        legend="Speed of time"
        value={pace}
        options={PACES}
        onChange={(p) => set({ pace: p })}
      />
    </>
  );
}

/** Goes a little past what the motor can turn, so that a stall can be tried out. */
function loadRange(capacity: number): number {
  if (!Number.isFinite(capacity)) return 100;
  const size = 10 ** Math.floor(Math.log10(capacity));
  return size * ([1.5, 2, 3, 4, 5, 6, 8, 10, 12].find((n) => n * size >= capacity * 1.1) ?? 12);
}

function MotorControls() {
  const { running, throttle, loadTorque, slowdown, set } = useStore();
  const range = loadRange(useAnalysis().train.capacity);
  const stalled = useStore((s) => s.telemetry.stalled) && running && throttle > 0;
  return (
    <>
      <PlayButton
        what="the motor"
        status={stalled ? 'Stalled: lower the load' : running ? 'Running' : 'Motor off'}
        alert={stalled}
      />
      <Slider
        id="throttle"
        label="Throttle"
        value={throttle}
        max={1}
        step={0.01}
        readout={fixed(throttle * 100, 0)}
        unit="%"
        onChange={(v) => set({ throttle: v })}
      />
      <Slider
        id="load"
        label="Brake load"
        value={loadTorque}
        max={range}
        step={range / 200}
        readout={significant(loadTorque)}
        unit="N·m"
        onChange={(v) => set({ loadTorque: v })}
      />
      <Choice
        name="slowdown"
        legend="Playback speed"
        value={slowdown}
        options={SLOWDOWNS}
        onChange={(v) => set({ slowdown: v })}
      />
    </>
  );
}

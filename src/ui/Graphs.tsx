import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { type Design, type EscapementPart, find, isEngine, isLoad, sourceOf } from '../engine/design';
import { specOf } from '../engine/parts';
import { type Store, storeTorque, swingFor } from '../engine/regulator';
import { analyse } from '../state/analysis';
import { usePanels } from '../state/panels';
import { useReadings } from '../state/readings';
import { useStore } from '../state/store';
import { briefly, fixed, significant, torque } from './format';
import { Icon } from './Icon';
import { niceStep } from './pane';

interface Sample {
  t: number;
  rpm: number;
  torque: number;
}
/** Samples to keep. Past that, every second one goes, so that the whole run stays in view. */
const KEEP = 400;

/** The arbor the graphs are about: the selected one, else the one that does the work. */
function subject(design: Design, selection: string[]) {
  const id = design.parts.find((p) => p.id === selection[0])?.arborId ?? selection[0];
  const { train } = analyse(design);
  const load = design.parts.find((p) => isLoad(p) && train.ratio(p.arborId) !== 0)?.arborId;
  return (
    design.arbors.find((a) => a.id === id) ??
    design.arbors.find((a) => a.id === (load ?? train.order.at(-1)?.arbor.id)) ??
    train.root?.arbor
  );
}

/** Collects what an arbor does while the design runs. */
function useHistory(design: Design, arborId: string | undefined): Sample[] {
  const [samples, setSamples] = useState<Sample[]>([]);
  const last = useRef(0);
  // Another arbor or a changed design starts anew.
  useEffect(() => setSamples([]), [design, arborId]);
  useEffect(
    () =>
      useReadings.subscribe((readings) => {
        const { running, pace: shown } = useStore.getState();
        if (!arborId || !running) return;
        const now = performance.now() / 1000;
        const dt = Math.min(0.5, now - last.current);
        last.current = now;
        const r = readings.arbors[arborId];
        if (!r) return;
        // A clock is watched in its own time. A motor starts in real time, however slowly it is shown.
        const pace = readings.clock ? shown : 1;
        setSamples((known) => {
          const thin = known.length > KEEP ? known.filter((_, i) => i % 2 === 0) : known;
          const t = known.length === 0 ? 0 : (known.at(-1) as Sample).t + dt * pace;
          return [...thin, { t, rpm: Math.abs(r.rpm), torque: Math.abs(r.torque) }];
        });
      }),
    [arborId],
  );
  return samples;
}

/** What the design does, as curves. */
export function Graphs() {
  const { design, selection } = useStore();
  const { set } = usePanels();
  const arbor = subject(design, selection);
  const samples = useHistory(design, arbor?.id);
  const source = sourceOf(design);
  const longest = samples.at(-1)?.t ?? 0;
  const [, unit] = briefly(longest);
  const per = { s: 1, min: 60, h: 3600 }[unit] ?? 1;
  const slow = Math.max(0, ...samples.map((s) => s.rpm)) < 1;
  const top = Math.max(0, ...samples.map((s) => s.torque));
  const [, force] = torque(top);
  const factor = { N·m: 1, mN·m: 1e3, µN·m: 1e6, nN·m: 1e9 }[force] ?? 1;
  const over = (y: (s: Sample) => number) => samples.map((s): [number, number] => [s.t / per, y(s)]);
  const waiting = source ? 'Press Run to see it.' : 'Add something that drives it first.';
  const time = (v: number) => `${Number(v.toPrecision(2))} ${unit}`;
  return (
    <section className="graphs" aria-label="Graphs">
      <header>
        <h2>{arbor ? arbor.name : 'Graphs'}</h2>
        <small>{arbor ? 'Select another arbor to see that one.' : ''}</small>
        <button type="button" className="plain" onClick={() => set({ graphs: false })}>
          <Icon name="close" /> Close
        </button>
      </header>
      <div>
        <Curve
          name="Speed"
          unit={slow ? 'turns an hour' : 'rpm'}
          points={over((s) => s.rpm * (slow ? 60 : 1))}
          {...{ across: time, waiting }}
        />
        <Curve
          name="Torque"
          unit={force}
          points={over((s) => s.torque * factor)}
          {...{ across: time, waiting }}
        />
        <Source design={design} />
      </div>
    </section>
  );
}

/** What the power source can do, with the point where it works now. */
function Source({ design }: { design: Design }) {
  const readings = useReadings();
  const running = useStore((s) => s.running);
  const { train, speed } = analyse(design);
  const source = sourceOf(design);
  if (source && isEngine(source)) {
    const effort = train.mechanism(source.arborId)?.efforts.find((e) => e.part?.id === source.id);
    if (!effort) return null;
    const way = Math.sign(effort.at(0, null)[0]) || 1;
    const gives = (rpm: number) => Math.max(0, way * effort.at((way * rpm * Math.PI) / 30, null)[0]);
    const free = ((specOf(source).source?.(source).speed ?? 0) * 30) / Math.PI;
    const now = running ? Math.abs(readings.arbors[source.arborId]?.rpm ?? 0) : speed;
    const points = Array.from({ length: 64 }, (_, i): [number, number] => [
      (free * i) / 60,
      gives((free * i) / 60),
    ]);
    const kilo = Math.max(...points.map(([, y]) => y)) > 2e4 ? 1000 : 1;
    return (
      <Curve
        name={`What the ${specOf(source).label.toLowerCase()} can give`}
        unit={kilo > 1 ? 'kN·m' : 'N·m'}
        points={points.map(([x, y]) => [x, y / kilo])}
        mark={[now, gives(now) / kilo]}
        across={(v) => `${fixed(v, free < 10 ? 1 : 0)} rpm`}
        waiting=""
      />
    );
  }
  const escapement = find(design, 'escapement');
  if (source?.kind !== 'spring' && source?.kind !== 'weight') return null;
  if (!escapement || train.ratio(escapement.arborId) === 0 || train.conflicts.length > 0) return null;
  const { clock } = readings;
  const need = train.perTorque(escapement.arborId);
  const swing = (left: number) => degrees(escapement, source, left, need);
  const spent = clock ? 1 - clock.reserve : 0;
  return (
    <Curve
      name={escapement.type === 'lever' ? 'Swing of the balance' : 'Swing of the pendulum'}
      unit="° to each side"
      points={Array.from({ length: 41 }, (_, i) => [(i / 40) * 100, swing(1 - i / 40)])}
      mark={[spent * 100, clock ? clock.amplitude : swing(1)]}
      across={(v) => `${fixed(100 - v, 0)}% wound`}
      waiting=""
    />
  );
}

const degrees = (e: EscapementPart, store: Store, left: number, need: number) =>
  (swingFor(e, storeTorque(store, left) / need) * 180) / Math.PI;

const said = (v: number, unit: string) => `${significant(v)}${unit.startsWith('°') ? '' : ' '}${unit}`;

const PAD = { left: 44, right: 12, top: 8, bottom: 20 };

/** One line on a quiet grid. The value under the pointer, or else the latest, stands beside the name. */
function Curve(props: {
  name: string;
  unit: string;
  points: [number, number][];
  /** A point to mark: where it works now. */
  mark?: [number, number];
  /** Writes a place along the bottom. */
  across: (x: number) => string;
  waiting: string;
}) {
  const { name, unit, points, mark, across, waiting } = props;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 260, height: 120 });
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const ready = points.length > 1;
  const right = Math.max(1e-9, ...points.map(([x]) => x));
  const highest = Math.max(1e-9, ...points.map(([, y]) => y), mark?.[1] ?? 0);
  const [wide, high] = [size.width - PAD.left - PAD.right, size.height - PAD.top - PAD.bottom];
  const step = niceStep(Math.max(1, high) / highest, 26);
  // A round number at the top, with the line below it.
  const roof = Math.ceil(highest / step + 0.02) * step;
  const px = (x: number) => PAD.left + (x / right) * wide;
  const py = (y: number) => PAD.top + high - (y / roof) * high;
  const near = at === null ? undefined : points[at];
  const shown = near ?? mark ?? points.at(-1);
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const x = ((e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left) / wide) * right;
    let best = 0;
    points.forEach(([v], i) => {
      if (Math.abs(v - x) < Math.abs((points[best]?.[0] ?? 0) - x)) best = i;
    });
    setAt(best);
  };
  const lines = Array.from({ length: Math.round(roof / step) + 1 }, (_, i) => i * step);
  const pace = niceStep(
    Math.max(1, wide) / right,
    Math.max(84, ...[across(0), across(right)].map((t) => t.length * 10)),
  );
  const places = Array.from({ length: Math.floor(right / pace + 1e-6) + 1 }, (_, i) => i * pace);
  return (
    <figure>
      <figcaption>
        <b>{name}</b>
        {ready && shown && (
          <output>
            {said(shown[1], unit)}
            <small>{near || mark ? ` at ${across(shown[0])}` : ''}</small>
          </output>
        )}
      </figcaption>
      <div ref={box}>
        {ready ? (
          <svg
            {...{ width: size.width, height: size.height }}
            role="img"
            aria-label={shown ? `${name}: ${said(shown[1], unit)}` : name}
            onPointerMove={move}
            onPointerLeave={() => setAt(null)}
          >
            {lines.map((v) => (
              <g key={v}>
                <path className="line" d={`M${PAD.left} ${py(v)}H${size.width - PAD.right}`} />
                <text x={PAD.left - 6} y={py(v) + 4} textAnchor="end">
                  {Number(v.toPrecision(3))}
                </text>
              </g>
            ))}
            {places.map((x) => (
              <text
                key={x}
                x={px(x)}
                y={size.height - 5}
                textAnchor={x === 0 ? 'start' : px(x) > size.width - 40 ? 'end' : 'middle'}
              >
                {across(x)}
              </text>
            ))}
            <path
              className="curve"
              d={points
                .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${px(x).toFixed(1)} ${py(y).toFixed(1)}`)
                .join('')}
            />
            {near && <path className="cross" d={`M${px(near[0])} ${PAD.top}V${PAD.top + high}`} />}
            {(near ?? mark) && (
              <circle
                className="dot"
                cx={px((near ?? mark)?.[0] ?? 0)}
                cy={py((near ?? mark)?.[1] ?? 0)}
                r={4.5}
              />
            )}
          </svg>
        ) : (
          <p className="none">{waiting}</p>
        )}
      </div>
    </figure>
  );
}

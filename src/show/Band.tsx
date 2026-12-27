import type { CSSProperties } from 'react';
import { sourceOf } from '../engine/design';
import { periodOf } from '../engine/regulator';
import { levelsOf, type Stop, shortened, spineOf } from '../engine/spine';
import { analyse } from '../state/analysis';
import { useReadings } from '../state/readings';
import { scaleAt } from '../state/show';
import { useStore } from '../state/store';
import { briefly, ratio, significant, torque } from '../ui/format';
import { stopName, timed } from './story';
import { useNarrow } from './useNarrow';

/**
 * The way of the power on one line. The band widens and warms as speed turns into force, in the same colours
 * as the dots on the parts.
 */
export function Band() {
  const design = useStore((s) => s.design);
  const narrow = useNarrow();
  const { train } = analyse(design);
  const stops = shortened(spineOf(design, train), narrow ? 5 : 7);
  if (stops.length === 0) return null;
  const level = levelsOf(design, train);
  const levels = stops.map((s) => level(s.body) ?? 0);
  const half = (t: number) => 10 + t * 40;
  const x = (i: number) => (i / stops.length) * 100;
  // Each arbor is a flat run, and each step between two of them a flare to the next width.
  const top: string[] = [];
  const bottom: string[] = [];
  levels.forEach((t, i) => {
    for (const at of [i === 0 ? 0 : x(i) + 1.5, i === stops.length - 1 ? 100 : x(i + 1) - 1.5]) {
      top.push(`${at}% ${50 - half(t)}%`);
      bottom.unshift(`${at}% ${50 + half(t)}%`);
    }
  });
  const colours = levels.map((t, i) => `${scaleAt(t)} ${x(i) + 50 / stops.length}%`);
  const style = {
    '--shape': `polygon(${[...top, ...bottom].join(',')})`,
    '--scale': colours.length > 1 ? `linear-gradient(90deg, ${colours.join(',')})` : scaleAt(levels[0] ?? 0),
    '--count': stops.length,
  } as CSSProperties;
  return (
    <section
      className="band"
      data-timed={timed(design)}
      style={style}
      aria-label="Speed and force from the first to the last part"
    >
      <ol>
        {stops.map((s, i) => (
          <Column
            key={s.body}
            stop={s}
            place={i === 0 ? 'first' : i === stops.length - 1 ? 'last' : 'between'}
          />
        ))}
      </ol>
      <div />
    </section>
  );
}

function Column({ stop, place }: { stop: Stop; place: 'first' | 'last' | 'between' }) {
  const design = useStore((s) => s.design);
  const r = useReadings((s) => s.arbors[stop.body]);
  const { train } = analyse(design);
  const period = periodOf(design, train, stop.body);
  // Wheels of a clock turn so slowly that the time for one turn says more than a speed.
  const [time, unit] = briefly(period ?? 0);
  const held = Math.abs(r?.torque ?? 0);
  const [force, size] = torque(held);
  return (
    <li>
      <h3>
        {stopName(design, stop, place)}
        {!timed(design) && stop.slower !== null && <span>{ratio(stop.slower)}</span>}
      </h3>
      {period ? (
        <p>
          <small>1 turn in</small> {time} <small>{unit}</small>
        </p>
      ) : (
        // Turned by hand it has no speed of its own.
        sourceOf(design) && (
          <p>
            {significant(Math.abs(r?.rpm ?? 0))} <small>rpm</small>
          </p>
        )
      )}
      {/* A train that works for nothing has only a trace of friction. */}
      {held > 1e-9 && (
        <p>
          {force} <small>{size}</small>
        </p>
      )}
    </li>
  );
}

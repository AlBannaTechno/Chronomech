import type { ReactNode } from 'react';
import type { DatePart, HandPart, MoonPart, Part, ReservePart } from '../../engine/design';
import { circle } from '../../engine/outline';
import { specOf } from '../../engine/parts';
import { DRIVE, fingerShape, fingerTeeth, innerWheel, polar } from '../../engine/parts/calendar';
import { DAYS, dateRing, dateWorks } from '../../engine/parts/date';
import { moonLevels, moonShape, moonWorks, starShape, starsOf } from '../../engine/parts/moon';
import { needleShape, SWEEP } from '../../engine/parts/reserve';
import { AT_START } from '../../engine/parts/types';
import type { Drawing } from './drawing';
import { BLUED, FILL, facePath, path } from './paint';

const NIGHT = '#6f8598';
const MOON = '#f2e6c4';
const INK = '#4a3d32';
const NUMBERS = Array.from({ length: DAYS }, (_, i) => i + 1);

/** Turns with something that moves inside a part. Until the simulation says so, it stands as at the start. */
export function Moving({ part, name, children }: { part: Part; name: string; children: ReactNode }) {
  const angle = specOf(part).motions?.(part, AT_START)[name] ?? 0;
  return (
    <g data-motion={`${part.id} ${name}`} transform={`rotate(${((angle * 180) / Math.PI).toFixed(3)})`}>
      {children}
    </g>
  );
}

/** As it is read: what faces down is drawn from behind. */
const Faced = ({ faces, children }: { faces: 'up' | 'down'; children: ReactNode }) =>
  faces === 'down' ? <g transform="scale(-1 1)">{children}</g> : children;

function Works(props: {
  part: DatePart | MoonPart;
  module: number;
  finger: number;
  at: { x: number; y: number };
}) {
  const { part, module, finger, at } = props;
  return (
    <>
      <Moving part={part} name="wheel">
        <path
          d={facePath(innerWheel(DRIVE.wheel, module, part.width), module * 6)}
          fill={FILL.steel}
          fillRule="evenodd"
        />
      </Moving>
      <g transform={`translate(${at.x} ${at.y})`}>
        <Moving part={part} name="day">
          <path d={path(fingerShape(finger, module))} fill={FILL.steel} />
          <path
            d={facePath(innerWheel(DRIVE.day, module, part.width, 4), module * 2)}
            fill={FILL.brass}
            fillRule="evenodd"
          />
        </Moving>
      </g>
    </>
  );
}

export const date: Drawing<DatePart> = {
  plan: ({ part }) => {
    const { inner, numbers, tooth } = dateRing(part);
    const works = dateWorks(part);
    const window = 90 - part.window * 30;
    return (
      <Faced faces={part.faces}>
        <Works part={part} {...works} at={polar(works.distance, part.direction)} />
        <Moving part={part} name="ring">
          <path
            d={path(circle(part.radius), fingerTeeth(DAYS, inner + tooth, tooth))}
            fill="#f6efe2"
            fillRule="evenodd"
          />
          {NUMBERS.map((n) => (
            <g key={n} transform={`rotate(${window - ((n - 1) * 360) / DAYS}) translate(${numbers} 0)`}>
              <text
                {...{ textAnchor: 'middle', dominantBaseline: 'central' }}
                style={{ fontSize: part.radius * 0.125, fill: INK }}
                transform={`rotate(${-window}) scale(1 -1)`}
              >
                {n}
              </text>
            </g>
          ))}
        </Moving>
      </Faced>
    );
  },
  bars: (p) => {
    const half = p.width / 2;
    return [
      { low: -half, high: half, r: dateWorks(p).module * 16, fill: FILL.steel },
      { low: -half, high: half, r: p.radius, from: dateRing(p).inner, fill: '#f6efe2' },
    ];
  },
};

export const moon: Drawing<MoonPart> = {
  plan: ({ part }) => {
    const works = moonWorks(part);
    const { from, moon: r } = moonShape(part.radius);
    return (
      <Faced faces={part.faces}>
        <Works part={part} {...works} at={works.day} />
        {works.star && (
          <g transform={`translate(${works.star.x} ${works.star.y})`}>
            <Moving part={part} name="star">
              <path d={path(starShape(works.star.radius))} fill={FILL.steel} />
            </Moving>
          </g>
        )}
        <g transform={`translate(${works.disc.x} ${works.disc.y})`}>
          <Moving part={part} name="disc">
            <path d={edge(part, works.star?.module)} fill={NIGHT} />
            {[-1, 1].map((side) => (
              <circle key={side} cx={side * from} r={r} fill={MOON} />
            ))}
            {starsOf(part.radius).map(({ x, y, r: size }) => (
              <circle key={`${x} ${y}`} cx={x} cy={y} r={size} fill={MOON} />
            ))}
          </Moving>
        </g>
      </Faced>
    );
  },
  bars: (p) => {
    const { finger, width } = moonLevels(p);
    return [
      { low: finger - width / 2, high: finger + width / 2, r: moonWorks(p).module * 16, fill: FILL.steel },
    ];
  },
};
/** The disc: with teeth for a finger, or with fine ones for a wheel. */
const edge = (p: MoonPart, fine?: number) =>
  fine
    ? facePath(innerWheel(p.teeth, fine, 1), fine * 2)
    : path(fingerTeeth(p.teeth, p.radius, p.radius * 0.05));

export const reserve: Drawing<ReservePart> = {
  plan: ({ part }) => {
    const l = part.length;
    const [a, b] = [polar(l * 1.12, 90 + SWEEP), polar(l * 1.12, 90 - SWEEP)];
    return (
      <Faced faces={part.faces}>
        <path d={`M${a.x} ${a.y}A${l * 1.12} ${l * 1.12} 0 0 0 ${b.x} ${b.y}`} fill="none" />
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const way = 90 + SWEEP - 2 * SWEEP * t;
          const [p, q] = [polar(l * 1.12, way), polar(l * 1.28, way)];
          return <line key={t} x1={p.x} y1={p.y} x2={q.x} y2={q.y} strokeWidth={t % 1 === 0 ? 2 : 1} />;
        })}
        <Moving part={part} name="hand">
          <path d={path(needleShape(l))} fill={BLUED} />
        </Moving>
      </Faced>
    );
  },
  bars: (p) => [{ low: 0, high: 0, r: p.length, fill: BLUED }],
};

/** The ring of marks around a hand that is not in the middle of the dial. */
export const SubDial = ({ part }: { part: HandPart }) => {
  const [r, count] = [part.length * 1.16, part.shows === 'day' ? 24 : 60];
  return (
    <>
      <circle r={r} fill="#f8f2e7" fillOpacity={0.6} />
      {Array.from({ length: count }, (_, i) => {
        const long = i % (count === 60 ? 15 : 6) === 0;
        const a = (i / count) * 2 * Math.PI;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const from = r * (long ? 0.8 : 0.92);
        return <line key={i} x1={from * c} y1={from * s} x2={r * c} y2={r * s} strokeWidth={long ? 2 : 1} />;
      })}
    </>
  );
};

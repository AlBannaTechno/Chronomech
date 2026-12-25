import {
  arborOf,
  type CycloidalPart,
  type Design,
  type GovernorPart,
  type HarmonicPart,
  type LeverPart,
  type PlanetPart,
} from '../../engine/design';
import { gearOutline, STANDARD_PRESSURE_ANGLE, type Vec2 } from '../../engine/gear';
import { circle, spokeWindows } from '../../engine/outline';
import { cycloidSizes, discPose, holesIn, lobedDisc, TAKERS } from '../../engine/parts/cycloidal';
import {
  atRest,
  enginesOf,
  governorSizes,
  heightsAt,
  isAcross,
  type Swing,
} from '../../engine/parts/governor';
import { cupOutline, harmonicSizes, ringInside, waveLine } from '../../engine/parts/harmonic';
import { leverAngle, leverOutline, leverSizes, upIn } from '../../engine/parts/lever';
import {
  armOutline,
  armSizes,
  barAt,
  MOON_GEARS,
  MOON_TURNS,
  moonAt,
  moonOf,
  moonTrain,
  RING,
} from '../../engine/parts/planet';
import { valveAt } from '../../engine/parts/steam';
import { SKY } from '../../scene/parts/tones';
import type { CutProps, Drawing } from './drawing';
import { CAST, FILL, path } from './paint';

const DEG = 180 / Math.PI;
/** A path that is drawn once it is known. An empty one would have no place on the page. */
const NOTHING = 'M0 0';
/** A round as a path, which gets an outline on every drawing. */
const round = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const turn = (radians: number) => `rotate(${(radians * DEG).toFixed(3)})`;
const move = (x: number, y: number) => `translate(${x.toFixed(4)} ${y.toFixed(4)})`;
const line = ([a, b]: [Vec2, Vec2]) =>
  `M${a[0].toFixed(3)} ${a[1].toFixed(3)}L${b[0].toFixed(3)} ${b[1].toFixed(3)}`;

// ---------------------------------------------------------------- planets

const wheels = new Map<string, string>();
const wheel = (teeth: number, module: number) => {
  const key = `${teeth} ${module}`;
  const known =
    wheels.get(key) ?? path(gearOutline({ teeth, module, pressureAngle: STANDARD_PRESSURE_ANGLE }));
  wheels.set(key, known);
  return known;
};
const SMALL = MOON_GEARS.still / MOON_GEARS.small;
const BETWEEN = (SMALL * MOON_GEARS.large) / MOON_GEARS.between;

/** In the section every arm points to one side, where the planet stands at the start. */
function PlanetCut({ part: p, design, x, pane }: CutProps<PlanetPart>) {
  const { k } = pane.eye;
  const side = Math.cos(p.angle / DEG) < 0 ? -1 : 1;
  const bar = barAt(p);
  const { hub, post, foot } = armSizes(p, arborOf(design, p.arborId).diameter / 2);
  const spot = (dx: number, z: number) => pane.project({ x: x + side * dx, y: z });
  const box = (from: number, to: number, low: number, high: number, fill: string) => {
    const [a, b] = [spot(from, high), spot(to, low)];
    return (
      <rect
        {...{ x: Math.min(a.x, b.x), y: a.y, width: Math.abs(b.x - a.x), height: Math.max(1, b.y - a.y) }}
        fill={fill}
      />
    );
  };
  const ball = (dx: number, z: number, r: number, fill: string) => {
    const a = spot(dx, z);
    return <path d={round(a.x, a.y, r * k)} fill={fill} />;
  };
  if (p.radius === 0) return ball(0, p.at, p.size, SKY.sun);
  const [half, level] = [p.width / 2, bar + p.rise];
  const train = p.moon ? moonTrain(p) : null;
  const wheelAt = (dx: number, z: number, teeth: number, fill: string) =>
    train &&
    box(
      dx - (train.module * teeth) / 2,
      dx + (train.module * teeth) / 2,
      z - train.thick / 2,
      z + train.thick / 2,
      fill,
    );
  return (
    <>
      {box(-hub, p.radius + foot, bar - half, bar + half, FILL.brass)}
      {box(p.radius - post, p.radius + post, bar + half, level, FILL.steel)}
      {train && (
        <>
          {wheelAt(0, train.lower, MOON_GEARS.still, FILL.brass)}
          {wheelAt(train.second, train.lower, MOON_GEARS.small, FILL.steel)}
          {wheelAt(train.second, train.upper, MOON_GEARS.large, FILL.brass)}
          {wheelAt(train.third, train.upper, MOON_GEARS.between, FILL.steel)}
          {wheelAt(p.radius, train.upper, MOON_GEARS.last, FILL.steel)}
        </>
      )}
      {p.body === 'saturn' &&
        box(
          p.radius - p.size * RING,
          p.radius + p.size * RING,
          level - p.size * 0.05,
          level + p.size * 0.05,
          SKY.ring,
        )}
      {ball(p.radius, level, p.size, SKY[p.body])}
      {p.moon && ball(p.radius + moonOf(p).orbit, level, moonOf(p).size, SKY.moon)}
    </>
  );
}

export const planet: Drawing<PlanetPart> = {
  cut: PlanetCut,
  plan: ({ part: p, design }) => {
    const [r, sky] = [p.size, SKY[p.body]];
    if (p.radius === 0)
      return (
        <>
          {Array.from({ length: 16 }, (_, i) => (
            <path
              key={i}
              className="fine"
              d={`M${r * 1.12} 0H${r * (i % 2 ? 1.24 : 1.34)}`}
              transform={`rotate(${i * 22.5})`}
            />
          ))}
          <circle r={r} fill={sky} />
          <circle className="fine" r={r * 0.72} fill="none" />
        </>
      );
    const bore = arborOf(design, p.arborId).diameter / 2;
    const { hub, foot } = armSizes(p, bore);
    const { module, second, third } = moonTrain(p);
    const live = (what: string) => ({ 'data-live': `${p.id} ${what}` });
    const orbit = moonOf(p);
    return (
      <>
        <circle className="pitch" r={p.radius} fill="none" />
        <g {...live('arm')} transform={turn(p.angle / DEG)}>
          <path d={path(armOutline(p, bore))} fill={FILL.brass} />
          <circle r={hub * 0.84} fill={FILL.steel} />
          {p.moon && (
            <g className="fine">
              <g {...live('still')}>
                <path d={wheel(MOON_GEARS.still, module)} fill={FILL.brass} />
              </g>
              {(
                [
                  [second, 'large', MOON_GEARS.large],
                  [third, 'between', MOON_GEARS.between],
                  [p.radius, 'last', MOON_GEARS.last],
                ] as const
              ).map(([x, what, teeth]) => (
                <g key={what} transform={move(x, 0)}>
                  <g {...live(what)}>
                    <path d={wheel(teeth, module)} fill={what === 'large' ? FILL.brass : FILL.steel} />
                  </g>
                </g>
              ))}
              <circle r={hub * 0.84} fill={FILL.steel} />
            </g>
          )}
          <circle cx={p.radius} r={Math.min(foot, r)} fill={FILL.steel} />
          {p.body === 'saturn' && (
            <path
              d={path(circle(r * RING, 72), circle(r * 1.3, 72))}
              transform={move(p.radius, 0)}
              fill={SKY.ring}
              fillRule="evenodd"
            />
          )}
          <circle cx={p.radius} r={r} fill={sky} />
          {p.body === 'jupiter' && (
            <path
              className="fine"
              d={[-0.45, -0.15, 0.2, 0.5]
                .map((y) => {
                  const half = Math.sqrt(1 - y * y) * r;
                  return `M${p.radius - half} ${y * r}h${2 * half}`;
                })
                .join('')}
            />
          )}
        </g>
        {p.moon && (
          <g {...live('moon')} transform={turn(p.angle / DEG)}>
            <g transform={move(p.radius, 0)}>
              <g {...live('month')}>
                <path d={`M0 0H${orbit.orbit}`} />
                <circle cx={orbit.orbit} r={orbit.size} fill={SKY.moon} />
              </g>
            </g>
          </g>
        )}
      </>
    );
  },
  bars: (p, design) => {
    if (p.radius === 0)
      return Array.from({ length: 9 }, (_, i) => {
        const [low, high] = [-p.size + (2 * p.size * i) / 9, -p.size + (2 * p.size * (i + 1)) / 9];
        const mid = (low + high) / 2;
        return { low, high, r: Math.sqrt(p.size ** 2 - mid ** 2), fill: SKY.sun };
      });
    const bar = barAt(p) - p.at;
    const { hub, post } = armSizes(p, arborOf(design, p.arborId).diameter / 2);
    const half = p.width / 2;
    const gears = p.moon ? moonTrain(p) : null;
    return [
      { low: bar - half, high: bar + half, r: p.radius + p.width, fill: FILL.brass },
      { low: bar - half, high: bar + half, r: hub, fill: FILL.steel },
      ...(gears
        ? [
            {
              ...{ low: gears.lower - p.at - gears.thick / 2, high: gears.lower - p.at + gears.thick / 2 },
              ...{ r: (gears.module * MOON_GEARS.still) / 2, fill: FILL.brass },
            },
          ]
        : []),
      // The way of the post and of the ball around the axis, cut open.
      { low: bar + half, high: bar + p.rise, r: p.radius + post, from: p.radius - post, fill: FILL.steel },
      {
        ...{ low: bar + p.rise - p.size, high: bar + p.rise + p.size },
        ...{ r: p.radius + p.size, from: p.radius - p.size, fill: SKY[p.body] },
      },
    ];
  },
  live: (p, what, _, { turned }) => {
    const t = turned(p.arborId);
    const a = p.angle / DEG + t;
    if (what === 'month') return turn(moonAt(p, t).angle - a);
    if (what === 'still') return turn(-a);
    if (what === 'large') return turn(a * SMALL);
    if (what === 'between') return turn(-a * BETWEEN + Math.PI / MOON_GEARS.between);
    if (what === 'last') return turn(a * MOON_TURNS);
    return turn(a);
  },
  icon: (
    <>
      <circle cx="12" cy="12" r="2.6" />
      <circle cx="12" cy="12" r="6" strokeDasharray="1.5 2" />
      <circle cx="12" cy="12" r="9.4" strokeDasharray="1.5 2" />
      <circle cx="17.2" cy="9" r="1.5" fill="currentColor" />
      <circle cx="4.4" cy="17.4" r="2" fill="currentColor" />
    </>
  ),
};

// ---------------------------------------------------------------- strain wave gear

const BALLS = 22;

export const harmonic: Drawing<HarmonicPart> = {
  // Cut open in front of the teeth, because from above only the bottom of the cup would show.
  plan: ({ part: p, design }) => {
    const s = harmonicSizes(p);
    const bore = arborOf(design, p.arborId).diameter / 2;
    const shape = (what: string) => ({ 'data-shape': `${p.id} ${what}` });
    const ring = <path d={path(circle(s.outer, 120), ringInside(p))} fill={CAST} fillRule="evenodd" />;
    const bolts = Array.from({ length: 8 }, (_, i) => {
      const a = ((i + 0.5) / 8) * 2 * Math.PI;
      const r = (s.outer + s.ring + p.module) / 2;
      return <circle key={i} cx={r * Math.cos(a)} cy={r * Math.sin(a)} r={(s.outer - s.ring) * 0.16} />;
    });
    return (
      <>
        <g {...(p.out === 'ring' ? { 'data-spin': p.outId } : {})}>
          {ring}
          <g fill={FILL.steel}>{bolts}</g>
        </g>
        <path
          {...shape('cup')}
          d={path(cupOutline(p, 0, 0), waveLine(p, s.inner, 0))}
          fill={FILL.steel}
          fillRule="evenodd"
        />
        <path {...shape('balls')} d={NOTHING} fill={FILL.brass} />
        <g data-spin={p.arborId}>
          <path
            d={path(
              waveLine(p, s.cam, 0),
              ...spokeWindows(Math.max(bore * 1.7, s.cam * 0.36), s.cam * 0.78, 4, s.cam * 0.12, 0.3),
            )}
            fill={FILL.bronze}
            fillRule="evenodd"
          />
          <circle r={bore} fill={FILL.steel} />
        </g>
      </>
    );
  },
  shape: (p, what, _, { angle }) => {
    const [wave, out] = [angle(p.arborId), p.out === 'ring' ? 0 : angle(p.outId)];
    const s = harmonicSizes(p);
    if (what === 'cup') return path(cupOutline(p, out, wave), waveLine(p, s.inner, wave));
    const size = s.balls * 0.34;
    // The balls roll between the cam and the cup, at half the speed of the cam.
    return Array.from({ length: BALLS }, (_, i) => {
      const a = (i / BALLS) * 2 * Math.PI + wave / 2;
      const r = s.inner - s.balls / 2 + s.wave * Math.cos(2 * (a - wave));
      const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
      return round(x, y, size);
    }).join('');
  },
  bars: (p) => {
    const s = harmonicSizes(p);
    const w = p.width;
    return [
      { low: -w * 0.32, high: w * 0.1, r: s.outer, from: s.ring + p.module, fill: CAST },
      { low: -w * 0.3, high: w * 0.12, r: s.cup + s.wave, from: s.inner, fill: FILL.steel },
      { low: w * 0.12, high: w * 0.38, r: s.root, from: s.inner, fill: FILL.steel },
      { low: w * 0.38, high: w * 0.46, r: s.root, fill: FILL.steel },
      { low: -w * 0.24, high: w * 0.04, r: s.inner, from: s.cam, fill: FILL.brass },
      { low: -w * 0.24, high: w * 0.04, r: s.cam, fill: FILL.bronze },
    ];
  },
  icon: (
    <>
      <circle cx="12" cy="12" r="9.3" strokeDasharray="2 1.2" />
      <ellipse cx="12" cy="12" rx="8.2" ry="6.4" />
      <ellipse cx="12" cy="12" rx="5.6" ry="3.8" />
      <circle cx="12" cy="12" r="1.2" />
    </>
  ),
};

// ---------------------------------------------------------------- cycloidal gear

export const cycloidal: Drawing<CycloidalPart> = {
  plan: ({ part: p, design }) => {
    const s = cycloidSizes(p);
    const bore = Math.min(arborOf(design, p.arborId).diameter / 2, s.hub * 0.8);
    const around = (count: number, r: number, size: number, fill: string) =>
      Array.from({ length: count }, (_, i) => {
        const a = (i / count) * 2 * Math.PI;
        return <circle key={i} cx={r * Math.cos(a)} cy={r * Math.sin(a)} r={size} fill={fill} />;
      });
    const face = path(lobedDisc(p), circle(s.hub, 64), ...holesIn(p));
    return (
      <>
        <g {...(p.out === 'ring' ? { 'data-spin': p.outId } : {})}>
          <path
            d={path(circle(s.outer, 120), circle(p.radius + s.pin * 0.4, 120))}
            fill={CAST}
            fillRule="evenodd"
          />
          {around(p.pins, p.radius, s.pin, FILL.steel)}
        </g>
        <g data-live={`${p.id} back`}>
          <path d={path(lobedDisc(p))} fill={FILL.bronze} />
        </g>
        <g data-live={`${p.id} front`}>
          <path d={face} fill={FILL.brass} fillRule="evenodd" />
        </g>
        <g {...(p.out === 'ring' ? {} : { 'data-spin': p.outId })}>
          {around(TAKERS, s.takers, s.taker, FILL.steel)}
        </g>
        <g data-spin={p.arborId}>
          <circle cx={-s.off} r={s.hub * 0.96} fill={FILL.steel} />
          <circle r={bore} fill={FILL.steel} />
          <path className="fine" d={`M0 0H${-s.off}`} />
        </g>
      </>
    );
  },
  live: (p, what, _, { angle }) => {
    // From above, the second disc lies in front.
    const which = what === 'front' ? 1 : 0;
    const { x, y, lobes } = discPose(p, which, angle(p.arborId), angle(p.outId));
    return `${move(x, y)} ${turn(lobes)}`;
  },
  bars: (p) => {
    const s = cycloidSizes(p);
    const w = p.width;
    return [
      { low: -w * 0.42, high: w * 0.2, r: s.outer, from: p.radius + s.pin * 0.4, fill: CAST },
      { low: -w * 0.42, high: w * 0.2, r: p.radius + s.pin, from: p.radius - s.pin, fill: FILL.steel },
      { low: -w * 0.4, high: -w * 0.12, r: s.root, from: s.hub, fill: FILL.bronze },
      { low: -w * 0.1, high: w * 0.18, r: s.root, from: s.hub, fill: FILL.brass },
      { low: -w * 0.4, high: w * 0.26, r: s.takers + s.taker, from: s.takers - s.taker, fill: FILL.steel },
      { low: -w * 0.4, high: w * 0.18, r: s.hub, fill: FILL.steel },
      { low: w * 0.26, high: w * 0.46, r: s.takers + s.taker * 1.3, fill: FILL.steel },
    ];
  },
  icon: (
    <>
      <circle cx="12" cy="12" r="9.4" />
      <path d="M12.6 5.2c1.4 0 1.5 1.5 2.7 2s2.3-.5 3.2.6-.2 2 .3 3.2 1.6.9 1.6 2.2-1.3 1.3-1.8 2.5.4 2.1-.6 3-2-.3-3.2.2-1 1.5-2.4 1.5-1.4-1.2-2.6-1.7-2.1.5-3.1-.4.2-2-.3-3.2-1.5-1.1-1.5-2.4 1.2-1.3 1.7-2.5-.4-2.2.5-3.1 2 .3 3.1-.2 1.1-1.7 2.4-1.700z" />
      <circle cx="12.6" cy="12.3" r="2" />
    </>
  ),
};

// ---------------------------------------------------------------- arm with a weight

export const lever: Drawing<LeverPart> = {
  plan: ({ part: p, design }) => {
    const { weight, hub } = leverSizes(p);
    const bore = arborOf(design, p.arborId).diameter / 2;
    return (
      <g data-live={`${p.id} arm`} transform={turn(leverAngle(p, design))}>
        <path d={path(leverOutline(p))} fill={CAST} />
        <circle r={hub * 0.7} fill={FILL.steel} />
        <circle r={bore} fill={FILL.steel} />
        <circle cx={p.length} r={weight} fill={FILL.iron} />
        <circle cx={p.length} r={weight * 0.4} fill="none" />
      </g>
    );
  },
  live: (p, _, design, { turned }) => turn(leverAngle(p, design) + turned(p.arborId)),
  bars: (p) => {
    const { thick, hub } = leverSizes(p);
    return [
      { low: -p.width / 2, high: p.width / 2, r: p.length, fill: CAST },
      { low: -thick / 2, high: thick / 2, r: hub * 0.7, fill: FILL.steel },
    ];
  },
  icon: (
    <>
      <path d="M4.7 19.9 15.2 6.200M8.3 21.6 18.7 9.3" />
      <circle cx="6.5" cy="19.6" r="1.9" />
      <circle cx="17.3" cy="7" r="4.3" />
    </>
  ),
};

// ---------------------------------------------------------------- governor

/** Seen from the side with its spindle along x: arms, balls and the sleeve, for where they are now. */
function flying(p: GovernorPart, { angle }: Swing, spin: number) {
  const s = governorSizes(p);
  const { ball, sleeve, out } = heightsAt(p, angle);
  const side = Math.cos(spin);
  const y = s.ear + out;
  return {
    arms: [-1, 1]
      .flatMap((way): [Vec2, Vec2][] => {
        const e = way * side;
        return [
          [
            [s.top, e * s.ear],
            [ball, e * y],
          ],
          [
            [sleeve, e * s.ear],
            [ball, e * y],
          ],
        ];
      })
      .map(line)
      .join(''),
    ball: (way: number) => move(ball, way * side * y),
    sleeve: move(sleeve, 0),
  };
}

function Spindle({ part: p }: { part: GovernorPart }) {
  const s = governorSizes(p);
  const now = flying(p, atRest(), 0);
  const live = (what: string) => ({ 'data-live': `${p.id} ${what}` });
  return (
    <>
      <path
        d={`M${s.foot * 0.8} ${-s.foot * 0.8}L${s.low} ${-s.rod * 2.2}V${s.rod * 2.2}L${s.foot * 0.8} ${s.foot * 0.8}Z`}
        fill={FILL.iron}
      />
      <rect x={s.low} y={-s.rod} width={s.whole - s.low} height={2 * s.rod} fill={FILL.steel} />
      <path data-shape={`${p.id} arms`} d={now.arms} strokeWidth={3} fill="none" />
      <g {...live('sleeve')} transform={now.sleeve}>
        <rect x={-s.high} y={-s.wide} width={s.high} height={2 * s.wide} rx={s.wide * 0.2} fill={FILL.iron} />
        <rect
          x={-s.high - s.rod * 1.4}
          y={-s.rod * 2.4}
          width={s.rod * 1.4}
          height={s.rod * 4.8}
          fill={FILL.brass}
        />
      </g>
      <g {...live('far')} transform={now.ball(-1)}>
        <circle r={s.ball} fill={FILL.brass} />
      </g>
      <g {...live('near')} transform={now.ball(1)}>
        <circle r={s.ball} fill={FILL.brass} />
      </g>
      <rect x={s.top - s.rod} y={-s.ear * 1.5} width={s.rod * 2} height={s.ear * 3} fill={FILL.brass} />
    </>
  );
}

const spun = (p: GovernorPart, angle: (id: string) => number) => angle(p.arborId) * p.gear;
const across = (p: GovernorPart, design: Design) => isAcross(design, arborOf(design, p.arborId));

/** The rod from the sleeve to the valve of each steam engine, for a spindle that stands in the drawing. */
function rods(p: GovernorPart, design: Design, angle: number): string {
  const arbor = arborOf(design, p.arborId);
  const up = upIn(design, arbor);
  if (up === null || arbor.lying) return NOTHING;
  const from = heightsAt(p, angle).sleeve - governorSizes(p).high;
  return enginesOf(design, p)
    .map((engine) => {
      const [x, y] = valveAt(engine, arborOf(design, engine.arborId));
      return line([
        [from * Math.cos(up), from * Math.sin(up)],
        [x - arbor.x, y - arbor.y],
      ]);
    })
    .concat(NOTHING)
    .join('');
}

/** In the section a spindle that stands across the arbor points at the eye. */
function GovernorCut({ part: p, design, x, pane }: CutProps<GovernorPart>) {
  const { k } = pane.eye;
  const s = governorSizes(p);
  const at = (z: number) => pane.project({ x, y: p.at + z });
  const { ball, sleeve, out } = heightsAt(p, atRest().angle * 2.6);
  const rect = (half: number, low: number, high: number, fill: string) => (
    <rect
      {...{ x: at(0).x - half * k, y: at(high).y, width: 2 * half * k, height: (high - low) * k }}
      fill={fill}
    />
  );
  const r = s.ear + out;
  if (across(p, design))
    return (
      <>
        {rect(s.foot, -s.foot, s.foot, FILL.iron)}
        <path d={`M${at(0).x} ${at(-r).y}V${at(r).y}`} />
        <path d={round(at(0).x, at(0).y, s.wide * k)} fill={CAST} />
        {[-r, 0, r].map((z) => (
          <path
            key={z}
            d={round(at(z).x, at(z).y, (z ? s.ball : s.rod) * k)}
            fill={z ? FILL.brass : FILL.steel}
          />
        ))}
      </>
    );
  const tip = (side: number, z: number) => `${at(z).x + side * k} ${at(z).y}`;
  return (
    <>
      {rect(s.foot, -s.foot, s.foot, FILL.iron)}
      {rect(s.rod, s.foot, s.whole, FILL.steel)}
      {rect(s.wide, sleeve - s.high, sleeve, CAST)}
      {[-1, 1].map((side) => (
        <g key={side}>
          <path
            d={`M${tip(side * s.ear, s.top)}L${tip(side * r, ball)}L${tip(side * s.ear, sleeve)}`}
            fill="none"
          />
          <path d={round(at(0).x + side * r * k, at(ball).y, s.ball * k)} fill={FILL.brass} />
        </g>
      ))}
    </>
  );
}

export const governor: Drawing<GovernorPart> = {
  cut: GovernorCut,
  plan: ({ part: p, design }) => {
    const s = governorSizes(p);
    const up = upIn(design, arborOf(design, p.arborId));
    if (up !== null)
      return (
        <>
          <path data-shape={`${p.id} rods`} d={rods(p, design, atRest().angle)} strokeWidth={2} fill="none" />
          <g transform={turn(up)}>
            <Spindle part={p} />
            <circle r={s.foot} fill={FILL.iron} />
            <circle r={s.foot * 0.55} fill={FILL.steel} />
          </g>
        </>
      );
    return (
      <>
        <circle r={s.foot} fill={FILL.iron} />
        <g data-live={`${p.id} above`}>
          <path data-shape={`${p.id} above`} d={NOTHING} strokeWidth={3} fill="none" />
          <circle r={s.wide} fill={FILL.iron} />
          {['far', 'near'].map((what) => (
            <g key={what} data-live={`${p.id} ${what}`}>
              <circle r={s.ball} fill={FILL.brass} />
            </g>
          ))}
          <circle r={s.rod * 1.6} fill={FILL.steel} />
        </g>
      </>
    );
  },
  // From above, its spindle points at the eye.
  side: ({ part: p }) => {
    const s = governorSizes(p);
    return (
      <g transform={move(p.at, 0)}>
        <rect
          x={-s.foot}
          y={-s.foot}
          width={2 * s.foot}
          height={2 * s.foot}
          rx={s.foot * 0.2}
          fill={FILL.iron}
        />
        <g data-live={`${p.id} above`}>
          <path data-shape={`${p.id} above`} d={NOTHING} strokeWidth={3} fill="none" />
          <circle r={s.wide} fill={FILL.iron} />
          {['far', 'near'].map((what) => (
            <g key={what} data-live={`${p.id} ${what}`}>
              <circle r={s.ball} fill={FILL.brass} />
            </g>
          ))}
          <circle r={s.rod * 1.6} fill={FILL.steel} />
        </g>
      </g>
    );
  },
  live: (p, what, design, { angle, inside }) => {
    const now = inside<Swing>(p.id) ?? atRest();
    const s = governorSizes(p);
    if (what === 'above') return turn(spun(p, angle));
    const lying = arborOf(design, p.arborId).lying !== undefined;
    if (lying || !across(p, design)) {
      const { out } = heightsAt(p, now.angle);
      return move((what === 'near' ? 1 : -1) * (s.ear + out), 0);
    }
    const own = flying(p, now, spun(p, angle));
    return what === 'sleeve' ? own.sleeve : own.ball(what === 'near' ? 1 : -1);
  },
  shape: (p, what, design, { angle, inside }) => {
    const now = inside<Swing>(p.id) ?? atRest();
    if (what === 'rods') return rods(p, design, now.angle);
    if (what === 'arms') return flying(p, now, spun(p, angle)).arms;
    const reach = governorSizes(p).ear + heightsAt(p, now.angle).out;
    return `M${-reach} 0H${reach}`;
  },
  bars: (p, design) => {
    const s = governorSizes(p);
    const foot = { low: -s.foot, high: s.foot, r: s.foot, fill: FILL.iron };
    if (across(p, design)) return [foot];
    const { ball, sleeve, out } = heightsAt(p, atRest().angle * 2);
    return [
      { low: s.foot, high: s.whole, r: s.rod, fill: FILL.steel },
      foot,
      { low: sleeve - s.high, high: sleeve, r: s.wide, fill: FILL.iron },
      ...[{ low: ball - s.ball, high: ball + s.ball, r: s.ear + out + s.ball }].map((b) => ({
        ...{ ...b, from: s.ear + out - s.ball, fill: FILL.brass },
      })),
    ];
  },
  icon: (
    <>
      <path d="M12 2.800V21M7.5 21h9M12 4.5 6.2 11M12 4.5 17.8 11M7.4 12.8 12 17.300l4.6-4.500M9.6 17.300h4.8" />
      <circle cx="5.6" cy="12" r="2.2" fill="currentColor" />
      <circle cx="18.4" cy="12" r="2.2" fill="currentColor" />
    </>
  ),
};

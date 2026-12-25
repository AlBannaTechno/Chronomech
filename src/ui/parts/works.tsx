import type { ReactNode } from 'react';
import type { Design, Part } from '../../engine/design';
import { specOf } from '../../engine/parts';
import { AT_START } from '../../engine/parts/types';
import type { Flat, Tone } from '../../engine/parts/works';
import type { CutProps, Drawing } from './drawing';
import { BLUED, CAST, FILL, path } from './paint';

const TONES: Record<Tone, string> = {
  ...{ steel: FILL.steel, brass: FILL.brass, blued: BLUED, gold: '#e0bf92', cast: CAST, bell: '#dcc08d' },
  ...{ enamel: '#f8f2e7', red: '#a8503f', jewel: '#b9695f' },
};
const INK = '#4a3d32';
const DEG = 180 / Math.PI;

/** A piece with its outline as it is drawn, and how far it reaches along x from its arbor. */
interface Drawn {
  flat: Flat;
  d: string;
  low: number;
  high: number;
}
const known = new WeakMap<Design, Map<string, Drawn[]>>();

/** The pieces of a part. Worked out once for each design, since teeth take a while. */
export function piecesOf(part: Part, design: Design): Drawn[] {
  const own = known.get(design) ?? new Map<string, Drawn[]>();
  known.set(design, own);
  const found = own.get(part.id);
  if (found) return found;
  const made = (specOf(part).flats?.(part, design) ?? [])
    .toSorted((a, b) => a.up - b.up)
    .map((flat) => {
      const loops = flat.loops();
      const [c, s] = [Math.cos(flat.turn ?? 0), Math.sin(flat.turn ?? 0)];
      const xs = (loops[0] ?? []).map(([x, y]) => (flat.x ?? 0) + x * c - y * s);
      return { flat, d: path(...loops), low: Math.min(...xs), high: Math.max(...xs) };
    });
  own.set(part.id, made);
  return made;
}

/** Which pieces to draw: those behind the dial, those in front of it, or all. */
export type Layer = 'back' | 'front' | undefined;

function Piece({ part, drawn, at }: { part: Part; drawn: Drawn; at: Record<string, number> }) {
  const { flat, d } = drawn;
  const { x = 0, y = 0, turn = 0, motion, slide, on, print } = flat;
  const shape = (
    <>
      <path d={d} fill={TONES[flat.tone]} fillRule="evenodd" />
      {flat.form === 'bell' && <circle r={(drawn.high - drawn.low) * 0.36} fill="none" />}
      {print?.ticks?.map((t) => (
        <path
          key={`${t.count} ${t.from}`}
          d={Array.from({ length: t.count }, (_, i) => {
            const a = (i / t.count) * 2 * Math.PI;
            const [c, s] = [Math.sin(a), Math.cos(a)];
            return `M${t.from * c} ${t.from * s}L${t.to * c} ${t.to * s}`;
          }).join('')}
          strokeWidth={t.wide ? 2 : 1}
        />
      ))}
      {print?.words?.map((w) => (
        <text
          key={`${w.text} ${w.x} ${w.y}`}
          {...{ textAnchor: 'middle', dominantBaseline: 'central' }}
          style={{ fontSize: w.size, fill: INK }}
          transform={`translate(${w.x} ${w.y}) rotate(${(w.turn ?? 0) * DEG}) scale(1 -1)`}
        >
          {w.text}
        </text>
      ))}
    </>
  );
  const now = motion ? (at[motion] ?? 0) : 0;
  const moving = motion && !slide;
  const placed: ReactNode = (
    <g transform={`translate(${x} ${y}) rotate(${turn * DEG})`}>
      {moving ? (
        <g data-motion={`${part.id} ${motion}`} transform={`rotate(${now * DEG})`}>
          {shape}
        </g>
      ) : (
        shape
      )}
    </g>
  );
  const held = slide ? (
    <g
      data-slide={`${part.id} ${motion} ${slide.join(' ')}`}
      transform={`translate(${slide[0] * now} ${slide[1] * now})`}
    >
      {placed}
    </g>
  ) : (
    placed
  );
  if (!on) return held;
  return (
    <g transform={`translate(${on.x} ${on.y})`}>
      <g data-motion={`${part.id} ${on.motion}`} transform={`rotate(${(at[on.motion] ?? 0) * DEG})`}>
        <g transform={`translate(${-on.x} ${-on.y})`}>{held}</g>
      </g>
    </g>
  );
}

/** A part that is made of flat pieces, as it is read or seen from behind. */
function Plan({ part, design, layer }: { part: Part; design: Design; layer?: Layer }) {
  const at = specOf(part).motions?.(part, { ...AT_START, design }) ?? {};
  const list = piecesOf(part, design)
    .map((drawn, i) => ({ drawn, i }))
    .filter(({ drawn }) => layer === undefined || Boolean(drawn.flat.front) === (layer === 'front'));
  return (
    <g transform={'faces' in part && part.faces === 'down' ? 'scale(-1 1)' : undefined}>
      {list.map(({ drawn, i }) => (
        <Piece key={i} {...{ part, drawn, at }} />
      ))}
    </g>
  );
}

/** Every piece at its height, seen from the side. What stands further away belongs to other columns. */
function Cut({ part, design, x, pane }: CutProps<Part>): ReactNode {
  const { k } = pane.eye;
  const side = 'faces' in part && part.faces === 'down' ? -1 : 1;
  const room = specOf(part).reach(part) * 1.06;
  return piecesOf(part, design).map(({ flat, low, high }, i) => {
    if (Math.max(-low, high, Math.abs(flat.y ?? 0)) > room) return null;
    const middle = part.at + side * flat.up;
    const a = pane.project({ x: x + (side < 0 ? -high : low), y: middle + flat.thick / 2 });
    return (
      <rect
        key={i}
        {...{ x: a.x, y: a.y, width: (high - low) * k, height: Math.max(1.2, flat.thick * k) }}
        fill={TONES[flat.tone]}
      />
    );
  });
}

/** One drawing for all parts that say themselves which pieces they are made of. */
const works = {
  plan: Plan,
  cut: Cut,
  bars: (p: Part) => {
    const half = specOf(p).halfHeight(p);
    return [{ low: -half, high: half, r: specOf(p).reach(p), fill: FILL.brass }];
  },
};
const forAll = <P,>() => works as unknown as Drawing<P>;
export const [chronograph, alarm, strike, repeater, perpetual] = [
  forAll<Extract<Part, { kind: 'chronograph' }>>(),
  forAll<Extract<Part, { kind: 'alarm' }>>(),
  forAll<Extract<Part, { kind: 'strike' }>>(),
  forAll<Extract<Part, { kind: 'repeater' }>>(),
  forAll<Extract<Part, { kind: 'perpetual' }>>(),
];

/** The height at which a part shows something in front of the dial, or null. */
export function frontOf(part: Part, design: Design): number | null {
  const front = piecesOf(part, design).filter((p) => p.flat.front);
  if (front.length === 0) return null;
  const side = 'faces' in part && part.faces === 'down' ? -1 : 1;
  return part.at + side * Math.min(...front.map((p) => p.flat.up));
}

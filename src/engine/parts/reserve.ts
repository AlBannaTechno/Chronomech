import { addPart, frontOf } from '../compose';
import { arborOf, type Design, KITS, partsOn } from '../design';
import { top } from '../frame';
import { innerOf } from '../inner';
import { plateReach } from '../outline';
import { slab } from './bodies';
import { behindDial } from './calendar';
import { gaugeTrain, gaugeWords, watched } from './gauge';
import { fine, plain, tidy } from './size';
import { type OnArbor, type SpecOf, TIMED } from './types';

/** A hand of its own that shows how much of the wind is left. */
export interface ReservePart extends OnArbor {
  kind: 'reserve';
  length: number;
  faces: 'up' | 'down';
}

/** The hand swings this far to each side of twelve, degrees. */
export const SWEEP = 75;

export const reserve: SpecOf<'reserve'> = {
  label: 'Power reserve',
  tool: {
    ...{ label: 'Power reserve', shelf: 'Dial and displays', kinds: TIMED, icon: 'reserve' },
    text: 'A small hand that shows how long the movement still runs. Click a free spot on the dial',
    words: 'reserve gauge indicator wind left up down energy',
  },
  add: (design, arborId) => {
    const arbor = arborOf(design, arborId);
    const { side, start } = frontOf(design);
    const sign = side === 'down' ? -1 : 1;
    const dial = design.plates.find((p) => p.role === 'dial');
    const face = dial ? (side === 'down' ? dial.z : top(dial)) : start;
    const size = dial ? plateReach(dial) : KITS[design.kind].plate.radius;
    const off = dial ? Math.hypot(arbor.x - dial.x, arbor.y - dial.y) : 0;
    // It needs no second bearing, because it carries only itself.
    const alone = partsOn(design, arborId).length === 0 && arbor.hold === 'pivots' && !arbor.lying;
    const base = {
      ...design,
      arbors: design.arbors.map((a) =>
        a.id === arborId && alone ? { ...a, hold: 'post' as const, name: 'Reserve arbor' } : a,
      ),
      parts: design.parts.filter((p) => p.kind !== 'reserve'),
    };
    const made = addPart(base, 'Power reserve', arborId, {
      ...{ kind: 'reserve', faces: side, length: tidy(Math.min(size * 0.22, (size - off) * 0.82)) },
      at: tidy(face + sign * KITS[design.kind].gap * 1.4),
    });
    return { ...made, design: roomBehind(made.design, made.id) };
  },
  single: true,
  numbers: { length: [1e-3, 1e5] },
  choices: () => ({ faces: ['up', 'down'] }),
  size: (p) => `Length ${plain(p.length)}`,
  halfHeight: () => 0.05,
  reach: (p) => p.length,
  discs: () => [],
  bodies: (p) => [slab(needleShape(p.length), [], p.at, p.length * 0.05)],
  motions: (_, { left }) => ({ hand: ((SWEEP - 2 * SWEEP * left) * Math.PI) / 180 }),
  inner: { turn: 2, train: gaugeTrain },
  review: (p, { design, say }) => {
    if (!watched(design, p)) say('warning', `${p.name} has no mainspring to look at yet.`, p.id);
    else if (gaugeWords(design, p).bad && roomBehind(design, p.id) !== design)
      say('warning', `The wheels to ${p.name} do not fit behind the dial. Move the dial out.`, p.id);
  },
  fields: (p, design) => {
    const train = gaugeWords(design, p);
    return [
      { type: 'number', ...fine(design), label: 'Length', value: p.length, to: (length) => ({ length }) },
      {
        type: 'fact',
        ...{ label: 'Shows the wind of', bad: !watched(design, p) },
        text: watched(design, p)?.name ?? 'nothing yet',
      },
      { type: 'fact', label: 'Wheels to the hand', ...train, deep: !train.bad },
      ...(train.bad
        ? [
            {
              type: 'act' as const,
              label: 'Move the dial out for them',
              to: () => (d: Design) => roomBehind(d, p.id),
            },
          ]
        : []),
    ];
  },
};

/** Moves the dial out until the wheels fit behind it. The same design, when that does not help. */
function roomBehind(design: Design, id: string): Design {
  const part = design.parts.find((p) => p.id === id);
  if (part?.kind !== 'reserve' || !watched(design, part)) return design;
  let next = design;
  for (let i = 0; i < 6; i++) {
    if (innerOf(next, id)) return next;
    next = behindDial(next, design.kind === 'watch' ? 0.1 : 1).next;
  }
  return innerOf(next, id) ? next : design;
}

/** A slim hand that points up. */
export const needleShape = (l: number): [number, number][] => [
  [l * 0.05, -l * 0.2],
  [l * 0.05, l * 0.5],
  [0, l],
  [-l * 0.05, l * 0.5],
  [-l * 0.05, -l * 0.2],
];

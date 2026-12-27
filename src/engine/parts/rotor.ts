import { addPart, behind, heightOutside, outside } from '../compose';
import { type Arbor, arborOf, type Design, find, KITS } from '../design';
import { mainPlate } from '../frame';
import type { Vec2 } from '../gear';
import { innerOf } from '../inner';
import { circle, plateReach } from '../outline';
import { slab } from './bodies';
import { fine, plain, tidy } from './size';
import type { OnArbor, SpecOf } from './types';
import { rotorRatio, winderTrain, winderWords } from './winder';

/** A heavy half disc on the back that swings with the arm and winds the mainspring. */
export interface RotorPart extends OnArbor {
  kind: 'rotor';
  radius: number;
  width: number;
  worn: boolean;
  /** Turns it makes in a day on the wrist. */
  perDay: number;
}

export const rotor: SpecOf<'rotor'> = {
  label: 'Rotor',
  outside: true,
  tool: {
    ...{ label: 'Automatic rotor', shelf: 'Power', kinds: ['watch'], icon: 'rotor' },
    text: 'Winds the mainspring while the watch is worn. Click the arbor in the middle',
    words: 'automatic self winding perpetual oscillating weight swing',
  },
  add: (design, arborId) => {
    const base = { ...design, parts: design.parts.filter((p) => p.kind !== 'rotor') };
    const plate = mainPlate(design);
    const arbor = arborOf(base, arborId);
    const off = plate ? Math.hypot(arbor.x - plate.x, arbor.y - plate.y) : 0;
    const size = plate ? plateReach(plate) - off : KITS[design.kind].plate.radius;
    const [radius, width] = [tidy(Math.max(size * 0.94, KITS[design.kind].arbor * 4)), 0.7];
    const made = addPart(base, 'Rotor', arborId, {
      ...{ kind: 'rotor', radius, width, worn: true, perDay: 650 },
      at: seatFor(base, arbor, radius, width / 2),
    });
    return { ...made, design: roomBelow(made.design, made.id) };
  },
  settle: (p, design) => {
    const free = heightOutside(p, design);
    if (free === p.at) return p;
    const at =
      design.face === 'over' ? seatFor(design, arborOf(design, p.arborId), p.radius, p.width / 2) : free;
    if (at === p.at) return p;
    const moved = { ...design, parts: design.parts.map((q) => (q.id === p.id ? { ...p, at } : q)) };
    return (roomBelow(moved, p.id).parts.find((q) => q.id === p.id) as RotorPart | undefined) ?? p;
  },
  single: true,
  numbers: { radius: [1e-3, 1e5], width: [1e-4, 1e5], perDay: [0, 1e6] },
  choices: () => ({}),
  size: (p) => `Ø ${plain(p.radius * 2)} × ${plain(p.width)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  bodies: (p, design) => {
    const { hub, web, rim, windows } = rotorShape(p.radius);
    const bore = circle(arborOf(design, p.arborId).diameter / 2, 48);
    return [
      slab(circle(hub * 1.35, 64), [bore], p.at, p.width),
      slab(web, windows, p.at, p.width * 0.5),
      slab(rim, [], p.at, p.width),
    ];
  },
  motions: (_, { swing }) => ({ rotor: swing }),
  inner: { turn: 3, train: winderTrain },
  press: (p, design) => ({
    ...design,
    parts: design.parts.map((q) => (q.id === p.id ? { ...p, worn: !p.worn } : q)),
  }),
  review: (p, { design, say }) => {
    if (!find(design, 'spring')) say('warning', `${p.name} has no mainspring to wind yet.`, p.id);
    else if (winderWords(design, p.id).bad && roomBelow(design, p.id) !== design)
      say('warning', `The wheels that wind the mainspring do not fit below ${p.name}. Raise it.`, p.id);
  },
  fields: (p, design) => {
    const train = winderWords(design, p.id);
    return [
      {
        type: 'choice',
        ...{ label: 'The watch is', value: p.worn ? 1 : 0, switch: true },
        options: [
          { value: 1, label: 'On the wrist' },
          { value: 0, label: 'On the table' },
        ],
        to: (v) => ({ worn: Number(v) === 1 }),
      },
      { type: 'number', ...fine(design), label: 'Radius', value: p.radius, to: (radius) => ({ radius }) },
      {
        type: 'number',
        ...{ label: 'Turns in a day', value: p.perDay, min: 0, max: 5000, step: 50, deep: true },
        to: (perDay) => ({ perDay }),
      },
      {
        type: 'fact',
        ...{ label: 'Winds the spring', deep: true },
        text: `once in ${plain(rotorRatio(design))} turns, both ways`,
      },
      { type: 'fact', label: 'Winding train', ...train, deep: !train.bad },
      ...(train.bad
        ? [
            {
              type: 'act' as const,
              label: 'Raise it until they fit',
              to: () => (d: Design) => roomBelow(d, p.id),
            },
          ]
        : []),
    ];
  },
};

/** On the back: over the bridges, or behind the main plate when the dial lies over the wheels. */
const seatFor = (design: Design, arbor: Arbor, radius: number, half: number) =>
  design.face === 'over' ? behind(design, arbor, radius, half) : outside(design, arbor, radius, half);

/** Moves a rotor outwards until the wheels that it turns fit between. The same design, when no height would do. */
function roomBelow(design: Design, id: string): Design {
  if (!find(design, 'spring')) return design;
  const by = KITS[design.kind].gap * (design.face === 'over' ? -1 : 1);
  for (let i = 0; i < 10; i++) {
    const next: Design =
      i === 0
        ? design
        : {
            ...design,
            parts: design.parts.map((q) => (q.id === id ? { ...q, at: tidy(q.at + by * i) } : q)),
          };
    if (innerOf(next, id)) return next;
  }
  return design;
}

/** Half a disc with a heavy rim, hanging down when it is not turned. */
export function rotorShape(radius: number) {
  const arc = (r: number, a: number, b: number): Vec2[] =>
    Array.from({ length: 65 }, (_, i) => {
      const t = a + ((b - a) * i) / 64;
      return [r * Math.cos(t), r * Math.sin(t)];
    });
  const [hub, inner] = [radius * 0.15, radius * 0.8];
  const open = 0.06;
  const window = (from: number, to: number): Vec2[] => [
    ...arc(inner * 0.9, from, to),
    ...arc(inner * 0.42, to - 0.1, from + 0.1),
  ];
  const third = Math.PI / 3;
  return {
    hub,
    web: [...arc(inner * 1.02, -Math.PI - open, open), ...arc(hub * 1.2, open + 0.5, Math.PI - open - 0.5)],
    rim: [...arc(radius, -Math.PI - open, open), ...arc(inner, open, -Math.PI - open)],
    windows: [0, 1, 2].map((i) => window(-Math.PI + third * i + 0.13, -Math.PI + third * (i + 1) - 0.13)),
  };
}

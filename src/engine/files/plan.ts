import { boardOutline, type Stand, standOf } from '../base';
import { caseOf, hasCrown, type Shell, shapesOf } from '../case';
import { lyingSpan } from '../compose';
import {
  coneAngle,
  type Design,
  type GearPart,
  halfHeight,
  type Part,
  type Plate,
  type Point,
  reach,
  ringOfPlanetary,
  wormRadius,
} from '../design';
import { escapeWheelOutline, palletShapes, wheelAngle } from '../escapement';
import { boreOf, faceOf } from '../face';
import { mainPlate, type Staff, staffsOf, top } from '../frame';
import { gearOutline, pitchRadius, ringOutline, STANDARD_PRESSURE_ANGLE, type Vec2 } from '../gear';
import { wallsOf } from '../housing';
import { innerTrains } from '../inner';
import { type Outline, outlineOf } from '../openframe';
import { capsule, circle, plateDistance, plateOutline, spokeWindows } from '../outline';
import { anglesOf, gearOf } from '../parts/inner';
import { AT_START } from '../parts/types';
import { balanceRim, cageOf, escapementPoints, escapementSpec, senseOf } from '../regulator';
import type { Train } from '../train';
import { type Layer, line, type Mark, set } from './drawing';
import { bodiesOf, isBought } from './shape';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/** How a plan is drawn: thickness of its lines, mm, and whether areas are filled so that they hide others. */
export interface Pen {
  weight: number;
  filled: boolean;
  /** Size on paper of a real millimetre. The lines keep their thickness. */
  scale?: number;
}

const TINT = { plate: '#f7f2e8', gear: '#ffffff', steel: '#f1efeb', dial: '#fdfaf5', wood: '#eee3d5' };

/** Holes for the arbors that turn in a plate, counted from the plate's own x and y. */
export function holesOf(plate: Plate, staffs: Staff[]): { x: number; y: number; r: number }[] {
  const holes: { x: number; y: number; r: number }[] = [];
  // The hands of an open dial turn in its opening.
  if (plate.role === 'dial' && plate.open) return holes;
  // A pipe is not held by the plate, but it needs room to pass.
  const inside = staffs.filter(
    (s) =>
      s.bearings.some((b) => b.id === plate.id) ||
      (s.hold === 'sleeve' && s.from < plate.z + plate.thickness - 1e-6 && s.to > plate.z + 1e-6),
  );
  // Arbors in line share the widest hole.
  for (const s of inside.sort((a, b) => b.diameter - a.diameter)) {
    const hole = { x: s.x - plate.x, y: s.y - plate.y, r: s.diameter / 2 };
    const clear = holes.every((h) => Math.hypot(h.x - hole.x, h.y - hole.y) > h.r + hole.r);
    if (clear && plateDistance(plate, s) < -hole.r) holes.push(hole);
  }
  return holes;
}

const cross = (at: Point, r: number, weight: number): Mark => ({
  ...{ type: 'path', layer: 'CENTRE', open: true, weight },
  loops: [
    [
      [at.x - r, at.y],
      [at.x + r, at.y],
    ],
    [
      [at.x, at.y - r],
      [at.x, at.y + r],
    ],
  ],
});
const chain = (weight: number) => [weight * 40, weight * 12, weight * 8, weight * 12];

/** One plate or bridge with its bearing holes, where it is in the design. */
export function plateMarks(
  plate: Plate,
  staffs: Staff[],
  pen: Pen,
  lines: 'solid' | 'dashed' = 'solid',
  { outer, holes }: Outline = { outer: plateOutline(plate), holes: [] },
): Mark[] {
  const layer: Layer = plate.role === 'dial' ? 'DIAL' : plate.role === 'bridge' ? 'BRIDGES' : 'PLATES';
  const { weight, filled } = pen;
  const dashed = lines === 'dashed';
  return [
    {
      ...{
        type: 'path',
        layer,
        loops: [outer, ...holes].map((loop) => set(loop, plate.x, plate.y)),
        weight: weight * (dashed ? 1 : 1.6),
      },
      ...(dashed ? { dash: [weight * 26, weight * 12] } : {}),
      fill: filled && !dashed ? (plate.role === 'dial' ? TINT.dial : TINT.plate) : undefined,
    },
    ...(dashed
      ? []
      : holesOf(plate, staffs).flatMap((h): Mark[] => [
          { type: 'circle', layer, x: plate.x + h.x, y: plate.y + h.y, r: h.r, weight },
        ])),
  ];
}

/** The base of a design that stands, seen from the front: legs, feet and the slab. */
function baseMarks(
  { left, right, bottom, top, legs, leg, foot, board }: Stand,
  { weight, filled }: Pen,
): Mark[] {
  const rect = (x0: number, y0: number, x1: number, y1: number, tint: string): Mark => ({
    ...{ type: 'path', layer: 'PLATES', weight, fill: filled ? tint : undefined },
    loops: [
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
    ],
  });
  const behind = (b: NonNullable<Stand['board']>): Mark => ({
    ...{ type: 'path', layer: 'PLATES', weight, fill: filled ? TINT.wood : undefined },
    loops: [boardOutline(b, top)],
  });
  return [
    ...(board ? [behind(board)] : []),
    ...legs.flatMap((l) => [
      rect(l.x - leg, top + foot.height, l.x + leg, l.y, TINT.steel),
      rect(l.x - foot.radius, top, l.x + foot.radius, top + foot.height, TINT.steel),
    ]),
    rect(left, bottom, right, top, TINT.plate),
  ];
}

/** The case of a watch: its ring, the crown, and what holds the chain or the strap. */
const caseMarks = (shell: Shell, crowned: boolean, { weight, filled }: Pen): Mark[] =>
  shapesOf(shell, crowned).map(({ what, loops }) => ({
    ...{ type: 'path', layer: 'PLATES', loops, weight },
    fill: filled ? (what === 'strap' ? TINT.wood : TINT.plate) : undefined,
  }));

/** One gear seen along its arbor, with its spokes, its bore and its pitch circle. */
export function gearMarks(gear: GearPart, bore: number, at: Point, turn: number, pen: Pen): Mark[] {
  const { weight, filled } = pen;
  const face = faceOf(gear, bore);
  const marks: Mark[] = [
    {
      ...{ type: 'path', layer: 'GEARS', weight, fill: filled ? TINT.gear : undefined },
      loops: [face.teeth, ...face.windows].map((l) => set(l, at.x, at.y, turn)),
    },
  ];
  if (gear.type === 'bevel')
    marks.push({
      ...{ type: 'circle', layer: 'GEARS', x: at.x, y: at.y, weight },
      r: Math.max(bore * 1.05, pitchRadius(gear) - Math.sin(coneAngle(gear)) * gear.width - gear.module),
    });
  if (gear.type !== 'internal')
    marks.push({ type: 'circle', layer: 'GEARS', x: at.x, y: at.y, r: bore, weight });
  marks.push({
    ...{ type: 'circle', layer: 'PITCH', x: at.x, y: at.y, r: pitchRadius(gear) },
    ...{ weight: weight * 0.7, dash: chain(weight) },
  });
  return marks;
}

/** A gear that can be drawn flat. The thread of a worm cannot. */
export const isFlat = (part: Part): part is GearPart => part.kind === 'gear' && part.type !== 'worm';

/** The whole design seen from above, or from below when `flipped`, from the far side to the near one. */
export function planMarks(design: Design, train: Train, pen: Pen, flipped = false): Mark[] {
  const { weight, filled } = pen;
  const staffs = staffsOf(design);
  const base = mainPlate(design);
  const items: { z: number; marks: Mark[] }[] = [];
  const over: Mark[] = [];
  const add = (low: number, high: number, marks: Mark[]) => items.push({ z: flipped ? -low : high, marks });
  for (const plate of design.plates) {
    const cut = outlineOf(design, plate);
    // What lies over the wheels is only outlined, so that they stay visible.
    const covers = plate.id !== base?.id && (flipped ? plate.z < (base?.z ?? 0) : plate.z > (base?.z ?? 0));
    if (plate.id === base?.id) {
      const walls = wallsOf(design);
      const inner = walls && set(walls.inner, plate.x, plate.y);
      if (inner)
        items.push({
          z: Number.POSITIVE_INFINITY,
          marks: [{ type: 'path', layer: 'PLATES', loops: [inner], weight }],
        });
    }
    if (covers) over.push(...plateMarks(plate, staffs, pen, filled ? 'dashed' : 'solid', cut));
    else add(plate.z, top(plate), plateMarks(plate, staffs, pen, 'solid', cut));
  }
  for (const part of design.parts) {
    const arbor = design.arbors.find((a) => a.id === part.arborId);
    if (!arbor || design.hidden.includes(part.id) || design.hidden.includes(arbor.id)) continue;
    const turn = train.nodes.get(arbor.id)?.phase ?? 0;
    if (arbor.lying) {
      const { z, angle } = arbor.lying;
      const marks = sideMarks(part, pen);
      add(z - reach(part), z + reach(part), turned(marks, arbor, angle * DEG));
    } else if (part.kind === 'gear' && part.type !== 'worm') {
      const marks = gearMarks(part, boreOf(design, arbor.id), arbor, turn, pen);
      add(part.at - halfHeight(part), part.at + halfHeight(part), marks);
    } else if (part.kind === 'hand') {
      over.push(...handMarks(part, arbor, pen));
    } else
      add(part.at - halfHeight(part), part.at + halfHeight(part), partMarks(design, train, part, arbor, pen));
  }
  for (const [id, inner] of innerTrains(design)) {
    const arborId = design.parts.find((p) => p.id === id)?.arborId ?? '';
    if (design.hidden.includes(id) || design.hidden.includes(arborId)) continue;
    const turns = anglesOf(inner, AT_START, (body) => train.nodes.get(body)?.phase ?? 0);
    for (const c of inner.cogs)
      add(c.at - c.width / 2, c.at + c.width / 2, gearMarks(gearOf(c), c.bore, c, turns[c.name] ?? 0, pen));
  }
  for (const arbor of design.arbors) {
    if (!arbor.lying || design.hidden.includes(arbor.id)) continue;
    const { from, to } = lyingSpan(design, arbor);
    const r = arbor.diameter / 2;
    const marks: Mark[] = [
      { ...box('ARBORS', from, to, r, pen), fill: filled ? TINT.steel : undefined },
      line(
        'CENTRE',
        [
          [from - r * 2, 0],
          [to + r * 2, 0],
        ],
        weight * 0.7,
        chain(weight),
      ),
    ];
    // Under the gears it carries, over the ones below them.
    add(arbor.lying.z - r, arbor.lying.z + r, turned(marks, arbor, arbor.lying.angle * DEG));
  }
  const stand = standOf(design);
  if (stand) items.push({ z: Number.NEGATIVE_INFINITY, marks: baseMarks(stand, pen) });
  const shell = caseOf(design);
  if (shell) items.push({ z: Number.NEGATIVE_INFINITY, marks: caseMarks(shell, hasCrown(design), pen) });
  const crosses = staffs
    .filter((s, i) => staffs.findIndex((o) => Math.hypot(o.x - s.x, o.y - s.y) < 1e-6) === i)
    .map((s) => cross(s, Math.max(s.diameter, (weight * 14) / (pen.scale ?? 1)), weight * 0.7));
  return [...items.sort((a, b) => a.z - b.z).flatMap((i) => i.marks), ...over, ...crosses];
}

const turned = (marks: Mark[], at: Point, angle: number): Mark[] =>
  marks.map((m) => {
    if (m.type === 'path') return { ...m, loops: m.loops.map((l) => set(l, at.x, at.y, angle)) };
    const [[x, y]] = set([[m.x, m.y]], at.x, at.y, angle) as [Vec2];
    return { ...m, x, y };
  });

const box = (layer: Layer, from: number, to: number, r: number, pen: Pen): Mark & { type: 'path' } => ({
  ...{ type: 'path', layer, weight: pen.weight, fill: pen.filled ? TINT.gear : undefined },
  loops: [
    [
      [from, -r],
      [to, -r],
      [to, r],
      [from, r],
    ],
  ],
});

/** A part on an arbor that lies flat, seen from the side. The arbor runs along x. */
function sideMarks(part: Part, pen: Pen): Mark[] {
  const half = halfHeight(part);
  const [low, high] = [part.at - half, part.at + half];
  const r = reach(part);
  if (part.kind !== 'gear') {
    const thin = part.kind === 'brake' && !part.type ? 3 * (part.size ?? 1) : half;
    return [box('PARTS', part.at - thin, part.at + thin, r, pen)];
  }
  const { weight } = pen;
  const pitch = part.type === 'worm' ? wormRadius(part) : pitchRadius(part);
  const lines = [-1, 1].map((s) =>
    line(
      'PITCH',
      [
        [low, s * pitch],
        [high, s * pitch],
      ],
      weight * 0.7,
      chain(weight),
    ),
  );
  if (part.type === 'bevel') {
    const facing = part.facing ?? 1;
    const cone = coneAngle(part);
    const far = part.at + facing * part.width * Math.cos(cone);
    const small = r - part.width * Math.sin(cone);
    const back = part.at - facing * part.width * 0.35;
    const outline: Vec2[] = [
      ...([
        [part.at, -r],
        [far, -small],
        [far, small],
        [part.at, r],
      ] as Vec2[]),
      ...([
        [back, r * 0.62],
        [back, -r * 0.62],
      ] as Vec2[]),
    ];
    return [{ ...box('GEARS', 0, 0, 0, pen), loops: [outline] }];
  }
  if (part.type !== 'worm') return [box('GEARS', low, high, r, pen), ...lines];
  const lead = Math.PI * part.module;
  const slant = (part.helix ?? 1) >= 0 ? lead / 2 : -lead / 2;
  const count = Math.floor(part.width / lead);
  const threads = Array.from({ length: count }, (_, i): Mark => {
    const x = part.at + (i - (count - 1) / 2) * lead;
    return line(
      'GEARS',
      [
        [x - slant / 2, -r],
        [x + slant / 2, r],
      ],
      weight * 0.7,
    );
  });
  return [box('GEARS', low, high, r, pen), ...threads, ...lines];
}

/** Everything else that stands upright, seen from above. */
function partMarks(design: Design, train: Train, part: Part, home: Point, pen: Pen): Mark[] {
  // In a tourbillon the balance is in the middle, and the escape wheel beside it.
  const aside = part.kind === 'escapement' ? cageOf(part)?.wheel : undefined;
  const at = aside ? { x: home.x + aside.x, y: home.y + aside.y } : home;
  const { weight, filled } = pen;
  const fill = filled ? TINT.gear : undefined;
  const area = (layer: Layer, ...loops: Vec2[][]): Mark => ({ type: 'path', layer, loops, weight, fill });
  const round = (r: number, dash?: number[]): Mark => ({
    ...{ type: 'circle', layer: 'PARTS', x: at.x, y: at.y, r, weight, dash },
  });
  switch (part.kind) {
    case 'planetary': {
      const tooth = (teeth: number) => ({
        teeth,
        module: part.module,
        pressureAngle: STANDARD_PRESSURE_ANGLE,
      });
      const { sun, ring, planets } = planetsOf(train, part);
      const outer = (part.module * ringOfPlanetary(part)) / 2 + 3.4 * part.module;
      return [
        area(
          'GEARS',
          set(circle(outer, 180), at.x, at.y),
          set(ringOutline(tooth(ringOfPlanetary(part))), at.x, at.y, ring),
        ),
        area('GEARS', set(gearOutline(tooth(part.sun)), at.x, at.y, sun)),
        { type: 'circle', layer: 'GEARS', x: at.x, y: at.y, r: boreOf(design, part.arborId), weight },
        ...planets.flatMap((p): Mark[] => {
          const place = { x: at.x + p.x, y: at.y + p.y };
          return [
            area('GEARS', set(gearOutline(tooth(part.planet)), place.x, place.y, p.turn)),
            { type: 'circle', layer: 'GEARS', ...place, r: planetPin(part), weight },
            cross(place, planetPin(part) * 1.6, weight * 0.7),
          ];
        }),
      ];
    }
    case 'escapement': {
      const spec = escapementSpec(part);
      const { lever, balance } = escapementPoints(part);
      const way = train.ratio(part.arborId) * senseOf(design, train) < 0 ? -1 : 1;
      const shapes = palletShapes(spec, way);
      const root = spec.radius * (part.type === 'lever' ? 0.62 : 0.68);
      const thin = part.radius / 15;
      const l = { x: at.x + lever.x, y: at.y + lever.y };
      const b = { x: at.x + balance.x, y: at.y + balance.y };
      const wheel = [escapeWheelOutline(spec, way), ...spokeWindows(root * 0.25, root, 4, thin * 1.4, 0)];
      const arms = [shapes.entryRoot, shapes.exitRoot].map(([x, y]) =>
        area('PARTS', set(capsule(0, 0, x, y, thin), l.x, l.y)),
      );
      const marks = [
        area('PARTS', ...wheel.map((w) => set(w, at.x, at.y, wheelAngle(spec, 0, way)))),
        ...arms,
        ...[shapes.entry, shapes.exit].map((s) => area('PARTS', set(s, l.x, l.y))),
      ];
      if (part.type === 'deadbeat')
        return [
          ...marks,
          area('PARTS', set(capsule(0, 0, 0, -part.pendulum, 1.5), l.x, l.y)),
          area('PARTS', set(circle(part.bob), l.x, l.y - part.pendulum)),
        ];
      const rim = balanceRim(part.balanceRadius).width;
      const inner = part.balanceRadius - rim;
      const fork = capsule(0, 0, ((b.x - l.x) * 5) / 6, ((b.y - l.y) * 5) / 6, thin * 0.8);
      return [
        ...marks,
        area('PARTS', set(fork, l.x, l.y)),
        // The wheels below show through the balance.
        { ...area('PARTS', set(circle(part.balanceRadius), b.x, b.y), set(circle(inner), b.x, b.y)) },
        ...[0, 60, 120].map((a) =>
          line(
            'PARTS',
            set(
              [
                [-inner, 0],
                [inner, 0],
              ],
              b.x,
              b.y,
              a * DEG,
            ),
            weight,
          ),
        ),
      ];
    }
    case 'spring': {
      const coil = Array.from({ length: 240 }, (_, i): Vec2 => {
        const r = part.radius * (0.2 + (0.74 * i) / 239);
        const a = (i / 239) * 8 * TAU;
        return [at.x + r * Math.cos(a), at.y + r * Math.sin(a)];
      });
      return [{ ...round(part.radius), fill } as Mark, line('PARTS', coil, weight * 0.7)];
    }
    case 'weight':
      return [{ ...round(reach(part)), fill } as Mark, round(part.drum, [weight * 26, weight * 12])];
    default:
      // Bought in, like a motor. It stands on top, so only its edge is shown.
      if (isBought(part)) return [round(reach(part), [weight * 26, weight * 12])];
      return bodiesOf(design, part)
        .filter((b) => !b.slice)
        .sort((a, b) => a.high - b.high)
        .map((b) => area('PARTS', ...[b.outline, ...b.holes].map((l) => set(l, at.x, at.y))));
  }
}

function handMarks(hand: Extract<Part, { kind: 'hand' }>, at: Point, pen: Pen): Mark[] {
  const l = hand.length;
  const w = l * { hour: 0.045, minute: 0.026, second: 0.009, day: 0.02 }[hand.shows];
  // Ten past ten, as every maker shows a watch.
  const angle = { hour: 54, minute: -60, second: 150, day: -150 }[hand.shows] * DEG;
  const outline: Vec2[] = [
    [w * 0.7, -l * 0.16],
    [w, l * 0.72],
    [0, l],
    [-w, l * 0.72],
    [-w * 0.7, -l * 0.16],
  ];
  const side = hand.faces === 'up' ? 1 : -1;
  const { weight, filled } = pen;
  return [
    {
      ...{ type: 'path', layer: 'PARTS', loops: [set(outline, at.x, at.y, angle * side)], weight },
      fill: filled ? TINT.steel : undefined,
    },
  ];
}

/** Radius of the pins on which the planets turn. */
export const planetPin = (p: { module: number; planet: number }) => p.module * p.planet * 0.14;

/** How the wheels of a planetary gear stand, so that every tooth meets a gap. */
export function planetsOf(train: Train, p: Extract<Part, { kind: 'planetary' }>) {
  const phase = (id: string) => train.nodes.get(id)?.phase ?? 0;
  const [sun, out] = [phase(p.arborId), phase(p.outId)];
  const orbit = (p.module * (p.sun + p.planet)) / 2;
  const ring = p.planet % 2 === 0 ? Math.PI / ringOfPlanetary(p) : 0;
  const planets = Array.from({ length: p.planets }, (_, i) => {
    const a = (i * TAU) / p.planets;
    const turn = out + Math.PI - Math.PI / p.planet + a - ((sun - out - a) * p.sun) / p.planet;
    return { x: orbit * Math.cos(a + out), y: orbit * Math.sin(a + out), turn };
  });
  return { sun, ring, planets, orbit, out };
}

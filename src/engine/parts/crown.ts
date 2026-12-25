import { addPart, outside, pillarsOf } from '../compose';
import { arborOf, type Design, find, KITS, type Point, partsOn, spanOn } from '../design';
import { discsOf, floorOf, mainPlate, overlap, solidPlates, staffsOf, top } from '../frame';
import { plateDistance, plateReach } from '../outline';
import { meshed, polar } from './calendar';
import { plain, tidy } from './size';
import { type OnArbor, type SpecOf, TIMED } from './types';

/** The crown outside the case, its stem, and the wheels that wind the mainspring with it. */
export interface CrownPart extends OnArbor {
  kind: 'crown';
  /** The ratchet wheel on the arbor of the barrel. */
  radius: number;
  teeth: number;
  /** The pinion on the stem. */
  pinion: number;
  width: number;
  /** Way the stem points, degrees. */
  direction: number;
  /** From the arbor of the barrel to the crown. */
  length: number;
}

const DEG = Math.PI / 180;

/** The crown wheel between ratchet and stem, and the place of everything along the stem. */
export function crownWorks(p: Pick<CrownPart, 'radius' | 'teeth' | 'pinion' | 'width'>) {
  const module = (2 * p.radius) / p.teeth;
  const middle = Math.round(p.teeth * 0.7);
  const wheel = (module * middle) / 2;
  const pinion = (module * p.pinion) / 2;
  return {
    ...{ module, middle, wheel, pinion, distance: p.radius + wheel },
    /** Where the pinion meets the crown wheel from below, and how far below the wheels the stem is. */
    ...{ meet: p.radius + 2 * wheel - module, drop: pinion + p.width / 2 - module * 0.6 },
    ...{ stem: pinion * 0.42, crown: pinion * 1.9 },
  };
}
/** Turns of the crown for one of the mainspring. */
export const crownRatio = (p: Pick<CrownPart, 'teeth' | 'pinion'>) => p.teeth / p.pinion;

export const crown: SpecOf<'crown'> = {
  label: 'Winding crown',
  outside: true,
  tool: {
    ...{ label: 'Winding crown', shelf: 'Power', kinds: TIMED, icon: 'crown' },
    text: 'Winds the mainspring by hand, with a stem and a ratchet. Click the barrel',
    words: 'keyless works stem ratchet click wind hand wound crown wheel',
  },
  add: (design, clicked) => {
    const spring = find(design, 'spring');
    const own = partsOn(design, clicked);
    const arborId = own.some((p) => p.kind === 'spring') || !spring ? clicked : spring.arborId;
    const arbors =
      arborId !== clicked && own.length === 0 ? design.arbors.filter((a) => a.id !== clicked) : design.arbors;
    const base = { ...design, arbors, parts: design.parts.filter((p) => p.kind !== 'crown') };
    const small = design.kind === 'watch';
    const size = { radius: small ? 2.4 : 22, teeth: 48, pinion: 16, width: small ? 0.35 : 3.5 };
    return addPart(base, 'Winding crown', arborId, {
      ...{ kind: 'crown', ...size, ...seat(base, arborId, size) },
    });
  },
  settle: (p, design) =>
    blockers(design, p.arborId, p).length > 0 ? { ...p, ...seat(design, p.arborId, p) } : p,
  single: true,
  numbers: {
    ...{ radius: [1e-3, 1e5], teeth: [8, 1000], pinion: [6, 500], width: [1e-4, 1e5] },
    ...{ direction: [-1e5, 1e5], length: [1e-3, 1e5] },
  },
  size: (p) => `Ratchet of ${p.teeth}, Ø ${plain(p.radius * 2)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  discs: (p, at) => {
    const { distance, wheel, module, crown: knob, drop } = crownWorks(p);
    const [low, high] = [p.at - p.width / 2, p.at + p.width / 2];
    const disc = (role: string, from: number, radius: number, a = low, b = high) => {
      const off = polar(from, p.direction);
      return {
        ...{ partId: p.id, staffId: role ? `${p.id}/${role}` : p.arborId, gear: false },
        ...{ x: at.x + off.x, y: at.y + off.y, radius, low: a, high: b },
      };
    };
    return [
      disc('', 0, p.radius + module),
      disc('wheel', distance, wheel + module),
      disc('crown', p.length, knob, p.at - drop - knob, p.at - drop + knob),
    ];
  },
  motions: (p, { wound }) => {
    const { middle } = crownWorks(p);
    return {
      ratchet: wound,
      wheel: meshed(wound, p.teeth, middle, p.direction * DEG),
      stem: -wound * crownRatio(p),
    };
  },
  review: (p, { design, say }) => {
    if (!design.parts.some((q) => q.kind === 'spring' && q.arborId === p.arborId)) {
      say('warning', `${p.name} has no mainspring to wind. Put it on the arbor of the barrel.`, p.id);
      return;
    }
    const hit = blockers(design, p.arborId, p)[0];
    if (hit) say('warning', `The stem of ${p.name} runs into ${hit}. Point it another way.`, p.id);
  },
  fields: (p, design) => {
    const spring = design.parts.find((q) => q.kind === 'spring' && q.arborId === p.arborId);
    return [
      {
        type: 'number',
        ...{ label: 'Way the stem points', value: tidy(p.direction), unit: '°', step: 5 },
        to: (direction) => (d) => ({
          ...d,
          parts: d.parts.map((q) =>
            q.id === p.id && q.kind === 'crown'
              ? { ...q, direction, length: lengthFor(d, arborOf(d, p.arborId), direction, p) }
              : q,
          ),
        }),
      },
      ...(spring?.kind === 'spring'
        ? [
            {
              type: 'fact' as const,
              ...{ label: 'Turns to wind it fully' },
              text: String(Math.round(spring.turns * crownRatio(p))),
            },
          ]
        : []),
      { type: 'fact', label: 'While it runs', text: 'A click on it winds one turn of the spring' },
      {
        type: 'number',
        ...{ label: 'Teeth of the ratchet', value: p.teeth, whole: true, min: 20, max: 120 },
        ...{ deep: true, to: (teeth: number) => ({ teeth }) },
      },
      {
        type: 'number',
        ...{ label: 'Teeth on the stem', value: p.pinion, whole: true, min: 8, max: 40 },
        ...{ deep: true, to: (pinion: number) => ({ pinion }) },
      },
      { type: 'fact', label: 'Setting the hands', text: 'Not part of it', deep: true },
    ];
  },
};

type Trial = Pick<CrownPart, 'radius' | 'teeth' | 'pinion' | 'width' | 'at'>;

/** Until the crown is just outside the main plate. */
function lengthFor(design: Design, arbor: Point, direction: number, p: Trial): number {
  const { crown: knob, meet } = crownWorks(p);
  const plate = mainPlate(design);
  const far = plate
    ? plateReach(plate) * 2.2 + Math.hypot(arbor.x - plate.x, arbor.y - plate.y)
    : meet + knob * 3;
  const step = knob / 8;
  const out = (l: number) => {
    const q = polar(l, direction);
    return !plate || plateDistance(plate, { x: arbor.x + q.x, y: arbor.y + q.y }) > knob * 0.55;
  };
  let l = meet + knob * 2;
  while (l < far && !out(l)) l += step;
  return tidy(l);
}

/** What stands in the way of a stem. */
function blockers(design: Design, arborId: string, p: Trial & { direction: number }): string[] {
  const { drop, stem, pinion, meet, distance, wheel } = crownWorks(p);
  const arbor = arborOf(design, arborId);
  const length = lengthFor(design, arbor, p.direction, p);
  const dir = polar(1, p.direction);
  const span = { low: p.at - drop - stem, high: p.at - drop + stem };
  const near = (q: Point, from: number) => {
    const [x, y] = [q.x - arbor.x, q.y - arbor.y];
    const t = Math.min(length, Math.max(from, x * dir.x + y * dir.y));
    return Math.hypot(x - dir.x * t, y - dir.y * t);
  };
  const from = meet - pinion;
  const own = new Set(design.parts.filter((q) => q.kind === 'crown' || q.kind === 'rotor').map((q) => q.id));
  const name = (id: string) => design.parts.find((q) => q.id === id)?.name ?? '';
  const { crown: knob } = crownWorks(p);
  const knobAt = { x: arbor.x + dir.x * length, y: arbor.y + dir.y * length };
  const tall = { low: p.at - drop - knob, high: p.at - drop + knob };
  const wheelAt = { x: arbor.x + dir.x * distance, y: arbor.y + dir.y * distance };
  const level = { low: p.at - p.width / 2, high: p.at + p.width / 2 };
  return [
    ...discsOf(design)
      .filter((d) => !own.has(d.partId))
      .filter(
        (d) =>
          (overlap(d, tall) > 0 && Math.hypot(d.x - knobAt.x, d.y - knobAt.y) < d.radius + knob) ||
          (d.staffId !== arborId &&
            overlap(d, level) > 0 &&
            Math.hypot(d.x - arbor.x, d.y - arbor.y) < d.radius + p.radius) ||
          (overlap(d, span) > 0 && near(d, from) < d.radius + stem) ||
          (d.staffId !== arborId &&
            overlap(d, level) > 0 &&
            Math.hypot(d.x - wheelAt.x, d.y - wheelAt.y) < d.radius + wheel),
      )
      .map((d) => name(d.partId)),
    ...staffsOf(design)
      .filter(
        (s) =>
          s.id !== arborId &&
          overlap({ low: s.from, high: s.to }, span) > 0 &&
          near(s, from) < stem + s.diameter / 2,
      )
      .map((s) => s.name),
    ...pillarsOf(design)
      .filter((q) => near(q, from) < stem + KITS[design.kind].bridge.radius * 0.55)
      .map(() => 'the foot of a bridge'),
    ...solidPlates(design)
      .filter(
        (q) =>
          (overlap({ low: q.z, high: top(q) }, level) > 0 &&
            (plateDistance(q, arbor) < p.radius || plateDistance(q, wheelAt) < wheel)) ||
          (overlap({ low: q.z, high: top(q) }, span) > 0 &&
            Array.from({ length: 24 }, (_, i) => polar(from + ((length - from) * i) / 23, p.direction)).some(
              (o) => plateDistance(q, { x: arbor.x + o.x, y: arbor.y + o.y }) < stem,
            )),
      )
      .map((q) => q.name),
  ];
}

/** As low as it can be, with a stem that nothing blocks, and rather towards three o'clock. */
function seat(design: Design, arborId: string, size: Omit<Trial, 'at'>) {
  const arbor = arborOf(design, arborId);
  const { gap } = KITS[design.kind];
  const over = solidPlates(design).filter(
    (q) => q.z > floorOf(design) && plateDistance(q, arbor) < size.radius,
  );
  const own = partsOn(design, arborId).filter((q) => q.kind !== 'crown' && q.kind !== 'rotor');
  const tops = [floorOf(design), ...own.map((q) => spanOn(q, arborId).high), ...over.map(top)];
  const least = Math.max(...tops) + gap + size.width / 2;
  const most = outside(design, arbor, size.radius, size.width / 2);
  const three = design.kind === 'watch' ? 180 : 0;
  let best = { at: most, direction: three, length: 0, score: Number.POSITIVE_INFINITY };
  for (const at of [least, least + crownWorks(size).drop, most].filter((z) => z <= most + 1e-9))
    for (let i = 0; i < 24; i++) {
      const direction = (three + i * 15) % 360;
      const p = { ...size, at: tidy(at), direction };
      const length = lengthFor(design, arbor, direction, p);
      const turned = Math.abs(((direction - three + 540) % 360) - 180) / 15;
      const score = blockers(design, arborId, p).length * 1000 + at / gap + length / size.radius + turned;
      if (score < best.score - 1e-6) best = { at: p.at, direction, length, score };
    }
  const { score: _, ...found } = best;
  return found;
}

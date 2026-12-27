import { caseOf } from '../case';
import { addPart, outside, pillarsOf } from '../compose';
import { arborOf, type Design, find, KITS, type Point, partsOn, spanOn } from '../design';
import { discsOf, floorOf, mainPlate, overlap, solidPlates, staffsOf, top } from '../frame';
import { plateDistance, plateReach } from '../outline';
import { motionWork } from '../setting';
import { meshed, polar } from './calendar';
import { inWords, Room } from './inner';
import { settingTrain, settingWords } from './keyless';
import { plain, tidy } from './size';
import { type OnArbor, type SpecOf, TIMED } from './types';

/**
 * The crown outside the case, its stem, and the wheels behind it. Pushed in, it winds the mainspring. Pulled
 * out, it sets the hands.
 */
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
  /** Pulled out, to set the hands. Older designs do not say, and then it is pushed in. */
  pulled?: boolean;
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
    ...{ stem: pinion * 0.42, crown: Math.max(pinion * 1.9, p.radius * 0.6333) },
    ...slider(p.radius + 2 * wheel - module, pinion),
  };
}

/** Teeth of the sliding pinion. */
export const SLIDER = 10;
/**
 * The sliding pinion sits on the stem next to the winding pinion, which runs loose there. Pushed in, teeth on
 * its face hold the two together. Pulled out by `pull`, it lets go and reaches the setting wheel.
 */
function slider(meet: number, pinion: number) {
  const radius = pinion * 0.8;
  return {
    slider: { radius, from: meet + pinion * 0.6, to: meet + pinion * 1.75 },
    /** Tooth size of the setting wheel, and where its rim begins. */
    ...{ pull: pinion * 0.9, fine: (2 * radius) / SLIDER, rim: meet + pinion * 2.05 },
  };
}
/** Turns of the crown for one of the mainspring. */
export const crownRatio = (p: Pick<CrownPart, 'teeth' | 'pinion'>) => p.teeth / p.pinion;

export const crown: SpecOf<'crown'> = {
  label: 'Winding crown',
  outside: true,
  tool: {
    ...{ label: 'Winding crown', shelf: 'Power', kinds: TIMED, icon: 'crown' },
    text: 'Winds the mainspring by hand, and sets the hands when it is pulled out. Click the barrel',
    words: 'keyless works stem ratchet click wind hand wound crown wheel set time setting hands',
  },
  add: (design, clicked) => {
    const spring = find(design, 'spring');
    const own = partsOn(design, clicked);
    const arborId = own.some((p) => p.kind === 'spring') || !spring ? clicked : spring.arborId;
    const arbors =
      arborId !== clicked && own.length === 0 ? design.arbors.filter((a) => a.id !== clicked) : design.arbors;
    const base = { ...design, arbors, parts: design.parts.filter((p) => p.kind !== 'crown') };
    const small = design.kind === 'watch';
    const size = { radius: small ? 2.4 : 22, teeth: 48, pinion: 10, width: small ? 0.35 : 3.5 };
    return addPart(base, 'Winding crown', arborId, {
      ...{ kind: 'crown', ...size, ...seat(base, arborId, size) },
    });
  },
  settle: (p, design) => {
    if (blockers(design, p.arborId, p).length > 0) return { ...p, ...seat(design, p.arborId, p) };
    // The main plate may have grown past the crown, which has to stay outside of it.
    const plate = mainPlate(design);
    const arbor = arborOf(design, p.arborId);
    const { crown: knob, drop } = crownWorks(p);
    const off = polar(p.length, p.direction);
    const spot = { x: arbor.x + off.x, y: arbor.y + off.y };
    const inside =
      inCase(design, spot, knob * 0.9) ||
      (plate && p.at - drop - knob < top(plate) && plateDistance(plate, spot) < knob);
    return inside ? { ...p, length: lengthFor(design, arbor, p.direction, p) } : p;
  },
  single: true,
  numbers: {
    ...{ radius: [1e-3, 1e5], teeth: [8, 1000], pinion: [6, 500], width: [1e-4, 1e5] },
    ...{ direction: [-1e5, 1e5], length: [1e-3, 1e5] },
  },
  size: (p) => `Ratchet of ${p.teeth}, Ø ${plain(p.radius * 2)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  discs: (p, at) => {
    const { distance, wheel, module, crown: knob, drop, pull } = crownWorks(p);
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
      disc('crown', p.length + (p.pulled ? pull : 0), knob, p.at - drop - knob, p.at - drop + knob),
    ];
  },
  inner: { turn: 1, train: settingTrain },
  motions: (p, { wound, stem, out }) => {
    const { middle } = crownWorks(p);
    return {
      ratchet: wound,
      wheel: meshed(wound, p.teeth, middle, p.direction * DEG),
      /** The winding pinion follows the ratchet. The stem and the sliding pinion follow the fingers. */
      ...{ winding: -wound * crownRatio(p), stem, out },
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
    const setting = settingWords(design, p.id);
    return [
      {
        type: 'choice',
        ...{ label: 'The crown is', value: p.pulled ? 1 : 0, switch: true },
        options: [
          { value: 0, label: 'In, to wind' },
          { value: 1, label: 'Out, to set' },
        ],
        to: (v) => ({ pulled: Number(v) === 1 }),
      },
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
      {
        type: 'fact',
        label: 'While it runs',
        text: p.pulled ? 'A click on it sets the hands ahead' : 'A click on it winds one turn of the spring',
      },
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
      {
        type: 'fact',
        ...{ label: 'Winding train', deep: true },
        text: `${inWords([
          [p.pinion, crownWorks(p).middle],
          [crownWorks(p).middle, p.teeth],
        ])}. ${plain(crownRatio(p))} turns wind it by one`,
      },
      {
        type: 'fact',
        ...{ label: 'Setting train', deep: true, bad: setting.bad, text: setting.text },
      },
      ...(setting.bad
        ? [
            {
              ...{ type: 'act' as const, label: 'Turn the stem to where they fit', deep: true },
              to: () => (d: Design) => ({
                ...d,
                parts: d.parts.map((q) =>
                  q.id === p.id ? { ...p, ...seat(without(d, p.id), p.arborId, p) } : q,
                ),
              }),
            },
          ]
        : []),
    ];
  },
};

const without = (design: Design, id: string): Design => ({
  ...design,
  parts: design.parts.filter((q) => q.id !== id),
});
const NEW = { kind: 'crown', id: '', name: '' } as const;
type Trial = Pick<CrownPart, 'radius' | 'teeth' | 'pinion' | 'width' | 'at'>;

/** Whether a crown at some place would be inside the case, or in the metal of it. */
function inCase(design: Design, p: Point, knob: number): boolean {
  const shell = caseOf(design);
  return shell !== null && Math.hypot(p.x - shell.x, p.y - shell.y) < shell.outer + knob;
}

/** The same design with its crown just outside of the plate and the case, as they are now. */
export const crownOutside = (design: Design): Design =>
  design.parts.some((p) => p.kind === 'crown')
    ? {
        ...design,
        parts: design.parts.map((p) =>
          p.kind === 'crown'
            ? { ...p, length: lengthFor(design, arborOf(design, p.arborId), p.direction, p) }
            : p,
        ),
      }
    : design;

/** Until the crown is just outside the main plate, and the case where there is one. */
function lengthFor(design: Design, arbor: Point, direction: number, p: Trial): number {
  const { crown: knob, meet, drop } = crownWorks(p);
  const plate = mainPlate(design);
  // Level with the plate it stays clear of its edge, and above that it reaches over it a little.
  const clear = plate && p.at - drop - knob < top(plate) ? knob * 1.02 : knob * 0.55;
  const far = plate
    ? plateReach(plate) * 2.2 + Math.hypot(arbor.x - plate.x, arbor.y - plate.y)
    : meet + knob * 3;
  const step = knob / 8;
  const out = (l: number) => {
    const q = polar(l, direction);
    const spot = { x: arbor.x + q.x, y: arbor.y + q.y };
    return (!plate || plateDistance(plate, spot) > clear) && !inCase(design, spot, knob);
  };
  let l = meet + knob * 2;
  while (l < far && !out(l)) l += step;
  return tidy(l);
}

/**
 * What stands in the way of a stem. A new one also keeps its pinions clear of everything, which older ones
 * did not.
 */
function blockers(
  design: Design,
  arborId: string,
  p: Trial & { direction: number },
  strict = false,
): string[] {
  const { drop, stem, pinion, meet, distance, wheel, rim } = crownWorks(p);
  const arbor = arborOf(design, arborId);
  const length = lengthFor(design, arbor, p.direction, p);
  const dir = polar(1, p.direction);
  const span = { low: p.at - drop - stem, high: p.at - drop + stem };
  const near = (q: Point, from: number, to = length) => {
    const [x, y] = [q.x - arbor.x, q.y - arbor.y];
    const t = Math.min(to, Math.max(from, x * dir.x + y * dir.y));
    return Math.hypot(x - dir.x * t, y - dir.y * t);
  };
  const from = meet - pinion;
  const thick = { low: p.at - drop - pinion, high: p.at - drop + pinion };
  const start = meet - pinion * 0.6;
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
          (strict && overlap(d, thick) > 0 && near(d, start, rim) < d.radius + pinion) ||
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
    ...solidPlates(design)
      .filter(
        (q) =>
          strict &&
          overlap({ low: q.z, high: top(q) }, thick) > 0 &&
          [start, (start + rim) / 2, rim].some((l) => {
            const o = polar(l, p.direction);
            return plateDistance(q, { x: arbor.x + o.x, y: arbor.y + o.y }) < pinion;
          }),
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
  const seats: (Pick<CrownPart, 'at' | 'direction' | 'length'> & { score: number })[] = [];
  for (const at of [least, least + crownWorks(size).drop, most].filter((z) => z <= most + 1e-9))
    for (let i = 0; i < 24; i++) {
      const direction = (three + i * 15) % 360;
      const p = { ...size, at: tidy(at), direction };
      const length = lengthFor(design, arbor, direction, p);
      const turned = Math.abs(((direction - three + 540) % 360) - 180) / 15;
      const hits =
        blockers(design, arborId, p).length * 1000 + blockers(design, arborId, p, true).length * 50;
      seats.push({ at: p.at, direction, length, score: hits + at / gap + length / size.radius + turned });
    }
  seats.sort((a, b) => a.score - b.score);
  const [best] = seats as [(typeof seats)[number]];
  // Among the good ones, the first from which its wheels also reach the hands.
  const sets = motionWork(design)
    ? seats
        .filter((q) => q.score < best.score + 12)
        .find((q) => settingTrain({ ...NEW, ...size, ...q, arborId }, design, new Room(design)))
    : undefined;
  const { score: _, ...found } = sets ?? best;
  return found;
}

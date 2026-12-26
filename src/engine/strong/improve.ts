import { updateArbor, updatePart, updatePlate } from '../compose';
import {
  type Design,
  type GearPart,
  isGear,
  isMachine,
  KITS,
  MATERIALS,
  type MaterialId,
  type Part,
} from '../design';
import { staffsOf } from '../frame';
import { reviewOf } from '../review';
import { DAYS, hoursPerDay, strengthFor, WANTED_YEARS } from '../strength';
import { grounded } from '../support';
import { Train } from '../train';
import { seatIn } from './bearing';
import { lasting, ownerOf, type Weak } from './life';

/** One change that makes a part last longer. It has been worked out again with it, and nothing else suffers. */
export interface Remedy {
  /** "Make it of hardened steel: 60 years" */
  label: string;
  design: Design;
  hours: number;
}

/** A change is worth a button when it lasts this many times as long. */
const WORTH = 1.5;
/** Past this many years a longer life is no reason to change anything. */
const LONG = 100;

interface Try {
  say: string;
  make: () => Design;
}

/** Metals to try, the cheap and simple ones first. Teeth of a clock are hardened steel at most. */
const metals = (design: Design, now: MaterialId): MaterialId[] => {
  const soft: MaterialId[] = ['brass', 'nickel', 'polymer', 'stainless'].includes(now) ? ['bronze'] : [];
  if (!isMachine(design)) return [...soft, 'steel'];
  return [...(now === 'oak' ? (['iron'] as const) : soft), 'carbon', 'alloy', 'steel', 'case'];
};
const called = (id: MaterialId) => MATERIALS[id].name.replace(/ \(.*/, '').toLowerCase();

/** Rounds a size up to what a workshop would write on a drawing. */
function neat(v: number): number {
  const step = 10 ** Math.floor(Math.log10(v)) / 20;
  return Number((Math.ceil(v / step - 1e-6) * step).toPrecision(4));
}
const mm = (v: number) => `${Number(v.toPrecision(3))} mm`;
const GROWS = [1.25, 1.5, 2, 2.5];

/** Changes to a part or arbor, one list for each kind of change, the smallest one first. */
function triesFor(design: Design, train: Train, weak: Weak): Try[][] {
  const id = ownerOf(weak);
  const part = design.parts.find((p) => p.id === id);
  if (part && isGear(part)) return forGear(design, train, part);
  if (part?.kind === 'planetary') {
    const set = (patch: Partial<Part>) => () => updatePart(design, id, patch);
    const larger = KITS[design.kind].modules.filter((m) => m > part.module).slice(0, 2);
    return [
      metals(design, 'steel')
        .filter((m) => m !== 'carbon' && m !== part.material)
        .map((material) => ({ say: `Make all of it of ${called(material)}`, make: set({ material }) })),
      wider(part.width).map(({ by, width }) => ({ say: `Make it ${mm(by)} wider`, make: set({ width }) })),
      larger.map((module) => ({ say: `Take module ${module}`, make: set({ module }) })),
    ];
  }
  const arbor = design.arbors.find((a) => a.id === id);
  if (!arbor) return [];
  const thick = [1.1, 1.2, 1.35, 1.5, 1.75, 2, 2.5].map((k) => neat(arbor.diameter * k));
  const better: MaterialId[] = isMachine(design) ? ['alloy'] : [];
  return [
    weak.id === id ? [] : deeper(design, id, weak.id.endsWith('@0')),
    thick.map((diameter) => ({
      say: `Make ${weak.id === id ? 'it' : 'the arbor'} ${mm(diameter)} thick`,
      make: () => updateArbor(design, id, { diameter }),
    })),
    // Better steel does nothing for what the arbor turns in.
    weak.id === id
      ? better
          .filter((m) => m !== arbor.material)
          .map((material) => ({
            say: `Make it of ${called(material)}`,
            make: () => updateArbor(design, id, { material }),
          }))
      : [],
  ];
}

/** A thicker plate gives a plain bearing more metal to rub on. */
function deeper(design: Design, arborId: string, lower: boolean): Try[] {
  if (seatIn(design.kind) === 'balls') return [];
  const holes = staffsOf(design).find((s) => s.id === arborId)?.bearings ?? [];
  const [low, high] = [...holes].sort((a, b) => a.z - b.z);
  const plate = lower ? low : (high ?? low);
  if (!plate) return [];
  return [1.25, 1.5, 2].map((k) => {
    const thickness = neat(plate.thickness * k);
    return {
      say: `Make ${plate.name} ${mm(thickness)} thick`,
      make: () => updatePlate(design, plate.id, { thickness }),
    };
  });
}

const wider = (now: number) => GROWS.map((k) => neat(now * k)).map((width) => ({ by: width - now, width }));

function forGear(design: Design, train: Train, gear: GearPart): Try[][] {
  const { id } = gear;
  const contacts = train.contacts.filter((c) => !c.fault && [c.a.id, c.b.id].includes(id));
  const wheel = contacts.some((c) => c.a.type === 'worm' && c.b.id === id);
  const mates = contacts.map((c) => (c.a.id === id ? c.b : c.a)).filter((g) => g.type !== 'worm');
  /** Only the width that both gears have carries. A narrow mate has to grow as well. */
  const widen = (width: number) => () => {
    const narrow = mates.filter((g) => g.width < width).map((g) => g.id);
    return [id, ...narrow].reduce((d, one) => updatePart(d, one, { width }), design);
  };
  const narrow = mates.some((g) => g.width <= gear.width + 1e-6);
  const kit = KITS[design.kind].modules;
  return [
    // The thread of a worm slides all the time. Steel on steel would seize there.
    (wheel ? (['bronze'] as const) : metals(design, gear.material))
      .filter((m) => m !== gear.material)
      .map((material) => ({
        say: `Make it of ${called(material)}`,
        make: () => updatePart(design, id, { material }),
      })),
    wider(gear.width).map(({ by, width }) => ({
      say: `Make it${narrow ? ' and its mate' : ''} ${mm(by)} wider`,
      make: widen(width),
    })),
    kit
      .filter((m) => m > gear.module)
      .slice(0, 3)
      .map((module) => ({
        say: `Take module ${module}, with everything that meshes`,
        make: () => updatePart(design, id, { module }, true),
      })),
  ];
}

const known = new WeakMap<Design, Map<string, Remedy[]>>();

/**
 * What helps a part that gives way too soon. Of each kind of change it takes the smallest one with which the
 * part lasts as long as wanted, else the one that helps most. Changes that make something else fail are left out.
 */
export function remediesFor(design: Design, train: Train, weak: Weak): Remedy[] {
  const own = known.get(design) ?? new Map<string, Remedy[]>();
  known.set(design, own);
  const before = own.get(weak.id);
  if (before) return before;
  const perDay = hoursPerDay(design);
  const [enough, cap] = [WANTED_YEARS, LONG].map((y) => y * DAYS * perDay) as [number, number];
  const lives = (d: Design, t: Train) => new Map(strengthFor(d, t).weak.map((w) => [w.id, w]));
  if (weak.hours >= cap) return [];
  const old = lives(design, train);
  const faults = new Set(
    reviewOf(design, train)
      .filter((i) => i.level === 'error')
      .flatMap((i) => i.parts),
  );
  const weigh = ({ say, make }: Try): Remedy | null => {
    const next = grounded(design, make());
    const after = new Train(next);
    if (after.conflicts.length > train.conflicts.length) return null;
    const now = lives(next, after);
    const same = now.get(weak.id);
    if (!same || Math.min(cap, same.hours) < WORTH * weak.hours || same.hours * WORTH < 1) return null;
    // Nothing else may give way sooner than this part did, or than it did itself.
    for (const [id, w] of now) {
      const was = old.get(id);
      if (id !== weak.id && w.hours < enough && was && w.hours < 0.8 * was.hours) return null;
    }
    const breaks = reviewOf(next, after).some(
      (i) => i.level === 'error' && !i.parts.some((p) => faults.has(p)),
    );
    if (breaks) return null;
    return { label: `${say}: ${lasting(same.hours, perDay)}`, design: next, hours: same.hours };
  };
  const found = triesFor(design, train, weak).flatMap((list) => {
    let best: Remedy | null = null;
    for (const one of list) {
      const remedy = weigh(one);
      if (remedy && (!best || remedy.hours > best.hours * 1.05)) best = remedy;
      if (best && best.hours >= enough) break;
    }
    return best ? [best] : [];
  });
  own.set(weak.id, found);
  return found;
}

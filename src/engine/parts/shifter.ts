import { addPart } from '../compose';
import { bodyOf, type Design, type GearPart, halfHeight, isGear, KITS } from '../design';
import type { Joint } from '../joint';
import { beyond, sameLine } from './place';
import { fine, plain, sizeOf, tidy } from './size';
import { MACHINES, type OnArbor, type SpecOf } from './types';

/**
 * A sleeve that turns with its arbor and slides along it. Pushed against a gear that runs loose, or that sits
 * on another arbor in line, its dogs catch the gear, which then drives.
 */
export interface ShifterPart extends OnArbor {
  kind: 'shifter';
  /** Catches the gear below, none, or the one above. Along a lying arbor: before and after. */
  position: -1 | 0 | 1;
  width: number;
  radius: number;
}

/** The gears just before and after a shifter that do not turn with it by themselves. */
export function beside(design: Design, p: ShifterPart): { [side in '-1' | '1']?: GearPart } {
  const found: { [side in '-1' | '1']?: GearPart } = {};
  const others = along(design, p.arborId).filter((q) => q.id !== p.id);
  for (const side of [-1, 1] as const) {
    const [next] = others
      .filter((q) => (q.at - p.at) * side > 0)
      .sort((a, b) => Math.abs(a.at - p.at) - Math.abs(b.at - p.at));
    if (!next || !isGear(next) || bodyOf(next) === p.arborId) continue;
    const gap = Math.abs(next.at - p.at) - next.width / 2 - p.width / 2;
    if (gap <= p.width) found[side] = next;
  }
  return found;
}

/** Everything on one line, from one end to the other. */
const along = (design: Design, arborId: string) => {
  const line = new Set(sameLine(design, arborId).map((a) => a.id));
  return design.parts.filter((q) => line.has(q.arborId)).sort((a, b) => a.at - b.at);
};

/** Pushes the sleeve over. Like the lock in a real gearbox, it takes the others on the arbor out first. */
const shift = (design: Design, p: ShifterPart, position: ShifterPart['position']): Design => ({
  ...design,
  parts: design.parts.map((q) =>
    q.id === p.id
      ? { ...p, position }
      : q.kind === 'shifter' && q.arborId === p.arborId && position !== 0
        ? { ...q, position: 0 }
        : q,
  ),
});

/** How far the sleeve stands from its middle, until its dogs fill the gaps of the gear. */
export function slideOf(design: Design, p: ShifterPart): number {
  const gear = p.position === 0 ? undefined : beside(design, p)[p.position];
  if (!gear) return 0;
  return p.position * Math.max(0, Math.abs(gear.at - p.at) - gear.width / 2 - p.width / 2);
}

/** Room for a new layer at a height: everything above it goes up, so all that fitted still fits. */
export function insertLayer(design: Design, z: number, by: number): Design {
  const lying = new Set(design.arbors.filter((a) => a.lying).map((a) => a.id));
  return {
    ...design,
    plates: design.plates.map((p) => (p.z >= z - 1e-9 ? { ...p, z: tidy(p.z + by) } : p)),
    arbors: design.arbors.map((a) =>
      a.lying && a.lying.z >= z ? { ...a, lying: { ...a.lying, z: tidy(a.lying.z + by) } } : a,
    ),
    parts: design.parts.map((p) => {
      if (lying.has(p.arborId) || p.at - halfHeight(p) < z - 1e-9) return p;
      return {
        ...{ ...p, at: tidy(p.at + by) },
        ...(p.kind === 'escapement' ? { balanceAt: tidy(p.balanceAt + by) } : {}),
      };
    }),
  };
}

function add(design: Design, arborId: string) {
  const u = sizeOf(design);
  const kit = KITS[design.kind];
  const [width, play] = [tidy(14 * u), tidy(4 * u)];
  const line = along(design, arborId);
  const own = line.filter((p) => p.arborId === arborId);
  const lying = design.arbors.find((a) => a.id === arborId)?.lying;
  const taken = (p: GearPart) =>
    own.some((q) => q.kind === 'shifter' && Object.values(beside(design, q)).some((g) => g.id === p.id));
  const gapOf = (a: GearPart, b: GearPart) => b.at - b.width / 2 - a.at - a.width / 2;
  // Between two gears that are neighbours, if there are any, and where the most room was left for it.
  const [pair] = line
    .flatMap((a, i): [GearPart, GearPart][] => {
      const b = line[i + 1];
      return b && isGear(a) && isGear(b) && [a, b].some((g) => g.arborId === arborId) ? [[a, b]] : [];
    })
    .filter(([a, b]) => !taken(a) && !taken(b) && gapOf(a, b) < width * 3)
    .sort((a, b) => gapOf(...b) - gapOf(...a));
  const single = own.filter(isGear).findLast((g) => !taken(g) && g.id === own.at(-1)?.id);
  let next = design;
  let at: number;
  const radius = tidy(Math.max(17 * u, (kit.arbor / 2) * 1.8));
  if (pair) {
    const [low, high] = [pair[0].at + pair[0].width / 2, pair[1].at - pair[1].width / 2];
    const missing = width + 2 * play - (high - low);
    if (missing > 1e-6 && !lying) next = insertLayer(design, high, missing);
    at = missing > 1e-6 && lying ? (low + high) / 2 : low + (high - low + Math.max(0, missing)) / 2;
  } else if (single) {
    at = single.at + single.width / 2 + play + width / 2;
    const roof = Math.min(...next.plates.filter((p) => p.z >= single.at).map((p) => p.z), 1 / 0);
    const missing = at + width / 2 + kit.gap - roof;
    if (missing > 1e-6 && !lying) next = insertLayer(next, roof, missing);
  } else at = beyond(design, arborId, radius, width / 2);
  const caught = pair ?? (single ? [single] : []);
  const freed = new Set(caught.filter((g) => g.arborId === arborId).map((g) => g.id));
  next = {
    ...next,
    parts: next.parts.map((p) => (freed.has(p.id) ? ({ ...p, loose: true } as GearPart) : p)),
  };
  return addPart(next, 'Shifter', arborId, { kind: 'shifter', at: tidy(at), position: 0, width, radius });
}

export const shifter: SpecOf<'shifter'> = {
  label: 'Shifter',
  tool: {
    label: 'Shifter',
    shelf: 'Links and couplings',
    kinds: MACHINES,
    text: 'Changes gear: catches one of two gears that run loose on its arbor',
    words: 'gear lever dog clutch synchroniser speed change manual gearbox',
  },
  add,
  numbers: { width: [1e-3, 1e5], radius: [1e-3, 1e5] },
  choices: () => ({ position: [-1, 0, 1] }),
  size: (p) => `Ø ${plain(p.radius * 2)} × ${plain(p.width)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  joints: (p, design) =>
    Object.entries(beside(design, p)).map(
      ([side, gear]): Joint => ({
        id: `${p.id}/${gear.id}`,
        terms: [
          { body: p.arborId, k: 1 },
          { body: bodyOf(gear), k: -1 },
        ],
        ...{ efficiency: 1, part: p, open: p.position !== Number(side) },
      }),
    ),
  press: (p, design) => {
    const found = beside(design, p);
    const places = ([-1, 0, 1] as const).filter((s) => s === 0 || found[`${s}`]);
    const position = places[(places.indexOf(p.position) + 1) % places.length] ?? 0;
    return shift(design, p, position);
  },
  review: (p, { design, say }) => {
    if (Object.keys(beside(design, p)).length === 0)
      say('warning', `${p.name} has no loose gear beside it to catch.`, p.id);
  },
  fields: (p, design) => {
    const found = beside(design, p);
    return [
      {
        type: 'choice',
        ...{ label: 'Drives', value: p.position, switch: true },
        options: [
          ...(found['-1'] ? [{ value: -1, label: found['-1'].name }] : []),
          { value: 0, label: 'Neutral' },
          ...(found['1'] ? [{ value: 1, label: found['1'].name }] : []),
        ],
        to: (v) => (d) => shift(d, p, Number(v) as ShifterPart['position']),
      },
      {
        type: 'number',
        ...fine(design),
        label: 'Width',
        value: p.width,
        deep: true,
        to: (width) => ({ width }),
      },
      {
        type: 'number',
        ...fine(design),
        label: 'Radius',
        value: p.radius,
        deep: true,
        to: (radius) => ({ radius }),
      },
    ];
  },
};

import { type Arbor, bodyOf, type Design, isGear, isLoad, isSource, type Part } from './design';
import { specOf } from './parts';
import { hoistTorque } from './parts/brake';
import type { Link, Node, Train } from './train';

/** One stop on the way of the power: an arbor, and what turns it. */
export interface Stop {
  body: string;
  arbor: Arbor;
  /** How many times slower it turns than the stop before it. Null for the first one, and where loads decide. */
  slower: number | null;
  /** What came last before it, such as the pair of teeth that turns it. */
  link: Link | null;
}

/** Where the way of the power ends: at the escapement, at what is worked for, or as far away as it goes. */
function goalOf(design: Design, train: Train): string | null {
  const driven = (body: string) => train.nodes.has(body) && train.ratio(body) !== 0;
  const beats = design.parts.find((p) => p.kind === 'escapement' && driven(p.arborId));
  if (beats) return beats.arborId;
  const far = (ids: string[]) =>
    [...new Set(ids)].filter(driven).sort((a, b) => train.path(b).length - train.path(a).length)[0];
  // With several things to work for, the one behind the most gears.
  return far(design.parts.filter(isLoad).map((p) => p.arborId)) ?? far([...train.nodes.keys()]) ?? null;
}

/** The longest way of the power through a design, from arbor to arbor. Empty while nothing turns. */
export function spineOf(design: Design, train: Train): Stop[] {
  const goal = goalOf(design, train);
  if (!goal || !train.root) return [];
  const stops: Stop[] = [];
  let last: Node | null = null;
  for (const node of train.path(goal)) {
    const before = stops.at(-1);
    const turns = last && last.ratio !== 0 ? Math.abs(node.ratio / last.ratio) : null;
    // A gear that runs loose on an arbor, and that arbor, are one stop.
    if (before && before.arbor.id === node.arbor.id) before.body = node.id;
    else
      stops.push({
        ...{ body: node.id, arbor: node.arbor, link: node.drivenBy },
        slower: turns && !train.dependsOnLoad(node.id) ? 1 / turns : null,
      });
    last = node;
  }
  return stops;
}

/** Fewer stops, for a narrow place. The first and the last one stay, and so do those that change the most. */
export function shortened(stops: Stop[], most: number): Stop[] {
  if (stops.length <= most) return stops;
  const change = (s: Stop) => Math.abs(Math.log(s.slower ?? 1));
  const kept = new Set(
    [...stops.slice(1, -1)].sort((a, b) => change(b) - change(a)).slice(0, Math.max(0, most - 2)),
  );
  const list: Stop[] = [];
  let slower = 1;
  for (const [i, s] of stops.entries()) {
    slower *= s.slower ?? 1;
    if (i > 0 && i < stops.length - 1 && !kept.has(s)) continue;
    list.push({ ...s, slower: i === 0 ? null : slower });
    slower = 1;
  }
  return list;
}

/** Where a body stands between the fastest one, 0, and the slowest, 1. Null for what nothing turns. */
export function levelsOf(design: Design, train: Train): (body: string) => number | null {
  const depth = (body: string) => {
    const ratio = train.nodes.has(body) ? Math.abs(train.ratio(body)) : 0;
    return ratio > 0 ? -Math.log(ratio) : null;
  };
  const all = [...design.arbors.map((a) => a.id), ...design.parts.map(bodyOf)]
    .map(depth)
    .filter((d) => d !== null);
  const low = Math.min(...all);
  const span = Math.max(...all) - low;
  return (body) => {
    const own = depth(body);
    if (own === null) return null;
    return span < 1e-9 ? 0 : (own - low) / span;
  };
}

/** The parts in the order in which the power reaches them. What nothing turns comes last. */
export function partsInOrder(design: Design, train: Train): Part[] {
  const rank = (p: Part) => {
    const body = bodyOf(p);
    const far = train.nodes.has(body) && train.ratio(body) !== 0 ? train.path(body).length : 1e6;
    const from = train.nodes.get(body)?.drivenBy;
    const driven = from && 'contact' in from.via && from.via.driven.id === p.id;
    // On one arbor: what drives it, the gear that is driven, other gears, and then the rest.
    return far * 10 + (isSource(p) ? 0 : driven ? 1 : isGear(p) ? 2 : 3);
  };
  const hidden = new Set(design.hidden);
  return design.parts
    .filter((p) => !hidden.has(p.id) && !hidden.has(p.arborId))
    .map((part, i) => ({ part, i, rank: rank(part) }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map(({ part }) => part);
}

/** The most torque that a load asks for as it was drawn, N·m. */
export const asked = (part: Part): number =>
  part.kind === 'brake' ? (part.type === 'hoist' ? hoistTorque(part) : part.torque) : 0;

/** How many times its loads a design could just turn, with its sources as strong as they get. */
export function headroom(design: Design, train: Train): number | null {
  const loads = design.parts
    .filter((p) => isLoad(p) && train.nodes.has(p.arborId) && train.ratio(p.arborId) !== 0 && asked(p) > 0)
    .map((p) => ({ arborId: p.arborId, torque: asked(p) }));
  const [first] = loads;
  const home = first && train.mechanism(first.arborId);
  if (!first || !home || home.sources.length === 0) return null;
  const needed = train.torques(loads.filter((l) => train.mechanism(l.arborId) === home)).get(home.root.id);
  const given = home.sources.reduce(
    (sum, s) => sum + (specOf(s).source?.(s).torque ?? 0) * Math.abs(train.ratio(s.arborId)),
    0,
  );
  return needed ? given / Math.abs(needed) : null;
}

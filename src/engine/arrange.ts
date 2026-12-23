import { Drivetrain, type Mesh } from './drivetrain';
import { MAX_LAYER, place, snap } from './edit';
import { tipRadius } from './gear';
import { CLEARANCE, ringOuterRadius, shaftRadius } from './layout';
import type { GearSpec, Machine } from './machine';
import { centreDistance } from './meshing';

/** Half-finished layouts kept at each step. More finds tighter layouts and takes longer. */
const BEAM = 36;
const OVERLAP = 1000;
const ANGLES = 24;

interface Disc {
  partId: string;
  shaftId: string;
  x: number;
  y: number;
  layer: number;
  radius: number;
}
interface Axis {
  id: string;
  x: number;
  y: number;
  from: number;
  to: number;
  radius: number;
}
interface Layout {
  at: Map<string, { x: number; y: number }>;
  /** Layer of each group of meshing gears. */
  layers: Map<number, number>;
  discs: Disc[];
  axes: Axis[];
  faults: number;
  cost: number;
}

/**
 * Lays the gears out afresh so that nothing collides. What meshes keeps meshing: shafts swing around the
 * ones that drive them, and meshing groups move between layers. Stays close to the old layout if it can.
 * With `apart`, only the meshes that carry the drive are kept, for gears that got into each other's layer.
 */
export function arrange(machine: Machine, apart = false): Machine {
  const train = new Drivetrain(machine);
  const { clock } = machine;
  // Gears that share a mesh have to share a layer.
  const group = new Map(machine.gears.map((g, i) => [g.id, i]));
  const carrying = train.shafts.flatMap((s) =>
    s.drivenBy && 'mesh' in s.drivenBy.via ? [s.drivenBy.via.mesh] : [],
  );
  for (const { driver, driven } of apart ? carrying : train.meshes) {
    const [a, b] = [group.get(driver.id), group.get(driven.id)];
    for (const [id, n] of group) if (n === b) group.set(id, a as number);
  }
  const groupOf = (g: GearSpec) => group.get(g.id) as number;
  // Planetary stages sit between two shafts in line, so their layers cannot be shuffled.
  const fixed = machine.planetaries.length > 0;
  // The hands and what drives them are placed afterwards, in front of everything else.
  const working = (g: GearSpec) => !g.motion;

  let beam: Layout[] = [{ at: new Map(), layers: new Map(), discs: [], axes: [], faults: 0, cost: 0 }];
  const drivenFirst = [...train.shafts].sort((a, b) => depth(train, a.spec.id) - depth(train, b.spec.id));
  for (const node of drivenFirst) {
    const { id } = node.spec;
    const gears = node.gears.filter(working);
    if (node.gears.length > 0 && gears.length === 0) continue;
    const stages = machine.planetaries.filter((p) => p.sunShaftId === id);
    const own = [...new Set(gears.map(groupOf))];
    const link = node.drivenBy;
    const mesh: Mesh | null = link && 'mesh' in link.via ? link.via.mesh : null;
    const next: Layout[] = [];
    for (const layout of beam) {
      const from = link && layout.at.get(link.from.spec.id);
      const spots: { x: number; y: number; cost: number }[] = [];
      if (from && mesh) {
        const distance = centreDistance(mesh.driver, mesh.driven);
        for (let i = 0; i < ANGLES; i++) {
          const turn = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((2 * Math.PI) / ANGLES);
          const a = mesh.direction + turn;
          spots.push({
            x: from.x + distance * Math.cos(a),
            y: from.y + distance * Math.sin(a),
            cost: Math.abs(turn) * 4,
          });
        }
      } else spots.push({ ...(from ?? node.spec), cost: 0 });

      for (const layers of layerChoices(layout, own, gears, groupOf, fixed)) {
        const taken = gears.map((g) => layers.get(groupOf(g)) as number);
        if (new Set(taken).size < taken.length) continue;
        const shown = clock && Object.values(clock.hands).includes(id);
        const axis = {
          id,
          radius: shaftRadius(machine, id),
          from: clock ? Math.min(...taken, 99) : Number.NEGATIVE_INFINITY,
          to: clock && !shown ? Math.max(...taken, 0) : Number.POSITIVE_INFINITY,
        };
        if (fixed) {
          for (const p of machine.planetaries) {
            if (p.sunShaftId === id) axis.to = Math.min(axis.to, p.layer);
            if (p.carrierShaftId === id) axis.from = Math.max(axis.from, p.layer);
          }
        }
        const height = taken.reduce((sum, l) => sum + l * 5, 0);
        const moved = gears.filter((g, i) => g.layer !== taken[i]).length * 3;
        for (const { x, y, cost } of spots) {
          const discs: Disc[] = [
            ...gears.map((g, i) => ({
              partId: g.id,
              shaftId: id,
              x,
              y,
              layer: taken[i] as number,
              radius: tipRadius(g),
            })),
            ...stages.map((p) => ({
              partId: p.id,
              shaftId: id,
              x,
              y,
              layer: p.layer,
              radius: ringOuterRadius(p),
            })),
          ];
          const faults = collisions(layout, discs, { ...axis, x, y }, mesh);
          const all = [...layout.discs, ...discs];
          next.push({
            at: new Map(layout.at).set(id, { x, y }),
            layers,
            discs: all,
            axes: [...layout.axes, { ...axis, x, y }],
            faults: layout.faults + faults,
            cost: layout.cost + faults * OVERLAP + cost + height + moved,
          });
        }
      }
    }
    // Spread counts only when ranking, or early choices would be paid for again at every step.
    beam = next
      .map((layout) => ({
        layout,
        rank: layout.cost + spread(layout.discs, clock && layout.at.get(clock.hands.minute)) * 0.35,
      }))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, BEAM)
      .map((r) => r.layout);
  }

  const best = beam[0];
  if (!best) return machine;
  const gears = machine.gears.map((g) => ({ ...g, layer: best.layers.get(groupOf(g)) ?? g.layer }));
  return place({ ...machine, gears }, best.at);
}

function depth(train: Drivetrain, id: string): number {
  let steps = 0;
  for (let link = train.shaft(id).drivenBy; link; link = link.from.drivenBy) steps++;
  // Loose shafts come last, when it is known where there is room.
  return train.shaft(id).ratio === 0 ? 1000 : steps;
}

/** Every way to give the new groups on a shaft a layer. */
function layerChoices(
  layout: Layout,
  groups: number[],
  gears: GearSpec[],
  groupOf: (g: GearSpec) => number,
  fixed: boolean,
): Map<number, number>[] {
  let choices = [layout.layers];
  const highest = Math.max(-1, ...layout.layers.values());
  for (const g of groups) {
    if (layout.layers.has(g)) continue;
    const now = gears.find((o) => groupOf(o) === g)?.layer ?? 0;
    const options = fixed ? [now] : Array.from({ length: Math.min(MAX_LAYER, highest + 2) + 1 }, (_, i) => i);
    choices = choices.flatMap((c) => options.map((layer) => new Map(c).set(g, layer)));
  }
  return choices;
}

function collisions(layout: Layout, discs: Disc[], axis: Axis, mesh: Mesh | null): number {
  let faults = 0;
  for (const d of discs) {
    for (const o of layout.discs) {
      if (o.layer !== d.layer) continue;
      if (d.partId === mesh?.driven.id && o.partId === mesh.driver.id) continue;
      if (Math.hypot(o.x - d.x, o.y - d.y) < o.radius + d.radius + CLEARANCE) faults++;
    }
    for (const a of layout.axes) if (hits(a, d)) faults++;
  }
  for (const o of layout.discs) if (hits(axis, o)) faults++;
  return faults;
}

const hits = (a: Axis, d: Disc) =>
  a.id !== d.shaftId &&
  d.layer >= a.from &&
  d.layer <= a.to &&
  Math.hypot(a.x - d.x, a.y - d.y) < d.radius + a.radius + CLEARANCE &&
  Math.hypot(a.x - d.x, a.y - d.y) > 0.01;

function spread(discs: Disc[], middle: { x: number; y: number } | null | undefined): number {
  // A clock is as large as its furthest part from the hands.
  if (middle)
    return 2 * Math.max(0, ...discs.map((d) => Math.hypot(d.x - middle.x, d.y - middle.y) + d.radius));
  const left = Math.min(...discs.map((d) => d.x - d.radius));
  const right = Math.max(...discs.map((d) => d.x + d.radius));
  const low = Math.min(...discs.map((d) => d.y - d.radius));
  const high = Math.max(...discs.map((d) => d.y + d.radius));
  return discs.length > 0 ? Math.hypot(right - left, high - low) : 0;
}

/** Closes small gaps between gears that were meant to mesh. */
export function closeGaps(machine: Machine): Machine {
  let now = machine;
  for (const { id } of machine.shafts) {
    const train = new Drivetrain(now);
    if (train.shaft(id).ratio !== 0) continue;
    const { x, y } = train.shaft(id).spec;
    const group = train.downstream(id);
    const spot = snap(now, id, group, x, y, 14);
    if (spot.partners.length > 0) now = place(now, new Map([[id, { x: spot.x, y: spot.y }]]));
  }
  return now;
}

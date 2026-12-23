import { Drivetrain } from './drivetrain';
import { STANDARD_PRESSURE_ANGLE, tipRadius } from './gear';
import { CLEARANCE, type Disc, discsOf, ringOuterRadius, shaftRadius, shaftSpan } from './layout';
import type { GearFinish, GearSpec, Machine, PlanetarySpec, ShaftSpec } from './machine';
import { centreDistance } from './meshing';

/**
 * Every way to change a machine. Each function returns a new machine and leaves the old one alone,
 * which is what makes undo simple.
 */

export const MODULES = [0.5, 0.8, 1, 1.25, 1.5, 2, 2.5, 3, 4];
export const TEETH = { min: 8, max: 200 };
export const MAX_LAYER = 9;
const DEFAULT_TEETH = 20;

export const nextId = (machine: Machine, prefix: string) => {
  const taken = new Set([...machine.shafts, ...machine.gears, ...machine.planetaries].map((p) => p.id));
  let n = 1;
  while (taken.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
};

/** The next free number, whatever has been removed or renamed. */
export function nextLabel(machine: Machine): string {
  const taken = machine.gears.map((g) => Number(/^Gear (\d+)$/.exec(g.label)?.[1] ?? 0));
  const named = machine.gears.filter((g) => !g.motion).length;
  return `Gear ${Math.max(named, ...taken) + 1}`;
}

export const shaftOf = (machine: Machine, id: string) => machine.shafts.find((s) => s.id === id) as ShaftSpec;

export const place = (machine: Machine, moved: Map<string, { x: number; y: number }>): Machine => ({
  ...machine,
  shafts: machine.shafts.map((s) => ({ ...s, ...moved.get(s.id) })),
});

/**
 * Rebuilds positions after tooth counts or sizes change. Shafts keep their direction from the
 * shaft that drives them and slide to the new meshing distance, taking what they drive along.
 */
function relayout(before: Drivetrain, after: Machine, directions = new Map<string, number>()): Machine {
  const gears = new Map(after.gears.map((g) => [g.id, g]));
  const moved = new Map<string, { x: number; y: number }>();
  const settle = (node: (typeof before.shafts)[number]): { x: number; y: number } => {
    const known = moved.get(node.spec.id);
    if (known) return known;
    const link = node.drivenBy;
    let at = { x: node.spec.x, y: node.spec.y };
    if (link) {
      const from = settle(link.from);
      if ('planetary' in link.via) at = { ...from };
      else {
        const { mesh } = link.via;
        const driver = gears.get(mesh.driver.id) ?? mesh.driver;
        const driven = gears.get(mesh.driven.id) ?? mesh.driven;
        const direction = directions.get(node.spec.id) ?? mesh.direction;
        const distance = centreDistance(driver, driven);
        at = { x: from.x + distance * Math.cos(direction), y: from.y + distance * Math.sin(direction) };
      }
    }
    moved.set(node.spec.id, at);
    return at;
  };
  for (const node of before.shafts) settle(node);
  return recentre(before.machine, place(after, moved));
}

/** Keeps the hands of a clock in the middle of the dial, and the balance beside its escape wheel. */
function recentre(before: Machine, after: Machine): Machine {
  const { clock } = after;
  if (!clock) return after;
  const drift = (id: string) => {
    const [a, b] = [shaftOf(before, id), shaftOf(after, id)];
    return { x: b.x - a.x, y: b.y - a.y };
  };
  const middle = drift(clock.hands.minute);
  const escapement = drift(after.brake.shaftId);
  const { oscillator } = clock;
  return {
    ...after,
    shafts: after.shafts.map((s) => ({ ...s, x: s.x - middle.x, y: s.y - middle.y })),
    clock: {
      ...clock,
      oscillator:
        oscillator.type === 'balance'
          ? {
              ...oscillator,
              x: oscillator.x + escapement.x - middle.x,
              y: oscillator.y + escapement.y - middle.y,
            }
          : oscillator,
    },
  };
}

export function updateGear(machine: Machine, id: string, patch: Partial<GearSpec>): Machine {
  const train = new Drivetrain(machine);
  // Tooth size and layer belong to a whole meshing group, or its gears would no longer fit.
  const group = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const { driver, driven } of train.meshes) {
      if (group.has(driver.id) !== group.has(driven.id)) {
        group.add(driver.id).add(driven.id);
        grew = true;
      }
    }
  }
  const shared: Partial<GearSpec> = {};
  if (patch.module !== undefined) shared.module = patch.module;
  if (patch.layer !== undefined) shared.layer = patch.layer;
  const gears = machine.gears.map((g) =>
    g.id === id ? { ...g, ...patch } : group.has(g.id) ? { ...g, ...shared } : g,
  );
  return relayout(train, { ...machine, gears });
}

export function updatePlanetary(machine: Machine, id: string, patch: Partial<PlanetarySpec>): Machine {
  return { ...machine, planetaries: machine.planetaries.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}

/** Direction from the driving shaft to this one in degrees, or null when no gear drives it. */
export function directionOf(train: Drivetrain, shaftId: string): number | null {
  const via = train.shaft(shaftId).drivenBy?.via;
  if (!via || !('mesh' in via)) return null;
  return ((via.mesh.direction * 180) / Math.PI + 360) % 360;
}

/** Swings a shaft around the one that drives it, without losing mesh. */
export function setDirection(machine: Machine, shaftId: string, degrees: number): Machine {
  const directions = new Map([[shaftId, (degrees * Math.PI) / 180]]);
  return relayout(new Drivetrain(machine), machine, directions);
}

/** Shafts on the same axis, joined by planetary stages. They can only move together. */
export function coaxial(machine: Machine, shaftId: string): Set<string> {
  const group = new Set([shaftId]);
  for (let size = 0; size !== group.size; ) {
    size = group.size;
    for (const p of machine.planetaries) {
      if (group.has(p.sunShaftId) || group.has(p.carrierShaftId))
        group.add(p.sunShaftId).add(p.carrierShaftId);
    }
  }
  return group;
}

/** Shafts that follow when one is dragged: its axis, and everything driven from it. */
export function dragGroup(machine: Machine, shaftId: string): Set<string> {
  const train = new Drivetrain(machine);
  const group = new Set<string>();
  for (const id of coaxial(machine, shaftId)) for (const d of train.downstream(id)) group.add(d);
  return group;
}

/**
 * Pulls a dragged shaft to the nearest spot where its gears mesh with gears that stay put.
 * With two partners in range it takes the spot where both mesh.
 */
export function snap(
  machine: Machine,
  shaftId: string,
  group: Set<string>,
  x: number,
  y: number,
  reach: number,
): { x: number; y: number; partners: string[] } {
  const axis = coaxial(machine, shaftId);
  const own = machine.gears.filter((g) => axis.has(g.shaftId));
  const circles = machine.gears
    .filter((g) => !group.has(g.shaftId))
    .flatMap((g) => {
      const mate = own.find((o) => o.layer === g.layer && o.module === g.module);
      const s = shaftOf(machine, g.shaftId);
      return mate ? [{ x: s.x, y: s.y, r: centreDistance(mate, g), id: g.id }] : [];
    })
    .map((c) => ({ ...c, gap: Math.hypot(x - c.x, y - c.y) - c.r }))
    // Overlapping teeth are never wanted, so a gear pushed into another rolls around it for longer.
    .filter((c) => c.gap < reach && c.gap > -3 * reach)
    .sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap));

  const [a, b] = circles;
  if (!a) return { x, y, partners: [] };
  if (b) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const along = (d * d + a.r * a.r - b.r * b.r) / (2 * d);
    const h2 = a.r * a.r - along * along;
    if (d > 0 && h2 >= 0) {
      const ux = (b.x - a.x) / d;
      const uy = (b.y - a.y) / d;
      const spots = [1, -1].map((side) => ({
        x: a.x + ux * along - uy * Math.sqrt(h2) * side,
        y: a.y + uy * along + ux * Math.sqrt(h2) * side,
      }));
      const best = spots.sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0];
      if (best && Math.hypot(best.x - x, best.y - y) < reach * 1.5)
        return { ...best, partners: [a.id, b.id] };
    }
  }
  const angle = Math.atan2(y - a.y, x - a.x);
  return { x: a.x + a.r * Math.cos(angle), y: a.y + a.r * Math.sin(angle), partners: [a.id] };
}

export function moveShafts(machine: Machine, ids: Set<string>, dx: number, dy: number): Machine {
  const moved = new Map(
    machine.shafts.filter((s) => ids.has(s.id)).map((s) => [s.id, { x: s.x + dx, y: s.y + dy }]),
  );
  return place(machine, moved);
}

/** Room left around a new disc: negative when it would hit another part. */
export function roomFor(machine: Machine, disc: Omit<Disc, 'partId'>, mates: string[]): number {
  let room = Number.POSITIVE_INFINITY;
  for (const d of discsOf(machine)) {
    if (d.layer !== disc.layer || d.shaftId === disc.shaftId || mates.includes(d.partId)) continue;
    room = Math.min(room, Math.hypot(d.x - disc.x, d.y - disc.y) - d.radius - disc.radius);
  }
  const axis = coaxial(machine, disc.shaftId);
  for (const s of machine.shafts) {
    const span = shaftSpan(machine, s.id);
    if (axis.has(s.id) || disc.layer < span.from || disc.layer > span.to) continue;
    const gap = Math.hypot(s.x - disc.x, s.y - disc.y) - disc.radius - shaftRadius(machine, s.id);
    room = Math.min(room, gap);
  }
  return room - CLEARANCE;
}

/** Room around a new shaft that runs through every layer. */
function roomForShaft(machine: Machine, x: number, y: number, mate: string): number {
  const gaps = discsOf(machine).map((d) =>
    d.partId === mate ? Number.POSITIVE_INFINITY : Math.hypot(d.x - x, d.y - y) - d.radius - 5,
  );
  return Math.min(...gaps, Number.POSITIVE_INFINITY) - CLEARANCE;
}

const followOutput = (machine: Machine, from: string, to: string): Machine =>
  machine.brake.shaftId === from ? { ...machine, brake: { ...machine.brake, shaftId: to } } : machine;

/** Small gears wear the most, so they are steel. */
export const finishFor = (teeth: number): GearFinish => (teeth <= 25 ? 'steel' : 'bronze');

/** Sizes tried for a new gear. Beside a large wheel only a large gear keeps its shaft clear of the rim. */
const NEW_GEAR_TEETH = [40, 50, 60, 75, 90, 120, 150, 200];

/**
 * Adds a gear on a new shaft, meshing with an existing gear. It carries on in the direction the train
 * is heading if that is free, else it takes the widest gap. Without a tooth count, the smallest gear that
 * fits is used.
 */
export function addMeshingGear(
  machine: Machine,
  gearId: string,
  teeth?: number,
): { machine: Machine; id: string } {
  const mate = machine.gears.find((g) => g.id === gearId) as GearSpec;
  const from = shaftOf(machine, mate.shaftId);
  const shaftId = nextId(machine, 's');
  const id = nextId(machine, 'g');
  const incoming = directionOf(new Drivetrain(machine), mate.shaftId) ?? 0;
  const label = nextLabel(machine);

  const options = (teeth ? [teeth] : NEW_GEAR_TEETH).map((count) => {
    const gear: GearSpec = {
      ...mate,
      id,
      label,
      shaftId,
      teeth: count,
      finish: finishFor(count),
      motion: undefined,
    };
    const distance = centreDistance(mate, gear);
    const spots = Array.from({ length: 48 }, (_, i) => {
      const turn = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 7.5;
      const a = ((incoming + turn) * Math.PI) / 180;
      const x = from.x + distance * Math.cos(a);
      const y = from.y + distance * Math.sin(a);
      const disc = { shaftId, x, y, layer: mate.layer, radius: tipRadius(gear) };
      const room = Math.min(roomFor(machine, disc, [gearId]), roomForShaft(machine, x, y, gearId));
      return { gear, x, y, room };
    });
    return spots.find((s) => s.room > 0) ?? spots.reduce((a, b) => (b.room > a.room ? b : a));
  });
  const { gear, x, y } =
    options.find((o) => o.room > 0) ?? options.reduce((a, b) => (b.room > a.room ? b : a));
  const added = {
    ...machine,
    shafts: [...machine.shafts, { id: shaftId, x, y }],
    gears: [...machine.gears, gear],
  };
  return { machine: followOutput(added, mate.shaftId, shaftId), id };
}

/** First layer in a shaft's reach that is empty on it and clear of everything else. */
function freeLayer(machine: Machine, shaftId: string, radius: number, above: number): number | null {
  const { x, y } = shaftOf(machine, shaftId);
  const span = shaftSpan(machine, shaftId);
  const taken = new Set(
    discsOf(machine)
      .filter((d) => d.shaftId === shaftId)
      .map((d) => d.layer),
  );
  const upwards = Array.from({ length: MAX_LAYER - above }, (_, i) => above + 1 + i);
  const downwards = Array.from({ length: above }, (_, i) => above - 1 - i);
  for (const layer of [...upwards, ...downwards]) {
    if (taken.has(layer) || (!machine.clock && (layer <= span.from || layer >= span.to))) continue;
    if (roomFor(machine, { shaftId, x, y, layer, radius }, []) > 0) return layer;
  }
  return null;
}

const topOf = (machine: Machine, shaftId: string) =>
  Math.max(
    shaftSpan(machine, shaftId).from,
    -1,
    ...machine.gears.filter((g) => g.shaftId === shaftId).map((g) => g.layer),
  );

/** Adds a second gear to a shaft, turning a single gear into a compound one. */
export function addGearOnShaft(
  machine: Machine,
  shaftId: string,
  teeth = DEFAULT_TEETH,
): { machine: Machine; id: string } | null {
  const sample = machine.gears.find((g) => g.shaftId === shaftId && !g.motion) ?? machine.gears[0];
  const gear: GearSpec = {
    id: nextId(machine, 'g'),
    label: nextLabel(machine),
    shaftId,
    layer: 0,
    teeth,
    module: sample?.module ?? 1.5,
    pressureAngle: STANDARD_PRESSURE_ANGLE,
    width: sample?.width ?? 16,
    finish: finishFor(teeth),
  };
  const layer = freeLayer(machine, shaftId, tipRadius(gear), topOf(machine, shaftId));
  if (layer === null) return null;
  return { machine: { ...machine, gears: [...machine.gears, { ...gear, layer }] }, id: gear.id };
}

/** Adds a planetary stage at the front end of a shaft, with its carrier on a new shaft in line. */
export function addPlanetary(machine: Machine, shaftId: string): { machine: Machine; id: string } | null {
  if (shaftSpan(machine, shaftId).to !== Number.POSITIVE_INFINITY) return null;
  const id = nextId(machine, 'p');
  const carrierShaftId = nextId(machine, 's');
  const stage: PlanetarySpec = {
    id,
    label: `Planetary ${machine.planetaries.length + 1}`,
    sunShaftId: shaftId,
    carrierShaftId,
    layer: 0,
    module: 1.5,
    pressureAngle: STANDARD_PRESSURE_ANGLE,
    sunTeeth: 20,
    planetTeeth: 25,
    planets: 3,
    width: 16,
    finish: 'titanium',
  };
  const top = topOf(machine, shaftId);
  // Take the largest tooth size whose ring fits between the neighbouring shafts.
  let layer: number | null = null;
  for (const module of [1.5, 1.25, 1, 0.8, 0.5]) {
    stage.module = module;
    layer = freeLayer(machine, shaftId, ringOuterRadius(stage), top);
    if (layer !== null && layer > top) break;
    layer = null;
  }
  if (layer === null) return null;
  const { x, y } = shaftOf(machine, shaftId);
  const added = {
    ...machine,
    shafts: [...machine.shafts, { id: carrierShaftId, x, y }],
    planetaries: [...machine.planetaries, { ...stage, layer }],
  };
  return { machine: followOutput(added, shaftId, carrierShaftId), id };
}

/** Removes a gear or planetary stage, and any shaft left with nothing on it. */
/** The spring, the escapement and the hands belong to every clock. They can be moved, not taken out. */
export const canRemove = (machine: Machine, id: string): boolean =>
  machine.gears.some((g) => g.id === id && !g.motion) || machine.planetaries.some((p) => p.id === id);

export function removePart(machine: Machine, id: string): Machine {
  const gears = machine.gears.filter((g) => g.id !== id);
  const planetaries = machine.planetaries.filter((p) => p.id !== id);
  const used = new Set([
    machine.motor.shaftId,
    ...gears.map((g) => g.shaftId),
    ...planetaries.flatMap((p) => [p.sunShaftId, p.carrierShaftId]),
  ]);
  let { brake } = machine;
  if (!used.has(brake.shaftId)) {
    // The brake falls back to the shaft that used to drive the one that is going.
    const from = new Drivetrain(machine).shaft(brake.shaftId).drivenBy?.from.spec.id;
    brake = { ...brake, shaftId: from && used.has(from) ? from : machine.motor.shaftId };
  }
  return { ...machine, gears, planetaries, brake, shafts: machine.shafts.filter((s) => used.has(s.id)) };
}

export const attachMotor = (machine: Machine, shaftId: string): Machine => ({
  ...machine,
  motor: { ...machine.motor, shaftId },
});

export const attachBrake = (machine: Machine, shaftId: string): Machine => ({
  ...machine,
  brake: { ...machine.brake, shaftId },
});

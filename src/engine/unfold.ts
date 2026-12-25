import { lyingSpan } from './compose';
import { type Arbor, type Design, halfHeight, KITS, type Part, type Plate, reach, spanOn } from './design';
import { mainPlate, type Staff } from './frame';
import { innerTrains } from './inner';
import { plateDistance, plateReach } from './outline';
import { linksOf, specOf } from './parts';
import { type Cog, cogRadius } from './parts/inner';
import type { Train } from './train';

/** One upright arbor in the section, with its place from left to right. */
export interface Column {
  staff: Staff;
  x: number;
  parts: Part[];
  /** Wheels inside of parts that turn on this axis. */
  inner: { partId: string; cog: Cog }[];
  /** It is only a pin for such wheels, not an arbor of the design. */
  pin?: boolean;
}

/** An arbor that lies flat, seen from the side: `turn` is its direction in the section, degrees. */
export interface Beam {
  arbor: Arbor;
  x: number;
  turn: number;
  from: number;
  to: number;
  parts: Part[];
}

export interface Unfolded {
  columns: Column[];
  beams: Beam[];
  /** Runs of each plate that the section cuts through. */
  bands: { plate: Plate; from: number; to: number; holes: { x: number; staff: Staff }[] }[];
  left: number;
  right: number;
}

/**
 * The section that watchmakers draw: a cut that follows the train from arbor to arbor, laid out flat. Gears
 * in mesh stand side by side and touch, so every height can be read at once. With `straight`, the arbors
 * keep the place they have from left to right.
 */
export function unfold(design: Design, train: Train, arbors: Staff[], straight: boolean): Unfolded {
  const kit = KITS[design.kind];
  const { pins, cogsOn } = innerStaffs(design, arbors);
  const staffs = [...arbors, ...pins];
  // A part between two arbors is cut at both.
  const onArbor = (id: string) =>
    design.parts.filter((p) => p.arborId === id || (specOf(p).beside && linksOf(p).includes(id)));
  const partsFor = (s: Staff) => {
    const [owner, role] = s.id.split('/');
    if (pins.includes(s)) return [];
    if (!role) return onArbor(s.id);
    return design.parts.filter((p) => p.id === owner);
  };
  const spots = new Map<string, number>();
  const wide = (s: Staff) =>
    Math.max(
      kit.arbor * 2,
      ...partsFor(s)
        .filter((p) => p.kind !== 'hand')
        .map((p) => widthOf(p, s)),
      ...cogsOn(s).map((c) => cogRadius(c.cog)),
    );
  const byId = new Map(staffs.map((s) => [s.id, s]));
  if (straight) for (const s of staffs) spots.set(s.id, s.x);
  else {
    let edge = 0;
    const same = (s: Staff) => staffs.find((o) => spots.has(o.id) && Math.hypot(o.x - s.x, o.y - s.y) < 1e-6);
    const put = (s: Staff, x: number) => {
      const twin = same(s);
      const at = twin ? (spots.get(twin.id) as number) : x;
      spots.set(s.id, at);
      edge = Math.max(edge, at + wide(s));
    };
    // The longest way through the train comes first.
    const ends = [...train.nodes.values()]
      .filter((n) => byId.has(n.arbor.id) && n.ratio !== 0)
      .map((n) => n.id);
    const regulated = design.parts.find((p) => p.kind === 'escapement');
    const goal =
      (regulated && ends.includes(regulated.arborId) ? regulated.arborId : undefined) ??
      ends.sort((a, b) => train.path(b).length - train.path(a).length)[0];
    let x = 0;
    let before: Staff | null = null;
    for (const node of goal ? train.path(goal) : []) {
      const staff = byId.get(node.arbor.id);
      if (!staff) continue;
      if (before) x += Math.hypot(staff.x - before.x, staff.y - before.y);
      put(staff, x);
      before = staff;
    }
    if (regulated && before?.id === regulated.arborId)
      for (const role of ['lever', 'balance']) {
        const staff = byId.get(`${regulated.id}/${role}`);
        if (!staff || !before) continue;
        x += Math.hypot(staff.x - before.x, staff.y - before.y);
        put(staff, x);
        before = staff;
      }
    let last: Staff | null = null;
    for (const s of staffs) {
      if (spots.has(s.id)) continue;
      // Wheels inside of one part stand as far apart as they are, so that their teeth touch.
      const from: number | undefined =
        last && last.owner === s.owner && pins.includes(s) ? spots.get(last.id) : undefined;
      const beside = last && from !== undefined ? from + Math.hypot(s.x - last.x, s.y - last.y) : 0;
      put(s, spots.size === 0 ? 0 : beside || edge + kit.extent * 0.03 + wide(s));
      last = pins.includes(s) ? s : null;
    }
  }
  const columns = staffs
    .map((staff): Column => {
      const own = { staff, x: spots.get(staff.id) ?? 0, parts: partsFor(staff), inner: cogsOn(staff) };
      return pins.includes(staff) ? { ...own, pin: true } : own;
    })
    .sort((a, b) => a.x - b.x);
  const pad = kit.extent * 0.05;
  const base = mainPlate(design);
  let left = Math.min(...columns.map((c) => c.x - wide(c.staff))) - pad;
  let right = Math.max(...columns.map((c) => c.x + wide(c.staff))) + pad;
  if (columns.length === 0 || straight) {
    const r = base ? plateReach(base) : kit.extent / 2;
    left = Math.min(left, (base?.x ?? 0) - r);
    right = Math.max(right, (base?.x ?? 0) + r);
  }
  const end = right;
  const beams = design.arbors
    .filter((a) => a.lying)
    .map((arbor): Beam => {
      const { from, to } = lyingSpan(design, arbor);
      const parts = onArbor(arbor.id);
      if (straight) return { arbor, x: arbor.x, turn: arbor.lying?.angle ?? 0, from, to, parts };
      // Laid out one after the other, each at its full length.
      const [low, high] = [
        Math.min(from, ...parts.map((p) => spanOn(p, arbor.id).low)),
        Math.max(to, ...parts.map((p) => spanOn(p, arbor.id).high)),
      ];
      const x = right + pad - low;
      right = x + high + pad;
      return { arbor, x, turn: 0, from, to, parts };
    });
  const bands: Unfolded['bands'] = [];
  for (const plate of design.plates) {
    const broad = plate.shape.type !== 'bridge';
    const holes = columns
      .filter((c) => c.staff.bearings.some((b) => b.id === plate.id))
      .map((c) => ({ x: c.x, staff: c.staff }));
    if (straight || columns.length === 0) {
      const r = plateReach(plate);
      const span =
        plate.shape.type === 'bridge'
          ? {
              from: plate.x + Math.min(...plate.shape.points.map((p) => p.x)) - plate.shape.radius,
              to: plate.x + Math.max(...plate.shape.points.map((p) => p.x)) + plate.shape.radius,
            }
          : plate.shape.type === 'rect'
            ? { from: plate.x - plate.shape.width / 2, to: plate.x + plate.shape.width / 2 }
            : { from: plate.x - r, to: plate.x + r };
      bands.push({ plate, ...span, holes });
      continue;
    }
    // Between two arbors that a plate covers, the cut stays inside it.
    const inside = columns.map((c) => plateDistance(plate, c.staff) < 0);
    const margin = plate.shape.type === 'bridge' ? plate.shape.radius * 1.3 : 0;
    for (let i = 0; i < columns.length; i++) {
      if (!inside[i]) continue;
      let j = i;
      while (inside[j + 1]) j++;
      const [first, last] = [columns[i] as Column, columns[j] as Column];
      const gapLeft = i === 0 ? left : (first.x + (columns[i - 1] as Column).x) / 2;
      const gapRight = j === columns.length - 1 ? end : (last.x + (columns[j + 1] as Column).x) / 2;
      const from = broad ? gapLeft : Math.max(first.x - margin, i === 0 ? left : gapLeft);
      const to = broad ? gapRight : Math.min(last.x + margin, j === columns.length - 1 ? end : gapRight);
      bands.push({ plate, from, to, holes: holes.filter((h) => h.x >= from && h.x <= to) });
      i = j;
    }
  }
  return { columns, beams, bands, left, right };
}

/** The pins inside of parts as further arbors, and which of the wheels there turn on each. */
function innerStaffs(design: Design, arbors: Staff[]) {
  const trains = [...innerTrains(design)];
  const pins = trains.flatMap(([id, train]) =>
    train.pins.map(
      ({ name, label, x, y, radius, low, high }): Staff => ({
        ...{ id: `${id}/${name}`, name: label, owner: id, x, y, diameter: radius * 2, low, high },
        ...{ from: low, to: high, hold: 'post', empty: false, bearings: [] },
      }),
    ),
  );
  const cogs = trains.flatMap(([partId, train]) =>
    train.cogs.map((cog) => {
      const here = (s: Staff) => Math.hypot(s.x - cog.x, s.y - cog.y) < 1e-6;
      return { partId, cog, on: pins.find((s) => s.owner === partId && here(s)) ?? arbors.find(here) };
    }),
  );
  return { pins, cogsOn: (s: Staff) => cogs.filter((c) => c.on === s) };
}

/** How far a part reaches to each side of an axis in the section. */
export function widthOf(part: Part, staff: Staff): number {
  if (part.kind === 'escapement') {
    if (staff.id.endsWith('/lever')) return part.radius * 0.6;
    if (staff.id.endsWith('/balance')) return part.balanceRadius;
  }
  if (part.arborId !== staff.id) {
    const [own] = specOf(part).others?.(part) ?? [];
    if (own?.arborId === staff.id) return own.radius;
  }
  return reach(part);
}

export const heightsOf = (part: Part) => ({
  low: part.at - halfHeight(part),
  high: part.at + halfHeight(part),
});

import { boardOutline, standOf } from '../base';
import { caseOf, shapesOf } from '../case';
import { lyingSpan } from '../compose';
import {
  BASE,
  CASE,
  type Design,
  GEAR_TYPES,
  type GearPart,
  MATERIALS,
  type MaterialId,
  outerRadius,
  type Part,
  type Plate,
  ringOfPlanetary,
  wormRadius,
} from '../design';
import { escapeWheelOutline } from '../escapement';
import { boreOf } from '../face';
import { mainPlate, type Staff, staffsOf } from '../frame';
import { pitchRadius, STANDARD_PRESSURE_ANGLE } from '../gear';
import { innerTrains } from '../inner';
import { isOpen, outlineOf } from '../openframe';
import { specOf } from '../parts';
import { gearOf } from '../parts/inner';
import { escapementSpec } from '../regulator';
import { usualSteel } from '../strong/bearing';
import { metalsOf } from '../strong/sets';
import { areaOf, volumeOf } from './body';
import { holesOf, planetPin } from './plan';

/** A line of the parts list. Equal parts share one. */
export interface Row {
  no: number;
  count: number;
  name: string;
  /** What it is, in a few words. */
  what: string;
  material: string;
  /** Main size in words: "Ø 30 × 1.2". */
  size: string;
  teeth?: number;
  module?: number;
  width?: number;
  /** Pitch and outside diameter of a gear. */
  pitch?: number;
  outside?: number;
  /** Slant of the teeth, degrees. */
  helix?: number;
  /** Of one piece, in grams. Null for what is bought in. */
  mass: number | null;
  /** A wheel inside of a part, which is not a gear of the design. */
  inner?: true;
  /** Plates, arbors and parts that this line stands for. */
  ids: string[];
}

/** A length without its unit, with no more decimals than it needs. */
export const plain = (v: number) => String(Number(v.toFixed(Math.abs(v) < 0.1 ? 3 : 2)) || 0);

type Item = Omit<Row, 'no' | 'count' | 'ids'> & { id: string; key?: string };

const steel = MATERIALS.steel;
/** mm³ and kg/m³ to grams. */
const grams = (volume: number, density: number) => volume * density * 1e-6;

/** Everything that the design is made of, plates first, with equal parts counted together. */
export function partsList(design: Design): Row[] {
  const staffs = staffsOf(design);
  const items: Item[] = [
    ...design.plates.map((p) => plateItem(design, p, staffs)),
    ...caseItems(design),
    ...baseItems(design),
    ...design.arbors.map((a): Item => {
      const staff = staffs.find((s) => s.id === a.id);
      const span = a.lying ? lyingSpan(design, a) : { from: staff?.from ?? 0, to: staff?.to ?? 0 };
      const long = span.to - span.from;
      const rod = MATERIALS[a.material ?? usualSteel(design.kind)];
      const [d, host] = [a.diameter, a.on ? design.arbors.find((o) => o.id === a.on) : undefined];
      const hole = host ? (host.diameter / 2) ** 2 : 0;
      return {
        ...{ id: a.id, name: a.name, what: host ? 'Pipe' : 'Arbor', material: rod.name },
        size: `Ø ${plain(d)}${host ? ` / ${plain(host.diameter)}` : ''} × ${plain(long)}`,
        mass: grams(Math.PI * Math.max(0, (d / 2) ** 2 - hole) * long, rod.density),
      };
    }),
    ...design.parts.flatMap((p) => partItems(design, p)),
    ...[...innerTrains(design)].flatMap(([id, train]) =>
      train.cogs.map(
        (c): Item => ({ ...gearItem({ ...gearOf(c), id, name: c.label }, c.bore), inner: true }),
      ),
    ),
  ];
  const rows = new Map<string, Row & { names: Set<string> }>();
  for (const { id, key, ...item } of items) {
    const { name, mass: _mass, ...same } = item;
    const mark = key ?? JSON.stringify(same);
    const found = rows.get(mark);
    if (found) {
      found.count++;
      found.names.add(name);
      found.ids.push(id);
    } else rows.set(mark, { ...item, no: rows.size + 1, count: 1, ids: [id], names: new Set([name]) });
  }
  return [...rows.values()].map(({ names, ...row }) => ({ ...row, name: [...names].join(', ') }));
}

function plateItem(design: Design, p: Plate, staffs: Staff[]): Item {
  const { outer, holes } = outlineOf(design, p);
  const area =
    areaOf(outer) -
    holes.reduce((sum, h) => sum + areaOf(h), 0) -
    holesOf(p, staffs).reduce((sum, h) => sum + Math.PI * h.r ** 2, 0);
  const { shape } = p;
  const size =
    shape.type === 'round'
      ? `Ø ${plain(shape.radius * 2)} × ${plain(p.thickness)}`
      : shape.type === 'rect'
        ? `${plain(shape.width)} × ${plain(shape.height)} × ${plain(p.thickness)}`
        : `${plain(shape.radius * 2)} wide × ${plain(p.thickness)}`;
  return {
    ...{ id: p.id, key: p.id, name: p.name, size },
    what: isOpen(p)
      ? { plate: 'Open frame', bridge: 'Slim bridge', dial: 'Ring dial' }[p.role]
      : { plate: 'Plate', bridge: 'Bridge', dial: 'Dial' }[p.role],
    material: MATERIALS[p.material].name,
    mass: grams(area * p.thickness, MATERIALS[p.material].density),
  };
}

/** The case of a watch, as the one ring that it is turned from, and its strap. */
function caseItems(design: Design): Item[] {
  const shell = caseOf(design);
  if (!shell) return [];
  const { inner, outer, low, high } = shell;
  const { name, density } = MATERIALS[shell.case.material];
  const straps = shapesOf(shell, true).filter((s) => s.what === 'strap');
  return [
    {
      ...{ id: CASE, key: CASE, name: shell.case.name, what: 'Watch case', material: name },
      size: `Ø ${plain(outer * 2)} / ${plain(inner * 2)} × ${plain(high - low)}`,
      mass: grams(Math.PI * (outer ** 2 - inner ** 2) * (high - low), density),
    },
    ...straps.map(
      ({ loops }): Item => ({
        ...{ id: CASE, name: 'Strap', what: 'Half of the strap', material: 'Leather' },
        size: `${plain(2 * Math.max(...loops.flat().map(([x]) => x - shell.x)))} wide`,
        mass: null,
      }),
    ),
  ];
}

/** The slab of the base, and the legs or the board that stand on it. */
function baseItems(design: Design): Item[] {
  const stand = standOf(design);
  if (!stand) return [];
  const { base, left, right, bottom, top, back, front, legs, leg, foot, board } = stand;
  const [w, d, h] = [right - left, front - back, top - bottom];
  const { name, density } = MATERIALS[base.material];
  return [
    {
      ...{ id: BASE, key: BASE, name: base.name, what: 'Base', material: name },
      size: base.round ? `Ø ${plain(w)} × ${plain(h)}` : `${plain(w)} × ${plain(d)} × ${plain(h)}`,
      mass: grams((base.round ? Math.PI * (w / 2) ** 2 : w * d) * h, density),
    },
    ...(board
      ? [
          {
            ...{ id: BASE, name: 'Board', what: 'Board of the base', material: MATERIALS.oak.name },
            size: `${plain(board.right - board.left)} × ${plain(board.top - top)} × ${plain(board.front - board.back)}`,
            mass: grams(areaOf(boardOutline(board, top)) * (board.front - board.back), MATERIALS.oak.density),
          },
          ...board.posts.map((): Item => {
            const long = (mainPlate(design)?.z ?? 0) - board.front;
            return {
              ...{ id: BASE, name: 'Post', what: 'Post on the board', material: steel.name },
              size: `Ø ${plain(board.post * 2)} × ${plain(long)}`,
              mass: grams(Math.PI * board.post ** 2 * long, steel.density),
            };
          }),
        ]
      : []),
    ...legs.map(
      (l): Item => ({
        ...{ id: BASE, name: 'Leg', what: 'Leg of the base', material: steel.name },
        size: `Ø ${plain(leg * 2)} × ${plain(l.y - top)}`,
        mass: grams(
          Math.PI * (leg ** 2 * (l.y - top) + (foot.radius ** 2 - leg ** 2) * foot.height),
          steel.density,
        ),
      }),
    ),
  ];
}

/** Whether a gear is turned by a worm, whose axis then passes it at the right distance. */
function onWorm(design: Design, gear: GearPart): boolean {
  const own = design.arbors.find((a) => a.id === gear.arborId);
  if (!own || own.lying || (gear.type !== 'spur' && gear.type !== 'helical')) return false;
  return design.parts.some((w) => {
    if (w.kind !== 'gear' || w.type !== 'worm' || w.module !== gear.module) return false;
    const arbor = design.arbors.find((a) => a.id === w.arborId);
    if (!arbor?.lying) return false;
    const angle = (arbor.lying.angle * Math.PI) / 180;
    const across = Math.abs((own.y - arbor.y) * Math.cos(angle) - (own.x - arbor.x) * Math.sin(angle));
    return Math.abs(across - wormRadius(w) - pitchRadius(gear)) < gear.module / 2;
  });
}

function gearItem(gear: GearPart, bore: number, wormWheel = false): Item {
  const worm = gear.type === 'worm';
  const pitch = 2 * (worm ? wormRadius(gear) : pitchRadius(gear));
  const material = MATERIALS[gear.material];
  return {
    ...{ id: gear.id, name: gear.name, material: material.name },
    key: JSON.stringify({ ...gear, id: 0, name: 0, arborId: 0, at: 0, bore }),
    what: worm ? 'Worm' : wormWheel ? 'Worm wheel' : `${GEAR_TYPES[gear.type].name} gear`,
    size: `Ø ${plain(2 * outerRadius(gear))} × ${plain(gear.width)}`,
    ...{ teeth: gear.teeth, module: gear.module, width: gear.width, pitch, outside: 2 * outerRadius(gear) },
    ...(gear.type === 'helical' ? { helix: gear.helix ?? 0 } : {}),
    mass: grams(volumeOf(gear, bore), material.density),
  };
}

function partItems(design: Design, part: Part): Item[] {
  const bore = boreOf(design, part.arborId);
  const bought = (what: string, size: string): Item[] => [
    { id: part.id, name: part.name, what, material: '', size, mass: null },
  ];
  switch (part.kind) {
    case 'gear':
      return [gearItem(part, bore, onWorm(design, part))];
    case 'planetary': {
      const metals = metalsOf(part);
      const wheel = (name: string, teeth: number, material: MaterialId, ring = false) =>
        gearItem(
          {
            ...{ kind: 'gear', id: part.id, arborId: '', at: 0, spokes: 0, teeth, material },
            ...{ type: ring ? 'internal' : 'spur', module: part.module, width: part.width },
            ...{ name: `${part.name}, ${name}`, pressureAngle: STANDARD_PRESSURE_ANGLE },
          },
          name === 'planet' ? planetPin(part) : bore,
        );
      return [
        wheel('sun', part.sun, metals.sun),
        ...Array.from({ length: part.planets }, () => wheel('planet', part.planet, metals.planet)),
        wheel('ring', ringOfPlanetary(part), metals.ring, true),
      ];
    }
    case 'escapement': {
      const way = areaOf(escapeWheelOutline(escapementSpec(part), 1)) * 0.6;
      const swing = part.type === 'lever' ? 'Balance' : 'Pendulum';
      return [
        {
          ...{ id: part.id, name: part.name, what: 'Escape wheel', material: steel.name, teeth: part.teeth },
          size: `Ø ${plain(part.radius * 2)} × ${plain(part.width)}`,
          mass: grams(way * part.width, steel.density),
        },
        {
          ...{ id: part.id, name: swing, what: swing, material: MATERIALS.brass.name, mass: null },
          size:
            part.type === 'lever'
              ? `Ø ${plain(part.balanceRadius * 2)}`
              : `Length ${plain(part.pendulum)}, bob Ø ${plain(part.bob * 2)}`,
        },
      ];
    }
    default: {
      const spec = specOf(part);
      return bought(spec.label, spec.size?.(part) ?? '');
    }
  }
}

/** The list for a spreadsheet. */
export function toCsv(rows: Row[]): string {
  const cell = (v: string | number | null | undefined) => {
    let text = v === null || v === undefined ? '' : String(v);
    // A spreadsheet would run a name that looks like a formula.
    if (typeof v === 'string' && /^[=+\-@\t]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const round = (v: number | null | undefined) => (typeof v === 'number' ? Number(v.toPrecision(6)) : v);
  const head = [
    ...['No.', 'Count', 'Name', 'Kind', 'Material', 'Size (mm)', 'Teeth', 'Module (mm)', 'Width (mm)'],
    ...['Pitch diameter (mm)', 'Outside diameter (mm)', 'Slant (degrees)', 'Mass of one (g)'],
  ];
  const lines = rows.map((r) => [
    ...[r.no, r.count, r.name, r.what, r.material, r.size, r.teeth, r.module, r.width],
    ...[round(r.pitch), round(r.outside), r.helix, round(r.mass)],
  ]);
  // The mark at the start tells Excel that this is Unicode.
  return `\ufeff${[head, ...lines].map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`;
}

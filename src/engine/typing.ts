import { standOf, updateBase } from './base';
import { opened } from './build';
import { caseAs, caseOf, updateCase } from './case';
import { layArbor, stretchTo, updateArbor, updatePart, updatePlate } from './compose';
import {
  type Arbor,
  arborOf,
  BASE,
  type Base,
  CASE,
  type CaseStyle,
  type Design,
  type GearPart,
  isGear,
  KITS,
  type Part,
  type Plate,
  sameSpot,
} from './design';
import { lyingSpan } from './frame';
import { armOf, isOpen, marksOf } from './openframe';
import { fillIn, specOf } from './parts';
import type { Act } from './steps';
import { grounded } from './support';

/** The lines of the panels, by the words that stand there, and what comes of typing into one of them. */

export type Value = number | string | boolean;

/** The list of modules in the panels has no others. */
export function offered(design: Design, module: number) {
  if (!KITS[design.kind].modules.includes(module)) throw new Error(`No module ${module} in the list`);
}

const unknown = (label: string): never => {
  throw new Error(`No line "${label}"`);
};

/** Types something into a line of the panel of a part, an arbor, a plate, the base or the case. */
export function typeIn(design: Design, id: string, label: string, value: Value): Design {
  if (id === BASE) return typeInBase(design, label, value);
  if (id === CASE) return typeInCase(design, label, value);
  const arbor = design.arbors.find((a) => a.id === id);
  if (arbor) return typeInArbor(design, arbor, label, value);
  const plate = design.plates.find((p) => p.id === id);
  if (plate) return typeInPlate(design, plate, label, value);
  const part = design.parts.find((p) => p.id === id);
  if (!part) throw new Error(`Nothing has the id "${id}"`);
  return typeInPart(design, part, label, value);
}

/** The lines in the panel of an arbor. */
function typeInArbor(design: Design, arbor: Arbor, label: string, value: Value): Design {
  const { id, lying } = arbor;
  const change = (patch: Partial<Arbor>) => updateArbor(design, id, patch, true);
  switch (label) {
    case 'X':
      return change({ x: Number(value) });
    case 'Y':
      return change({ y: Number(value) });
    case 'Stands':
      return layArbor(design, id, value === 'lying');
    case 'Direction':
      return lying ? change({ lying: { ...lying, angle: Number(value) } }) : unknown(label);
    case 'Height':
      return lying ? change({ lying: { ...lying, z: Number(value) } }) : unknown(label);
    case 'Diameter':
      return change({ diameter: Number(value) });
    case 'Material':
      return change({ material: value as NonNullable<Arbor['material']> });
    case 'Held by': {
      const host = design.arbors.find((a) => a.id !== id && !a.lying && sameSpot(a, arbor));
      if (value !== 'sleeve') return change({ hold: value as Arbor['hold'] });
      return host ? change({ hold: 'sleeve', on: host.id }) : unknown(label);
    }
    case 'As long as what it carries': {
      const { from, to } = lyingSpan(design, arbor);
      return value === false ? change({ from, to }) : unknown(label);
    }
    case 'Near end':
      return stretchTo(design, id, 'from', Number(value));
    case 'Far end':
      return stretchTo(design, id, 'to', Number(value));
    default:
      return unknown(label);
  }
}

/** The lines in the panel of a base. */
function typeInBase(design: Design, label: string, value: Value): Design {
  if (label === 'Slab') return updateBase(design, { round: value === 'round' });
  if (label === 'Carried by') return updateBase(design, { board: value === 'board' });
  const keys: Record<string, keyof Base> = {
    ...{
      Width: 'width',
      Diameter: 'width',
      Depth: 'depth',
      Thickness: 'thickness',
      'Gap to the machine': 'air',
      Material: 'material',
    },
  };
  const key = keys[label];
  return key ? updateBase(design, { [key]: value }) : unknown(label);
}

/** The lines in the panel of a case. */
function typeInCase(design: Design, label: string, value: Value): Design {
  if (label === 'Made for') return caseAs(design, value as CaseStyle);
  if (label === 'Thickness') return updateCase(design, { wall: Number(value) });
  if (label === 'Material') return updateCase(design, { material: value as Base['material'] });
  return unknown(label);
}

/** The lines in the panel of a plate. */
function typeInPlate(design: Design, plate: Plate, label: string, value: Value): Design {
  if (label === 'Built as') return opened(design, plate.id, value === 'frame');
  return updatePlate(design, plate.id, inPlate(plate, label, value));
}
function inPlate({ shape, open }: Plate, label: string, value: Value): Partial<Plate> {
  const size = Number(value);
  switch (label) {
    case 'Diameter':
      return shape.type === 'round' ? { shape: { ...shape, radius: size / 2 } } : unknown(label);
    case 'Width':
      return shape.type === 'rect' ? { shape: { ...shape, width: size } } : unknown(label);
    case 'Height':
      return shape.type === 'rect' ? { shape: { ...shape, height: size } } : unknown(label);
    case 'Thickness':
      return { thickness: size };
    case 'Hours':
      return { marks: value as NonNullable<Plate['marks']> };
    case 'Width of the ring':
    case 'Width of the bars':
      return open ? { arm: size } : unknown(label);
    case 'X':
      return { x: size };
    case 'Y':
      return { y: size };
    case 'Underside at':
      return { z: size };
    case 'Material':
      return { material: value as Plate['material'] };
    default:
      return unknown(label);
  }
}

/** The lines in the panel of a part: those that every part has, and its own. */
function typeInPart(design: Design, part: Part, label: string, value: Value): Design {
  const change = (patch: Partial<Part>) => updatePart(design, part.id, patch, true);
  const lies = arborOf(design, part.arborId).lying !== undefined;
  if (label === (lies ? 'Along its arbor' : 'Height of its middle')) return change({ at: Number(value) });
  if (!isGear(part)) return fillIn(design, part.id, label, value);
  const own: Record<string, keyof GearPart> = {
    ...{ Teeth: 'teeth', Module: 'module', Width: 'width', Material: 'material', Spokes: 'spokes' },
  };
  const key = own[label];
  if (key === 'module') offered(design, Number(value));
  return key ? change({ [key]: value }) : unknown(label);
}

// ---------------------------------------------------------------- which line it was

/** What stands in the lines of the panel of something. Its place is left out: things are dragged there. */
function linesOf(design: Design, id: string): [label: string, value: Value | undefined][] {
  if (id === BASE) {
    const stand = standOf(design);
    if (!stand) return [];
    const { base, left, right, back, front, air } = stand;
    return [
      ['Slab', base.round ? 'round' : 'square'],
      ['Carried by', base.board ? 'board' : 'legs'],
      [base.round ? 'Diameter' : 'Width', base.width ?? right - left],
      ['Depth', base.round ? undefined : (base.depth ?? front - back)],
      ['Gap to the machine', air],
      ['Thickness', base.thickness],
      ['Material', base.material],
    ];
  }
  const shell = id === CASE ? caseOf(design) : null;
  if (shell) {
    const { style, material } = shell.case;
    return [
      ['Made for', style],
      ['Thickness', shell.case.wall ?? shell.outer - shell.inner],
      ['Material', material],
    ];
  }
  const arbor = design.arbors.find((a) => a.id === id);
  if (arbor) {
    const { lying, diameter, material } = arbor;
    const span = lying && lyingSpan(design, arbor);
    return [
      ['Stands', lying ? 'lying' : 'upright'],
      ['Held by', arbor.hold],
      ['Direction', lying?.angle],
      ['Height', lying?.z],
      ['Diameter', diameter],
      ['Material', material],
      ['Near end', span?.from],
      ['Far end', span?.to],
    ];
  }
  const plate = design.plates.find((p) => p.id === id);
  if (plate) {
    const { shape, thickness, material } = plate;
    const ring = plate.role === 'dial';
    return [
      ['Built as', isOpen(plate) ? 'frame' : 'plates'],
      ['Diameter', shape.type === 'round' ? shape.radius * 2 : undefined],
      ['Width', shape.type === 'rect' ? shape.width : undefined],
      ['Height', shape.type === 'rect' ? shape.height : undefined],
      [ring ? 'Width of the ring' : 'Width of the bars', isOpen(plate) ? armOf(design, plate) : undefined],
      ['Hours', ring ? marksOf(design, plate) : undefined],
      ['Thickness', thickness],
      ['Material', material],
    ];
  }
  const part = design.parts.find((p) => p.id === id);
  if (!part) return [];
  const lies = arborOf(design, part.arborId).lying !== undefined;
  const place: [string, Value] = [lies ? 'Along its arbor' : 'Height of its middle', part.at];
  if (isGear(part)) {
    const { teeth, module, width, material, spokes } = part;
    const own = { Teeth: teeth, Module: module, Width: width, Material: material, Spokes: spokes };
    return [...Object.entries(own), place];
  }
  const own = (specOf(part).fields?.(part, design) ?? []).flatMap((f): [string, Value][] =>
    'value' in f ? [[f.label, f.value]] : [],
  );
  return [...own, place];
}

const said = ({ arbors, parts, plates, base, pose, face, case: around }: Design) =>
  JSON.stringify([arbors, parts, plates, base, pose, face, around]);

/** The line that turns one version into the next when it is typed there. Null when no single one does. */
export function typedBetween(before: Design, after: Design, id: string): Extract<Act, { do: 'type' }> | null {
  const old = new Map(linesOf(before, id));
  const wanted = said(after);
  for (const [label, value] of linesOf(after, id)) {
    if (value === undefined || value === old.get(label)) continue;
    try {
      const made = typeIn(before, id, label, value);
      if (said(made) === wanted || said(grounded(before, made)) === wanted)
        return { do: 'type', id, label, value };
    } catch {
      // A line that does not take this was not the one.
    }
  }
  return null;
}

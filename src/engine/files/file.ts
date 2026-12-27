import { type Design, KITS, MATERIALS, type Part } from '../design';
import { PARTS } from '../parts';
import type { PartSpec } from '../parts/types';

/** What a saved file says about itself, so that it can be told apart from any other JSON. */
const FORMAT = 'chronomech design';
/** Goes up when an older app could no longer read a file. */
const VERSION = 1;
export const EXTENSION = '.chronomech.json';

const WHOLE = new Set([
  'teeth',
  'sun',
  'planet',
  'planets',
  'spokes',
  'step',
  'mateTeeth',
  'side',
  'spider',
  'pins',
]);
const FAR = 1e6;
const MOST = 5000;

/**
 * A design as text. A file is set out to be read, a link is as short as it can be. `steps` is its history, as
 * text, which goes on a line of its own.
 */
export function toFile(design: Design, indent = 2, steps?: string): string {
  const { id: _id, ...rest } = design;
  const text = JSON.stringify({ format: FORMAT, version: VERSION, design: rest }, null, indent);
  const whole = steps ? `${text.replace(/\s*\}$/, '')},\n  "steps": ${steps}\n}` : text;
  return indent > 0 ? `${whole}\n` : whole;
}

/** A file name that every system accepts. */
export const fileName = (name: string) =>
  name
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what has to go.
    .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80) || 'Design';

/** A design from a file, with its history as text where the file has one. */
export type Opened = { design: Design; steps?: string } | { problem: string };

class Damage extends Error {}
const fail = (text: string): never => {
  throw new Damage(text);
};

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads a design that was saved as a file. Says in one sentence what is wrong with anything else. */
export function fromFile(text: string): Opened {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { problem: 'This is not a Chronomech design. Such files end in .chronomech.json.' };
  }
  if (!isObject(data) || data.format !== FORMAT)
    return { problem: 'This is not a Chronomech design. Such files end in .chronomech.json.' };
  if (typeof data.version !== 'number' || data.version > VERSION)
    return { problem: 'This design comes from a newer Chronomech. Reload the page, then open it again.' };
  try {
    const design = checked(data.design);
    return isObject(data.steps) ? { design, steps: JSON.stringify(data.steps) } : { design };
  } catch (error) {
    if (error instanceof Damage) return { problem: error.message };
    return { problem: 'This design is damaged and cannot be opened.' };
  }
}

/** Whether every number in a version from somewhere else is one that the app can work with. */
export function isSound(design: Design): boolean {
  try {
    checked(design);
    return true;
  } catch {
    return false;
  }
}

function checked(value: unknown): Design {
  if (!isObject(value)) return fail('There is no design in this file.');
  const design = value;
  const words = (of: Loose, key: string, what: string): string => {
    const v = of[key];
    return typeof v === 'string' && v !== '' && v.length <= 200 ? v : fail(`${what} has no ${key}.`);
  };
  const number = (of: Loose, key: string, what: string, [least, most]: readonly [number, number]) => {
    const v = of[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) return fail(`${what} has no proper ${key}.`);
    if (v < least || v > most || (WHOLE.has(key) && !Number.isInteger(v)))
      return fail(`${what} has an impossible ${key}: ${v}.`);
    return v;
  };
  const choice = (of: Loose, key: string, what: string, from: readonly (string | number)[]) =>
    from.includes(of[key] as string | number) ||
    fail(`${what} has an unknown ${key}: ${String(of[key]).slice(0, 40)}.`);
  const list = (key: string): Loose[] => {
    const v = design[key];
    if (!Array.isArray(v) || !v.every(isObject)) return fail(`The list of ${key} is missing.`);
    return v.length > MOST ? fail(`There are too many ${key} in this file.`) : v;
  };
  const [near, any] = [[-FAR, FAR] as const, [-1e9, 1e9] as const];

  words(design, 'name', 'The design');
  choice(design, 'kind', 'The design', Object.keys(KITS));
  choice(design, 'pose', 'The design', ['flat', 'upright']);
  const [plates, arbors, parts, groups] = [list('plates'), list('arbors'), list('parts'), list('groups')];
  if (design.hoursPerDay !== undefined) number(design, 'hoursPerDay', 'The design', [0.1, 24]);
  if (design.face !== undefined) choice(design, 'face', 'The design', ['over']);
  const { base, case: around } = design;
  if (around !== undefined) {
    if (!isObject(around)) return fail('The case of this design is damaged.');
    words(around, 'name', 'The case');
    choice(around, 'style', 'The case', ['pocket', 'wrist']);
    choice(around, 'material', 'The case', Object.keys(MATERIALS));
    if (around.wall !== undefined) number(around, 'wall', 'The case', [1e-4, FAR]);
  }
  if (base !== undefined) {
    if (!isObject(base)) return fail('The base of this design is damaged.');
    words(base, 'name', 'The base');
    choice(base, 'material', 'The base', Object.keys(MATERIALS));
    number(base, 'thickness', 'The base', [1e-4, FAR]);
    for (const key of ['width', 'depth', 'air'])
      if (base[key] !== undefined) number(base, key, 'The base', [key === 'air' ? 0 : 1e-4, FAR]);
    for (const key of ['round', 'board'])
      if (base[key] !== undefined && typeof base[key] !== 'boolean')
        return fail('The base has no proper shape.');
  }
  const ids = new Set<string>();
  for (const thing of [...plates, ...arbors, ...parts, ...groups]) {
    const id = words(thing, 'id', 'A part');
    if (ids.has(id)) fail('Two parts of this design have the same id.');
    ids.add(id);
    words(thing, 'name', 'A part');
  }
  const has = (all: Loose[], id: unknown) => all.some((a) => a.id === id);

  for (const p of plates) {
    const what = p.name as string;
    for (const key of ['x', 'y', 'z']) number(p, key, what, near);
    number(p, 'thickness', what, [1e-4, FAR]);
    choice(p, 'role', what, ['plate', 'bridge', 'dial']);
    choice(p, 'material', what, Object.keys(MATERIALS));
    if (p.walls !== undefined && typeof p.walls !== 'boolean') return fail(`${what} has no proper walls.`);
    if (p.open !== undefined && typeof p.open !== 'boolean') return fail(`${what} has no proper frame.`);
    if (p.arm !== undefined) number(p, 'arm', what, [1e-4, FAR]);
    if (p.marks !== undefined) choice(p, 'marks', what, ['roman', 'bars']);
    const shape = isObject(p.shape) ? p.shape : fail(`${what} has no shape.`);
    choice(shape, 'type', what, ['round', 'rect', 'bridge']);
    for (const key of shape.type === 'rect' ? ['width', 'height'] : ['radius'])
      number(shape, key, what, [1e-4, FAR]);
    if (shape.type !== 'bridge') continue;
    for (const points of [shape.points, ...(p.solid === undefined ? [] : [p.solid])]) {
      if (!Array.isArray(points) || points.length === 0 || points.length > MOST || !points.every(isObject))
        return fail(`${what} has no proper shape.`);
      for (const q of points) for (const key of ['x', 'y']) number(q, key, what, near);
    }
  }
  for (const a of arbors) {
    const what = a.name as string;
    for (const key of ['x', 'y']) number(a, key, what, near);
    number(a, 'diameter', what, [1e-4, FAR]);
    choice(a, 'hold', what, ['pivots', 'post', 'sleeve']);
    if (a.material !== undefined) choice(a, 'material', what, Object.keys(MATERIALS));
    for (const key of ['from', 'to']) if (a[key] !== undefined) number(a, key, what, near);
    if (a.on !== undefined && !has(arbors, a.on)) fail(`${what} rides on an arbor that is not there.`);
    if (a.lying === undefined) continue;
    const lying = isObject(a.lying) ? a.lying : fail(`${what} has no proper direction.`);
    number(lying, 'angle', what, any);
    number(lying, 'z', what, near);
  }
  for (const p of parts) {
    const what = p.name as string;
    const kind = p.kind as Part['kind'];
    if (typeof kind !== 'string' || !Object.hasOwn(PARTS, kind))
      fail(`${what} is a kind of part that this version does not know: ${String(kind).slice(0, 40)}.`);
    if (!has(arbors, p.arborId)) fail(`${what} is on an arbor that is not there.`);
    number(p, 'at', what, near);
    const spec = PARTS[kind] as unknown as PartSpec<Part>;
    /** Calls back with the name of each field that has to be right. */
    const each = <T>(fields: Record<string, T>, check: (key: string, allowed: T) => void) => {
      for (const [name, allowed] of Object.entries(fields)) {
        const key = name.replace('?', '');
        if (key === name || p[key] !== undefined) check(key, allowed);
      }
    };
    each(spec.numbers, (key, range) => number(p, key, what, range));
    each(spec.choices?.() ?? {}, (key, from) => choice(p, key, what, from));
    for (const key of spec.links ?? [])
      if (!has(arbors, p[key]) && (key === spec.links?.[0] || p[key] !== undefined))
        fail(`${what} belongs to an arbor that is not there.`);
  }
  for (const g of groups)
    if (!Array.isArray(g.members) || !g.members.every((m) => typeof m === 'string'))
      fail(`${g.name} has no members.`);
  for (const key of ['hidden', 'locked']) {
    const v = design[key];
    if (!Array.isArray(v) || !v.every((m) => typeof m === 'string'))
      fail(`The list of ${key} parts is missing.`);
  }
  return design as unknown as Design;
}

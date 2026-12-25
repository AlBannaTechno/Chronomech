import { type Design, GEAR_TYPES, KITS, MATERIALS, type Part } from '../design';

/** What a saved file says about itself, so that it can be told apart from any other JSON. */
const FORMAT = 'chronomech design';
/** Goes up when an older app could no longer read a file. */
const VERSION = 1;
export const EXTENSION = '.chronomech.json';

/** The numbers each kind of part cannot do without, each with the range in which it makes sense. */
const NUMBERS: Record<Part['kind'], Record<string, [least: number, most: number]>> = {
  gear: { teeth: [1, 1000], module: [1e-3, 1e3], width: [1e-4, 1e5], spokes: [0, 60] },
  motor: { torque: [0, 1e9], rpm: [0, 1e7] },
  spring: { torque: [0, 1e9], turns: [1e-3, 1e4], fade: [0, 1], radius: [1e-3, 1e5], height: [1e-3, 1e5] },
  weight: { mass: [0, 1e9], drum: [1e-3, 1e5], drop: [0, 1e6], height: [1e-3, 1e5] },
  brake: { torque: [0, 1e9] },
  escapement: {
    ...{ teeth: [3, 200], radius: [1e-3, 1e5], width: [1e-4, 1e5], hz: [1e-3, 1e3], pendulum: [1e-3, 1e6] },
    ...{ direction: [-1e5, 1e5], balanceDirection: [-1e5, 1e5], balanceAt: [-1e6, 1e6] },
    ...{ balanceRadius: [1e-3, 1e5], bob: [1e-3, 1e5] },
  },
  hand: { length: [1e-3, 1e5] },
  planetary: {
    ...{ sun: [3, 1000], planet: [3, 1000], planets: [1, 20], module: [1e-3, 1e3], width: [1e-4, 1e5] },
  },
};
const WHOLE = new Set(['teeth', 'sun', 'planet', 'planets', 'spokes']);
const CHOICES: Partial<Record<Part['kind'], Record<string, readonly string[]>>> = {
  gear: { type: Object.keys(GEAR_TYPES), material: Object.keys(MATERIALS) },
  escapement: { type: ['lever', 'deadbeat'] },
  hand: { shows: ['hour', 'minute', 'second'], faces: ['up', 'down'] },
};
const FAR = 1e6;
const MOST = 5000;

export function toFile(design: Design): string {
  const { id: _id, ...rest } = design;
  return `${JSON.stringify({ format: FORMAT, version: VERSION, design: rest }, null, 2)}\n`;
}

/** A file name that every system accepts. */
export const fileName = (name: string) =>
  name
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what has to go.
    .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80) || 'Design';

export type Opened = { design: Design } | { problem: string };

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
    return { design: checked(data.design) };
  } catch (error) {
    if (error instanceof Damage) return { problem: error.message };
    return { problem: 'This design is damaged and cannot be opened.' };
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
  const choice = (of: Loose, key: string, what: string, from: readonly string[]) =>
    from.includes(of[key] as string) ||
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
    const shape = isObject(p.shape) ? p.shape : fail(`${what} has no shape.`);
    choice(shape, 'type', what, ['round', 'rect', 'bridge']);
    for (const key of shape.type === 'rect' ? ['width', 'height'] : ['radius'])
      number(shape, key, what, [1e-4, FAR]);
    if (shape.type !== 'bridge') continue;
    const { points } = shape;
    if (!Array.isArray(points) || points.length === 0 || points.length > MOST || !points.every(isObject))
      return fail(`${what} has no proper shape.`);
    for (const q of points) for (const key of ['x', 'y']) number(q, key, what, near);
  }
  for (const a of arbors) {
    const what = a.name as string;
    for (const key of ['x', 'y']) number(a, key, what, near);
    number(a, 'diameter', what, [1e-4, FAR]);
    choice(a, 'hold', what, ['pivots', 'post', 'sleeve']);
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
    if (typeof kind !== 'string' || !Object.hasOwn(NUMBERS, kind))
      fail(`${what} is a kind of part that this version does not know: ${String(kind).slice(0, 40)}.`);
    if (!has(arbors, p.arborId)) fail(`${what} is on an arbor that is not there.`);
    number(p, 'at', what, near);
    for (const [key, range] of Object.entries(NUMBERS[kind])) number(p, key, what, range);
    for (const [key, from] of Object.entries(CHOICES[kind] ?? {})) choice(p, key, what, from);
    if (kind === 'planetary' && !has(arbors, p.outId)) fail(`The carrier of ${what} is not there.`);
    if (kind !== 'gear') continue;
    number(p, 'pressureAngle', what, [0.05, 1]);
    for (const [key, range] of [
      ['helix', [-80, 80]],
      ['mateTeeth', [1, 1000]],
      ['worm', [1, 200]],
    ] as const)
      if (p[key] !== undefined) number(p, key, what, range);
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

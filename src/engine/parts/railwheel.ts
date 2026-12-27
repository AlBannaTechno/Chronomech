import { addPart, type Made, settleOutside, updateArbor } from '../compose';
import { arborOf, type Design, type Part, sourceOf } from '../design';
import type { Vec2 } from '../gear';
import type { Advice } from '../join';
import { friction, type Joint } from '../joint';
import { circle, spokeWindows } from '../outline';
import { placed, slab } from './bodies';
import {
  across,
  coupled,
  GRAVITY,
  isPlaced,
  layersOf,
  railsOf,
  rodsOf,
  rollersOf,
  SIDES,
  type Side,
  wheelOn,
  wheelsOf,
} from './rails';
import { discInertia, fine, plain, sizeOf, tidy } from './size';
import { steam } from './steam';
import { MACHINES, type OnArbor, type ReviewContext, type SpecOf } from './types';

/** A wheel that rolls on a rail, with a pin for a rod if it has a crank. */
export interface RailWheelPart extends OnArbor {
  kind: 'railwheel';
  side: Side;
  /** Of the tread, without the flange. */
  radius: number;
  width: number;
  /** From the middle to the pin that a rod turns on. Zero for a wheel that only carries. */
  crank: number;
  /** Degrees to the pin at the start. */
  pin: number;
  spokes: number;
  /** What rests on it, tonnes. */
  weight: number;
}

/** Steel on steel: what it takes to keep a wheel rolling, and the most it can push, as shares of the weight. */
const ROLLS = 0.004;
export const GRIP = 0.25;
/** The flange reaches this much farther than the tread, as a share of the radius, and takes this much width. */
export const FLANGE = { high: 0.042, wide: 0.22 };
const turn = (degrees: number) => tidy(((degrees % 360) + 360) % 360);

const steelOf = (p: RailWheelPart) => discInertia(p.radius, p.width, 7850, 0.45);
/** Moment of inertia that a mass adds which goes along with a wheel, kg·m². */
export const carried = (tonnes: number, radius: number) => tonnes * 1000 * (radius / 1000) ** 2;
const onRails = (p: RailWheelPart, design: Design) => railsOf(design)?.wheels.some((w) => w.id === p.id);

/**
 * Changes a wheel with those that have to stay like it: the other one on its axle, and all that rods join to it.
 * Larger wheels lift their axles, so that they stay on the rails.
 */
export function changeWheels(design: Design, wheel: RailWheelPart, patch: Partial<RailWheelPart>): Design {
  const group = coupled(design, wheel.arborId);
  const { pin, ...same } = patch;
  const rise = (same.radius ?? wheel.radius) - wheel.radius;
  const stands = new Set((railsOf(design)?.wheels ?? []).map((w) => w.arborId));
  const parts = design.parts.map((p): Part => {
    if (!group.has(p.arborId)) return p;
    // The pins of the other side stay as far behind or ahead as they are.
    const by = pin === undefined ? 0 : pin - wheel.pin;
    const near = 'side' in p && p.side === wheel.side;
    if (p.kind === 'railwheel') return { ...p, ...same, ...(near ? { pin: turn(p.pin + by) } : {}) };
    const crank = same.crank;
    if (p.kind === 'rod' && p.side)
      return { ...p, ...(crank ? { crank } : {}), ...(near ? { pin: turn(p.pin + by) } : {}) };
    if (p.kind === 'steam' && p.side && crank) return { ...p, stroke: tidy(crank * 2) };
    return p;
  });
  let next: Design = { ...design, parts };
  if (rise !== 0)
    for (const id of group)
      if (stands.has(id)) next = updateArbor(next, id, { y: tidy(arborOf(next, id).y + rise) });
  return settleOutside(next);
}

/** Puts a wheel on each side of an axle, a quarter of a turn apart, and the axle on the rails that are there. */
function add(all: Design, arborId: string): Made {
  const u = sizeOf(all);
  const lies = all.arbors.some((a) => a.lying);
  let design: Design = lies || all.base ? all : { ...all, pose: 'upright' };
  const rails = railsOf(design);
  const others = wheelsOf(design);
  const like =
    others.find((w) => coupled(design, arborId).has(w.arborId)) ??
    others.findLast((w) => w.side === 'front') ??
    others.at(-1);
  const rod = rodsOf(design).find((r) => r.side && [r.arborId, r.outId].includes(arborId));
  const usual = {
    ...{ radius: tidy(70 * u), width: tidy(14 * u), crank: tidy(30 * u), spokes: 14 },
    weight: tidy(5 * (u / 10) ** 3),
  };
  const { radius, width, crank, spokes, weight } = like ?? usual;
  const arbor = arborOf(design, arborId);
  if (rails && !arbor.lying && !isPlaced(design, arborId))
    design = updateArbor(design, arborId, { y: tidy(rails.level + radius) });
  let first: string | undefined;
  for (const side of SIDES) {
    if (wheelOn(design, arborId, side)) continue;
    const pair = wheelOn(design, arborId, across(side));
    const same = others.find((w) => w.side === side);
    const pin =
      rod?.side === side
        ? rod.pin
        : (same?.pin ?? turn((pair?.pin ?? 30) + (pair ? (side === 'back' ? 90 : -90) : 0)));
    const made = addPart(design, 'Rail wheel', arborId, {
      ...{ kind: 'railwheel', at: 0, side, radius, width, crank, pin, spokes, weight },
    });
    design = made.design;
    first ??= made.id;
  }
  const id = first ?? wheelOn(design, arborId, 'front')?.id ?? '';
  return { design: settleOutside(design), id };
}

/** How hard the sources can push at the rims of the wheels that they turn, and what these can hold, N. */
export function pull(
  { design, train }: Pick<ReviewContext, 'design' | 'train'>,
  strongest: (id: string) => number,
) {
  const rails = railsOf(design);
  // What only the rail turns does not push.
  const driven = new Set<string>();
  const joints = train.joints.filter((j) => j.part?.kind !== 'railwheel' && !j.open);
  for (const s of design.parts) {
    if (strongest(s.id) === 0) continue;
    const found = new Set([s.arborId]);
    for (const id of found)
      for (const j of joints)
        if (j.terms.some((t) => t.body === id)) for (const t of j.terms) found.add(t.body);
    for (const id of found) driven.add(id);
  }
  const wheels = (rails?.wheels ?? []).filter((w) => driven.has(w.arborId));
  const [first] = wheels;
  if (!first) return null;
  const rim = Math.abs(train.ratio(first.arborId)) * first.radius;
  if (rim === 0) return null;
  const push = design.parts.reduce(
    (sum, s) => sum + (strongest(s.id) * Math.abs(train.ratio(s.arborId)) * 1000) / rim,
    0,
  );
  const weight = wheels.reduce((sum, w) => sum + w.weight, 0);
  return { first, push, weight, holds: weight * 1000 * GRAVITY * GRIP };
}

export const railwheel: SpecOf<'railwheel'> = {
  label: 'Rail wheel',
  tool: {
    label: 'Rail wheels',
    shelf: 'On rails',
    kinds: MACHINES,
    text: 'Two wheels on an axle, with the rails under them. A rod can turn them by the pins',
    words: 'train locomotive railway track axle wheelset flange driving wheel tram wagon',
    stays: true,
  },
  add,
  numbers: {
    ...{ radius: [1e-3, 1e5], width: [1e-3, 1e5], crank: [0, 1e5], pin: [-1e5, 1e5] },
    ...{ spokes: [0, 40], weight: [0, 1e5] },
  },
  choices: () => ({ side: SIDES }),
  size: (p) => `Ø ${plain(p.radius * 2)} × ${plain(p.width)}`,
  outside: true,
  follows: () => true,
  settle: (p, design) => {
    const at = layersOf(design, p.side).wheel;
    return at === p.at ? p : { ...p, at };
  },
  // Its axle ends in the hub, so that a rod can pass in front of it.
  span: (p) => ({ low: p.at, high: p.at }),
  bodies: (p, design) => {
    const bore = arborOf(design, p.arborId).diameter / 2;
    const [r, rim, hub] = [p.radius, p.radius * 0.8, Math.max(bore * 1.75, p.radius * 0.14)];
    const out = p.side === 'front' ? 1 : -1;
    const windows = p.spokes > 2 ? spokeWindows(hub * 1.12, rim * 0.985, p.spokes, r * 0.052, 0) : [];
    const lip = p.width * FLANGE.wide;
    const list = [
      slab(circle(r, 128), [circle(rim * 1.01, 128)], p.at + (out * lip) / 2, p.width - lip),
      slab(
        circle(r * (1 + FLANGE.high), 128),
        [circle(rim * 1.02, 128)],
        p.at - out * (p.width - lip) * 0.5,
        lip,
      ),
      slab(circle(rim * 1.05, 128), [circle(bore, 48), ...windows], p.at, p.width * 0.34),
      slab(circle(hub, 72), [circle(bore, 40)], p.at, p.width * 0.9),
    ];
    if (p.crank === 0) return list;
    const pin = placed(circle(Math.min(hub * 0.92, r * 0.13) * 0.55, 40), p.crank, 0);
    const [c, s] = [Math.cos((p.pin * Math.PI) / 180), Math.sin((p.pin * Math.PI) / 180)];
    const turned = pin.map(([x, y]): Vec2 => [x * c - y * s, x * s + y * c]);
    return [...list, slab(turned, [], p.at + out * p.width * 0.5, p.width)];
  },
  halfHeight: (p) => p.width / 2,
  reach: (p) => p.radius,
  inertia: (p, design) => steelOf(p) + (onRails(p, design) ? carried(p.weight, p.radius) : 0),
  // All that rolls goes over the ground at the same speed.
  joints: (p, design): Joint[] => {
    const [first, ...others] = rollersOf(design);
    const own = others.find((r) => r.wheel === p.id);
    if (!first || !own) return [];
    const terms = [
      { body: first.arborId, k: first.radius },
      { body: own.arborId, k: -own.radius },
    ];
    return [{ id: p.id, part: p, efficiency: 1, backward: 1, terms }];
  },
  efforts: (p, { design, nominal }) => {
    if (!onRails(p, design) || p.weight === 0) return [];
    const torque = (p.weight * 1000 * GRAVITY * ROLLS * p.radius) / 1000;
    const near = Math.abs(nominal(p.arborId)) * 1e-3 || 1e-3;
    return [{ terms: [{ body: p.arborId, k: 1 }], part: p, knee: 0, at: friction(torque, near) }];
  },
  review: (p, { design, say }) => {
    const arbor = arborOf(design, p.arborId);
    if (arbor.lying) {
      say('warning', `${p.name} needs an axle that points towards you. Stand ${arbor.name} up.`, p.id);
      return;
    }
    const rails = railsOf(design);
    if (rails && !onRails(p, design)) say('warning', `${p.name} hangs above the rail.`, p.id);
    if (!wheelOn(design, p.arborId, across(p.side)))
      say('warning', `${p.name} has no wheel at the other end of its axle.`, p.id);
    if (!rails || rails.wheels[0]?.id !== p.id) return;
    if (new Set(rails.wheels.map((w) => w.arborId)).size < 2)
      say('warning', `On one axle it would tip over. Add rail wheels on a second one.`, p.id);
  },
  advice: (p, design): Advice | null => {
    const base = { stuck: false, parts: [p.id] };
    const arbor = arborOf(design, p.arborId);
    if (arbor.lying) return null;
    if (design.pose === 'flat')
      return {
        ...{ ...base, title: 'The wheels have nothing to roll on' },
        text: 'The rails lie under a design that stands up.',
        fix: { label: 'Stand it up', make: () => ({ design: { ...design, pose: 'upright' }, id: p.id }) },
      };
    const rails = railsOf(design);
    if (rails && !onRails(p, design))
      return {
        ...{ ...base, title: `${p.name} hangs above the rail` },
        text: 'It can only roll when it touches the rail.',
        fix: {
          label: 'Put it on the rail',
          make: () => ({
            design: updateArbor(design, arbor.id, { y: tidy(rails.level + p.radius) }),
            id: p.id,
          }),
        },
      };
    if (!wheelOn(design, p.arborId, across(p.side)))
      return {
        ...{ ...base, title: `${p.name} has no partner` },
        text: 'An axle needs a wheel at each end, one for each rail.',
        fix: { label: 'Add the wheel on the other side', make: () => add(design, p.arborId) },
      };
    if (sourceOf(design) || wheelsOf(design).find((w) => w.crank > 0)?.id !== p.id) return null;
    return {
      ...{ ...base, title: 'Nothing drives the wheels yet' },
      text: 'A steam engine pushes the pins on their sides, one cylinder at each end of the axle.',
      fix: {
        label: `Put a steam engine on ${arbor.name}`,
        make: () => steam.add?.(design, p.arborId) ?? null,
      },
    };
  },
  fields: (p, design) => {
    const mm = fine(design);
    const most = tidy(p.radius * 0.7);
    return [
      {
        type: 'number',
        ...{ ...mm, label: 'Diameter', value: tidy(p.radius * 2), step: mm.step * 2, min: mm.min * 10 },
        to: (d) => (all) =>
          changeWheels(all, p, { radius: tidy(d / 2), crank: Math.min(p.crank, tidy(d * 0.35)) }),
      },
      {
        type: 'number',
        ...{ ...mm, label: 'Middle to the crank pin', value: p.crank, min: 0, max: most },
        to: (crank) => (all) => changeWheels(all, p, { crank }),
      },
      {
        type: 'number',
        ...{ label: 'Weight that rests on it', value: p.weight, unit: 't', min: 0, max: 50, step: 0.5 },
        to: (weight) => (all) => changeWheels(all, p, { weight }),
      },
      {
        type: 'fact',
        ...{ label: 'Rolls in one turn', text: `${plain(tidy((2 * Math.PI * p.radius) / 1000))} m` },
      },
      {
        type: 'number',
        ...{ label: 'Pin stands at', value: p.pin, unit: '°', step: 15, deep: true },
        to: (pin) => (all) => changeWheels(all, p, { pin }),
      },
      {
        type: 'number',
        ...{ ...mm, label: 'Width', value: p.width, deep: true },
        to: (width) => (all) => changeWheels(all, p, { width }),
      },
      {
        type: 'number',
        ...{ label: 'Spokes', value: p.spokes, whole: true, buttons: true, min: 0, max: 24, deep: true },
        to: (spokes) => (all) => changeWheels(all, p, { spokes }),
      },
    ];
  },
};

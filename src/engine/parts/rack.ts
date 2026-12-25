import { addPart } from '../compose';
import { arborOf } from '../design';
import {
  gearOutline,
  pitchRadius,
  STANDARD_PRESSURE_ANGLE,
  type ToothSpec,
  tipRadius,
  type Vec2,
} from '../gear';
import { friction } from '../joint';
import { circle } from '../outline';
import { placed, slab } from './bodies';
import { beyond, still } from './place';
import { discInertia, fine, plain, sizeOf, tidy } from './size';
import { MACHINES, type OnArbor, type SpecOf } from './types';

/** A small gear that pushes a straight toothed bar. The bar starts in its middle and stops at its ends. */
export interface RackPart extends OnArbor {
  kind: 'rack';
  teeth: number;
  module: number;
  width: number;
  /** Side of the arbor that the bar is on, degrees. It slides across that direction. */
  angle: number;
  /** From end to end, mm. */
  travel: number;
  /** What holds it back, N, and what it weighs, kg. */
  force: number;
  mass: number;
}

export const pinionOf = (p: RackPart): ToothSpec => ({
  ...{ teeth: p.teeth, module: p.module, pressureAngle: STANDARD_PRESSURE_ANGLE },
});
/** The bar: its length, how thick it is behind the teeth, and its middle line from the axis. */
export const barOf = (p: RackPart) => {
  const back = 3.2 * p.module;
  const root = pitchRadius(pinionOf(p)) + 1.25 * p.module;
  return { length: tidy(p.travel + 5 * Math.PI * p.module), back, root, middle: root + back / 2 };
};
const torqueOf = (p: RackPart) => (p.force * pitchRadius(pinionOf(p))) / 1000;

export const rack: SpecOf<'rack'> = {
  label: 'Rack and pinion',
  tool: {
    label: 'Rack',
    shelf: 'Special motions',
    kinds: MACHINES,
    text: 'A small gear that pushes a toothed bar in a straight line',
    words: 'linear slide straight bar pinion steering gate jack',
  },
  add: (design, arborId) => {
    const u = sizeOf(design);
    const shape = { teeth: 18, module: 2 * u, width: tidy(14 * u) };
    const radius = tipRadius({ ...shape, pressureAngle: STANDARD_PRESSURE_ANGLE }) + 6 * shape.module;
    const at = beyond(design, arborId, radius, shape.width / 2);
    return addPart(design, 'Rack', arborId, {
      ...{ kind: 'rack', at, ...shape, angle: 270, travel: tidy(120 * u) },
      ...{ force: tidy(20 * u ** 2), mass: tidy(1 * u ** 3) },
    });
  },
  numbers: {
    ...{ teeth: [5, 400], module: [1e-3, 1e3], width: [1e-3, 1e5], angle: [-1e4, 1e4] },
    ...{ travel: [1e-3, 1e6], force: [0, 1e9], mass: [0, 1e9] },
  },
  size: (p) => `${p.teeth} teeth, module ${plain(p.module)}, travel ${plain(p.travel)}`,
  halfHeight: (p) => p.width / 2,
  reach: (p) => tipRadius(pinionOf(p)),
  bodies: (p, design) => {
    const bore = circle(arborOf(design, p.arborId).diameter / 2, 48);
    const angle = (p.angle * Math.PI) / 180;
    const slid = placed(rackOutline(p), 0, rackPlace(p, 0, 0));
    return [
      slab(gearOutline(pinionOf(p)), [bore], p.at, p.width),
      slab(placed(slid, 0, 0, angle), [], p.at, p.width),
    ];
  },
  discs: (p, at) => {
    const { length, back, middle } = barOf(p);
    const a = (p.angle * Math.PI) / 180;
    const base = { partId: p.id, staffId: p.arborId, gear: false };
    const levels = { low: p.at - p.width / 2, high: p.at + p.width / 2 };
    const swept = length + p.travel;
    const count = Math.min(40, Math.ceil(swept / back));
    return [
      { ...base, ...levels, x: at.x, y: at.y, radius: tipRadius(pinionOf(p)) },
      ...Array.from({ length: count + 1 }, (_, i) => {
        const s = (i / count - 0.5) * (swept - back);
        const x = at.x + middle * Math.cos(a) - s * Math.sin(a);
        return { ...base, ...levels, x, y: at.y + middle * Math.sin(a) + s * Math.cos(a), radius: back / 2 };
      }),
    ];
  },
  inertia: (p) => {
    const r = pitchRadius(pinionOf(p));
    return discInertia(r, p.width, 7850) + p.mass * (r / 1000) ** 2;
  },
  efforts: (p, context) => {
    const r = pitchRadius(pinionOf(p));
    const near = still(context, p.arborId);
    const rest = friction(torqueOf(p) || 1e-12, near);
    const stop = (Math.max(torqueOf(p), context.strength(p.arborId)) * 1e3) / near;
    return [
      {
        ...{ terms: [{ body: p.arborId, k: 1 }], part: p, knee: 0 },
        at: (speed, angle) =>
          angle !== null && Math.abs(angle * r) >= p.travel / 2 && angle * speed > 0
            ? [-stop * speed, -stop]
            : rest(speed, angle),
      },
    ];
  },
  fields: (p, design) => [
    {
      type: 'number',
      ...{ label: 'Travel', value: p.travel, ...fine(design), to: (travel: number) => ({ travel }) },
    },
    {
      type: 'number',
      ...{ label: 'Force that it has to push', value: p.force, unit: 'N', min: 0, step: 5 },
      to: (force) => ({ force }),
    },
    {
      type: 'number',
      ...{ label: 'Side it is on', value: p.angle, unit: '°', min: -360, max: 360, step: 15 },
      to: (angle) => ({ angle }),
    },
    { type: 'fact', label: 'Travel for each turn', text: `${travelOf(p).toFixed(1)} mm` },
    {
      type: 'number',
      ...{ label: 'Teeth of the pinion', value: p.teeth, whole: true, buttons: true, min: 8, max: 80 },
      ...{ deep: true, to: (teeth: number) => ({ teeth }) },
    },
    {
      type: 'number',
      ...{ label: 'Module', value: p.module, unit: 'mm', min: 0.05, step: 0.5, deep: true },
      to: (module) => ({ module }),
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
      ...{ label: 'Mass of the bar', value: p.mass, unit: 'kg', min: 0, step: 0.1, deep: true },
      to: (mass) => ({ mass }),
    },
    { type: 'fact', label: 'Torque it needs', text: `${Number(torqueOf(p).toPrecision(3))} N·m`, deep: true },
  ],
};
const travelOf = (p: RackPart) => 2 * Math.PI * pitchRadius(pinionOf(p));

/** Where the bar stands, mm from its middle, when the pinion has turned by some angle, radians. */
export const slideAt = (p: RackPart, turned: number) =>
  Math.max(-p.travel / 2, Math.min(p.travel / 2, turned * pitchRadius(pinionOf(p))));

/** Where the bar is drawn: at its place, moved by less than a tooth so that the teeth meet. */
export function rackPlace(p: RackPart, angle: number, turned: number): number {
  const r = pitchRadius(pinionOf(p));
  const tooth = Math.PI * p.module;
  const off = r * (angle - turned - (p.angle * Math.PI) / 180);
  return slideAt(p, turned) + off - tooth * Math.round(off / tooth);
}

/** The bar with its teeth towards the axis, seen along it: x away from the axis, y along the bar. */
export function rackOutline(p: RackPart): Vec2[] {
  const r = pitchRadius(pinionOf(p));
  const m = p.module;
  const { length, root, back } = barOf(p);
  const tooth = Math.PI * m;
  const count = Math.floor(length / tooth / 2);
  const lean = Math.tan(STANDARD_PRESSURE_ANGLE);
  const flank = (x: number) => tooth / 4 + (x - r) * lean;
  const [tip, foot] = [r - m, r + 1.25 * m];
  const points: Vec2[] = [
    [root + back, -length / 2],
    [root + back, length / 2],
    [root, length / 2],
  ];
  // A gap at zero, where a tooth of the pinion stands at angle zero.
  for (let i = count - 1; i >= -count; i--) {
    const middle = (i + 0.5) * tooth;
    if (Math.abs(middle) + tooth / 2 > length / 2) continue;
    points.push(
      [foot, middle + flank(foot)],
      [tip, middle + flank(tip)],
      [tip, middle - flank(tip)],
      [foot, middle - flank(foot)],
    );
  }
  points.push([root, -length / 2]);
  return points;
}

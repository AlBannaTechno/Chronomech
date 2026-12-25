import { addPlate, rename, updatePart } from '../compose';
import { arborOf, type Design, halfHeight, KITS, type Part } from '../design';
import { Drawing } from '../examples/drawing';
import { type MillstonePart, stoneSpeed, stoneTorque } from '../parts/millstone';
import { sailsPower, sailsRunaway } from '../parts/sails';
import { runaway, waterPower } from '../parts/waterwheel';
import { Train } from '../train';
import { durable, lifeOf } from './lasts';
import { best, type Made, many, round } from './made';
import type { Wish } from './wish';

/** The two mills of the gallery, which are the size that all others are measured by. */
const USUAL = { watermill: 3600, windmill: 11000 };
const OAK = { material: 'oak' as const };
const IRON = { material: 'iron' as const };
/** Teeth of the large wheels, and of the small one on the upright shaft. The stone nut makes the speed. */
const FIRST = [
  [60, 20],
  [69, 23],
  [66, 26],
  [72, 20],
  [60, 26],
  [80, 18],
] as const;
const NUTS = [24, 22, 26, 29, 20, 32, 36, 19, 41, 18];
const SPUR = [92, 81, 72, 101, 120];

interface Plan {
  first: readonly [wheel: number, small: number];
  spur: number;
  nut: number;
}

/** Diameter of stones, m, that use up a power, W, at the speed at which they grind best. */
const stonesFor = (power: number) => {
  const one = { radius: 500, grain: 1 } as MillstonePart;
  return Math.sqrt(power / ((stoneTorque(one) * stoneSpeed(one) * Math.PI) / 30));
};

/** The largest stones that a mill had, m, and the power they take, W. */
const LARGEST_STONE = 1.6;
const MOST_STONE_WATTS = (LARGEST_STONE / stonesFor(1)) ** 2;

const rpm = (speed: number) => (speed * 30) / Math.PI;
const tidy = (v: number, step: number) => Math.max(step, Math.round(v / step) * step);

/** What turns the mill: how much it gives, and how fast it turns when it gives that. */
interface Power {
  watts: number;
  speed: number;
}

/** Plans in the order in which their speed comes nearest to what the stones like. */
function plansFor(ratio: number): Plan[] {
  const plans = FIRST.flatMap((first, i) =>
    SPUR.flatMap((spur, j) => NUTS.map((nut, k) => ({ first, spur, nut, order: i + j + k / 4 }))),
  );
  const off = (p: Plan) => Math.abs(Math.log(((p.first[0] / p.first[1]) * (p.spur / p.nut)) / ratio));
  return plans.sort((a, b) => off(a) + a.order / 100 - off(b) - b.order / 100);
}

/** An overshot wheel beside the house, with the stones on the floor above the gears. */
function overshot(size: number, count: number, plan: Plan, across: number, flow: number): Design {
  const k = size / USUAL.watermill;
  const d = new Drawing('large', 'Water mill');
  // Two pairs of stones lie on either side of the great wheel, and the floor has to reach under both.
  const out = (tidy(16 * k, 1) * (plan.spur + plan.nut)) / 2 + across * 500 + 60 * k;
  const deep = Math.max(2200 * k, count === 1 ? 0 : 2 * out);
  const floor = { type: 'rect' as const, width: tidy(2800 * k, 10), height: tidy(deep, 10) };
  d.take(addPlate(d.design, floor, { x: 0, y: 0 }), 'Ground floor');
  const module = tidy(20 * k, 1);
  const width = tidy(140 * k, 5);
  const upright = d.arbor(tidy((count === 1 ? -200 : 0) * k, 1), 0, 'Upright shaft');
  const small = d.on(upright, 'Wallower', plan.first[1], module, { type: 'bevel', width, ...IRON });
  const pit = d.beside(small.id, 180, 'Pit wheel', plan.first[0], { type: 'bevel', width, ...OAK });
  d.design = rename(d.design, pit.arbor, 'Water wheel shaft');
  outward(d, d.part('waterwheel', pit.arbor), floor.width / 2, {
    radius: size / 2,
    width: tidy(800 * k, 10),
    flow,
  });
  const nuts = spindles(
    d,
    upright,
    plan,
    k,
    count === 1
      ? [['', 0]]
      : [
          ['North ', 90],
          ['South ', 270],
        ],
  );
  d.take(addPlate(d.design, floor, { x: 0, y: 0 }), 'Stone floor');
  for (const [arbor, name] of nuts) d.set(d.part('millstone', arbor, name), 'Diameter', across);
  return d.design;
}

/** The large wooden wheel, and a small iron one for each pair of stones. */
function spindles(
  d: Drawing,
  upright: string,
  plan: Plan,
  k: number,
  places: [name: string, degrees: number][],
) {
  const width = tidy(120 * k, 5);
  const spur = d.on(upright, 'Great spur wheel', plan.spur, tidy(16 * k, 1), { width, ...OAK });
  return places.map(([name, degrees]) => {
    const title = name ? `${name}stone nut` : 'Stone nut';
    const nut = d.beside(spur.id, degrees, title, plan.nut, { width: tidy(170 * k, 5), ...IRON });
    d.design = rename(d.design, nut.arbor, name ? `${name}spindle` : 'Stone spindle');
    return [nut.arbor, name ? `${name}stones` : 'Millstones'] as const;
  });
}

/** Sizes something that was put on the end of a shaft that lies along x, and keeps it clear of the house. */
function outward(d: Drawing, id: string, edge: number, patch: Record<string, number>) {
  d.design = updatePart(d.design, id, patch);
  const part = d.design.parts.find((p) => p.id === id) as Part;
  const { x, lying } = arborOf(d.design, part.arborId as string);
  // The way in which its height counts along x.
  const way = Math.cos(((lying?.angle ?? 0) * Math.PI) / 180) < 0 ? -1 : 1;
  const place = x + way * part.at;
  const least = edge + halfHeight(part) + KITS.large.gap;
  if (Math.abs(place) < least)
    d.design = updatePart(d.design, id, { at: Math.ceil((Math.sign(place) * least - x) * way) });
}

/** Large stones are thick, so the gears above them go up. */
function liftGears(d: Drawing, gap: number) {
  const gears = d.design.parts.filter((p) => p.kind === 'gear');
  const stones = d.design.parts.filter((p) => p.kind === 'millstone');
  const top = Math.max(...stones.map((p) => p.at + halfHeight(p)));
  const by = top + gap - Math.min(...gears.map((p) => p.at - halfHeight(p)));
  if (by <= 0) return;
  for (const p of gears) d.design = updatePart(d.design, p.id, { at: tidy(p.at + by, 1) }, true);
}

/** Sails on a shaft that lies in the cap, and the stones on the floor under it. */
function sailed(size: number, count: number, plan: Plan, across: number): Design {
  const k = size / USUAL.windmill;
  const d = new Drawing('large', 'Windmill');
  const floor = { type: 'round' as const, radius: tidy(1400 * k, 10) };
  d.take(addPlate(d.design, floor, { x: 0, y: 0 }), 'Stone floor');
  const upright = d.arbor(0, 0, 'Upright shaft');
  const nuts = spindles(
    d,
    upright,
    plan,
    k,
    count === 1
      ? [['', 90]]
      : [
          ['North ', 90],
          ['South ', 270],
        ],
  );
  for (const [arbor, name] of nuts) d.set(d.part('millstone', arbor, name), 'Diameter', across);
  liftGears(d, 20 * k);
  d.take(addPlate(d.design, floor, { x: 0, y: 0 }), 'Cap floor');
  const [module, width] = [tidy(20 * k, 1), tidy(140 * k, 5)];
  const small = d.on(upright, 'Wallower', plan.first[1], module, { type: 'bevel', width, ...IRON });
  const cap = d.design.plates.at(-1);
  const at = Math.max(980 * k, (cap ? cap.z + cap.thickness : 0) + (module * plan.first[0]) / 2 - width);
  d.design = updatePart(d.design, small.id, { at: tidy(at, 5) }, true);
  const brake = d.beside(small.id, 180, 'Brake wheel', plan.first[0], { type: 'bevel', width, ...OAK });
  d.design = rename(d.design, brake.arbor, 'Windshaft');
  outward(d, d.part('sails', brake.arbor), floor.radius, { radius: size / 2 });
  return d.design;
}

/** Enough water for a wheel of a size, l/s. A larger wheel is wider as well. */
const flowFor = (size: number) => tidy(150 * (size / USUAL.watermill) ** 2, size < 2000 ? 1 : 10);

function powerOf(design: Design): Power {
  for (const p of design.parts) {
    if (p.kind === 'waterwheel') return { watts: waterPower(p), speed: rpm(runaway(p)) * 0.5 };
    if (p.kind === 'sails') return { watts: sailsPower(p), speed: rpm(sailsRunaway(p)) * 0.5 };
  }
  return { watts: 0, speed: 1 };
}

export function mill(wish: Wish): Made | null {
  const [size, count] = [wish.size as number, wish.stones as number];
  const water = wish.what === 'watermill';
  // Large wheels get no more water than their stones have work for.
  const flow = Math.min(
    flowFor(size),
    tidy((count * MOST_STONE_WATTS) / (0.9 * 0.8 * 9.81 * (size / 1000)), 10),
  );
  const draw = (plan: Plan, across: number) =>
    water ? overshot(size, count, plan, across, flow) : sailed(size, count, plan, across);
  const usual: Plan = { first: FIRST[0], spur: 92, nut: 24 };
  const { watts, speed } = powerOf(draw(usual, 0.3));
  // A little less than all of it, for what the gears lose.
  const across = round(Math.min(LARGEST_STONE, stonesFor((watts * 0.9) / count)), 2);
  const ratio = stoneSpeed({ radius: across * 500 } as MillstonePart) / speed;
  const made = best(plansFor(ratio), (plan) => draw(plan, across));
  if (!made) return null;
  const design = durable(made.design);
  return { design, ...told(design) };
}

function told(design: Design) {
  const train = new Train(design);
  const facts: string[] = [];
  const misses: string[] = [];
  const stones = design.parts.filter((p): p is MillstonePart => p.kind === 'millstone');
  const one = stones[0];
  const source = design.parts.find((p) => p.kind === 'waterwheel' || p.kind === 'sails');
  if (!one || !source) return { facts, misses };
  const turns = train.steadyOf(one.arborId);
  const { watts } = powerOf(design);
  facts.push(
    source.kind === 'waterwheel'
      ? `The water wheel is ${many((2 * source.radius) / 1000)} m across and gives up to ${many(watts / 1000)} kW from ${many(source.flow)} litres of water a second.`
      : `The sails are ${many((2 * source.radius) / 1000)} m across and give up to ${many(watts / 1000)} kW in a wind of 7 metres a second.`,
  );
  const how = `${many(turns)} turns a minute, where ${many(stoneSpeed(one))} is best`;
  facts.push(
    `${stones.length === 1 ? 'One pair of stones' : 'Two pairs of stones'}, ${many((2 * one.radius) / 10)} cm across, ${stones.length === 1 ? 'turns' : 'turn'} at ${how}.`,
  );
  if (Math.abs(turns / stoneSpeed(one) - 1) > 0.25)
    misses.push(
      stones.length === 1 && turns > stoneSpeed(one)
        ? 'One pair of stones has too little work for so much power, so it turns faster than is best. Two pairs suit it better.'
        : 'The stones do not turn at the speed that grinds best.',
    );
  const life = lifeOf(design);
  if (life.fact) facts.push(life.fact);
  if (life.miss) misses.push(life.miss);
  return { facts, misses };
}

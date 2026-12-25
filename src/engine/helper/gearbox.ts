import {
  addBrake,
  addMotor,
  addPlanetary,
  addPlate,
  rename,
  updateArbor,
  updatePart,
  updatePlate,
} from '../compose';
import {
  arborOf,
  type Design,
  find,
  type GearPart,
  halfHeight,
  isGear,
  KITS,
  type MaterialId,
  reach,
} from '../design';
import { Drawing } from '../examples/drawing';
import { type Answer, findTrains, type Pair } from '../finder';
import { boundsOf } from '../frame';
import { rootRadius } from '../gear';
import { layTrain } from '../layTrain';
import { loadTorque } from '../parts/brake';
import { MOTOR } from '../parts/motor';
import { Train } from '../train';
import { carries, durable, type Loaded, lifeOf, wormCarries } from './lasts';
import { type Best, best, type Made, many, round } from './made';
import { DRUM, type Gearing, type Wish } from './wish';

const KIT = KITS.machine;
/** Gears are this many modules wide. */
const WIDE = 7;
/** Slant of helical teeth, degrees. */
const HELIX = 20;
/** Shear stress in a steel shaft that leaves room for bending, MPa. */
const SHAFT = 35;
/** Share of its speed that a motor gives up under this load. A stiff one hardly slows down. */
const SLIP = 0.05;
/** Radius of the load, mm. */
const LOAD = 50;

/** One way to do it. Every kind of train is a list of steps from the motor to the load. */
interface Way {
  gearing: Gearing;
  /** Pairs side by side. After a worm they follow it, and before a pair of bevel gears they lead to it. */
  pairs: Pair[];
  inLine?: boolean;
  worm?: { starts: number; teeth: number; thick: number };
  bevel?: Pair;
  stages?: Stage[];
}
interface Stage {
  sun: number;
  planet: number;
}
interface Task {
  wish: Wish;
  input: number;
  output: number;
  load: number;
  misses: string[];
}

const turnsOf = (pairs: Pair[]) => pairs.reduce((r, p) => (r * p.driver) / p.driven, 1);
/** Turns of the output for one of the motor. */
const ratioOf = (w: Way) =>
  turnsOf(w.pairs) *
  (w.worm ? w.worm.starts / w.worm.teeth : 1) *
  (w.bevel ? turnsOf([w.bevel]) : 1) *
  (w.stages ?? []).reduce((r, s) => r / stageRatio(s), 1);
const stageRatio = (s: Stage) => (2 * (s.sun + s.planet)) / s.sun;

/** Thickness for a torque, mm. */
const thickness = (torque: number) =>
  Math.max(6, Math.ceil(((16000 * torque) / (Math.PI * SHAFT)) ** (1 / 3)));

const MODULES = KIT.modules.filter((m) => m >= 1);
/** Smallest usual tooth size with which a pair of gears lasts, mm. */
const moduleFor = (pair: [Loaded, Loaded], wide = WIDE) =>
  MODULES.find((m) => carries(pair, m, wide)) ?? null;

/** Turning force and speed on each arbor of a row of pairs, from the one next to the load backwards. */
function along(pairs: Pair[], load: number, output: number) {
  const list = [{ torque: load, rpm: output }];
  for (const p of [...pairs].reverse()) {
    const [after] = list as [{ torque: number; rpm: number }];
    const r = p.driver / p.driven;
    list.unshift({ torque: (after.torque * r) / 0.98, rpm: after.rpm / r });
  }
  return list;
}

const materialsFor = (torque: number): [MaterialId, MaterialId] =>
  torque > 4 ? ['steel', 'steel'] : ['steel', 'bronze'];

/** Tooth sizes for a row of pairs, or null when no usual size carries the load. */
function sizes(pairs: Pair[], arbors: Step[], helix: number): number[] | null {
  const list = pairs.map((p, i) => {
    const [a, b] = [arbors[i], arbors[i + 1]] as [Step, Step];
    const [small, large] = materialsFor(Math.min(a.torque, b.torque));
    const of = (teeth: number, mate: number) => (teeth <= mate ? small : large);
    return moduleFor([
      { teeth: p.driver, ...a, helix, material: of(p.driver, p.driven) },
      { teeth: p.driven, ...b, helix, material: of(p.driven, p.driver) },
    ]);
  });
  return list.every((m): m is number => m !== null) ? list : null;
}

// ---------------------------------------------------------------- choosing

/** The kinds of train that are worth trying, the one that suits the wish best first. */
function ways(task: Task): (() => Way[])[] {
  const { wish, input, output, misses } = task;
  const ratio = output / input;
  const slower = 1 / ratio;
  const corner = wish.shafts === 'corner' || wish.gears === 'worm' || wish.gears === 'bevel';
  if (wish.locks && slower < 5) {
    misses.push(
      'Only a worm holds a load by itself, and a worm needs an output at least 5 times slower. This one can be turned back by its load.',
    );
  } else if (wish.locks) {
    if (wish.gears && wish.gears !== 'worm')
      misses.push('Only a worm holds a load by itself, so it has a worm instead.');
    else if (wish.shafts === 'line' || wish.shafts === 'beside')
      misses.push('Only a worm holds a load by itself, and a worm always turns a corner.');
    return [() => worms(slower, true)];
  }
  if (corner) {
    if (wish.shafts && wish.shafts !== 'corner')
      misses.push(`${wish.gears === 'worm' ? 'A worm' : 'A pair of bevel gears'} always turns a corner.`);
    if (wish.gears === 'worm' && slower < 3.5)
      misses.push('A worm can only slow down, at least 4 times. Bevel gears do this instead.');
    if (wish.gears && wish.gears !== 'worm' && wish.gears !== 'bevel')
      misses.push(
        `${wish.gears === 'planetary' ? 'Planetary' : wish.gears === 'spur' ? 'Spur' : 'Helical'} gears do not turn a corner alone, so a pair of bevel gears does that.`,
      );
    if (wish.turning) misses.push('At a right angle there is no same or opposite way to turn.');
    const wormy =
      slower >= 3.5 && wish.gears !== 'bevel' && (wish.gears === 'worm' || slower > 6 || wish.quiet);
    return wormy ? [() => worms(slower, false), () => bevels(ratio)] : [() => bevels(ratio)];
  }
  const line = wish.shafts === 'line';
  if (wish.turning === 'opposite' && (line || wish.gears === 'planetary'))
    misses.push('In one line the output turns the same way as the motor.');
  const planets = () => planetaries(slower);
  const row = (inLine: boolean) => () => rows(task, gearing, inLine);
  const heavy = task.load > 60;
  const gearing =
    wish.gears === 'spur' || wish.gears === 'helical' ? wish.gears : wish.quiet || heavy ? 'helical' : 'spur';
  if (line) {
    if (wish.gears && wish.gears !== 'planetary') return [row(true), planets];
    return [planets, row(true), row(false)];
  }
  if (wish.gears === 'planetary') {
    if (Math.max(slower, ratio) < 2.5)
      misses.push(
        'One stage of planetary gears changes the speed at least 2.5 times, so plain gears do this.',
      );
    return [planets, row(false)];
  }
  // Four pairs reach about a thousand to one. Past that, planets do it in less room.
  const far = Math.max(slower, ratio) > 900;
  return (wish.compact && !wish.gears && wish.turning !== 'opposite') || far
    ? [planets, row(false)]
    : [row(false), planets];
}

/** Rows of plain pairs, with as few of them as the teeth allow, and one more as another way. */
function pairsFor(ratio: number, count: number, extra: Partial<Parameters<typeof findTrains>[0]> = {}) {
  const least = Math.max(1, Math.ceil(Math.log(Math.max(ratio, 1 / ratio)) / Math.log(4.9) - 1e-9));
  const { turning, inLine } = extra;
  const fits = (n: number) =>
    n <= 4 && (!inLine || n % 2 === 0) && (!turning || (n % 2 === 0) === (turning === 'same'));
  return [least, least + 1, least + 2]
    .filter(fits)
    .slice(0, 2)
    .flatMap((stages) =>
      findTrains({ ...{ ratio, stages, least: 18, most: 100, modules: [2], shaft: 12 }, ...extra }, count),
    );
}

function rows({ wish, input, output }: Task, gearing: 'spur' | 'helical', inLine: boolean): Way[] {
  const turning = inLine ? undefined : wish.turning;
  const found = pairsFor(output / input, 6, { inLine, ...(turning ? { turning } : {}) });
  const size = (a: Answer) => a.length * (1 + 20 * Math.abs(a.error));
  const list = wish.compact ? found.sort((a, b) => size(a) - size(b)) : found;
  return list.map(({ pairs }) => ({ gearing, pairs, inLine }));
}

const WORM_WHEELS = [40, 30, 50, 60, 36, 24, 45, 70, 32, 54];
function worms(slower: number, locks: boolean): Way[] {
  const thick = locks ? 18 : 10;
  const starts = locks ? [1] : [1, 2, 3, 4, 5, 6];
  const alone = starts
    .map((n) => ({ starts: n, teeth: Math.round(slower * n), thick }))
    .filter((w) => w.teeth >= 20 && w.teeth <= 80)
    .sort((a, b) => Math.abs(a.teeth - 40) - Math.abs(b.teeth - 40));
  const off = (w: { starts: number; teeth: number }) => Math.abs(w.teeth / w.starts / slower - 1);
  const good = alone.filter((w) => off(w) < 0.002);
  const single = (good.length > 0 ? good : [...alone].sort((a, b) => off(a) - off(b))).map(
    (worm): Way => ({ gearing: 'worm', worm, pairs: [] }),
  );
  const single_exact = good.length > 0;
  // What one worm cannot do alone, a pair of gears behind it finishes.
  const more = (locks || slower > 60 ? [1] : [1, 2, 4]).flatMap((n) =>
    WORM_WHEELS.flatMap((teeth) => {
      const rest = (slower * n) / teeth;
      if (rest < 1.2 && rest > 1 / 1.2) return [];
      if (rest < (locks ? 0.2 : 0.5) || rest > 900) return [];
      const [train] = pairsFor(1 / rest, 1);
      return train
        ? [
            {
              way: { gearing: 'worm', worm: { starts: n, teeth, thick }, pairs: train.pairs } as Way,
              error: Math.abs(train.error),
              pairs: train.pairs.length,
            },
          ]
        : [];
    }),
  );
  more.sort((a, b) => a.pairs - b.pairs || a.error - b.error);
  const both = more.slice(0, 8).map((m) => m.way);
  return single_exact ||
    (single[0] && !locks && off(single[0].worm as { starts: number; teeth: number }) < 0.01)
    ? [...single.slice(0, 4), ...both]
    : [...both, ...single.slice(0, 4)];
}

/** One pair of bevel gears, with plain pairs before it when the change of speed is large. */
function bevels(ratio: number): Way[] {
  const list: { way: Way; error: number }[] = [];
  const share = (p: Pair) => p.driver / p.driven;
  const size = Math.max(ratio, 1 / ratio);
  if (size <= 3.6)
    for (let small = 18; small <= 30; small++) {
      const large = Math.round(small * size);
      const bevel = ratio < 1 ? { driver: small, driven: large } : { driver: large, driven: small };
      list.push({
        way: { gearing: 'bevel', pairs: [], bevel },
        error: Math.abs(share(bevel) / ratio - 1) + small * 1e-5,
      });
    }
  else
    for (const [a, b] of [
      [20, 40],
      [20, 60],
      [24, 36],
      [20, 30],
      [20, 50],
      [24, 24],
    ] as const) {
      const bevel = ratio < 1 ? { driver: a, driven: b } : { driver: b, driven: a };
      const [train] = pairsFor(ratio / share(bevel), 1);
      if (train)
        list.push({
          way: { gearing: 'bevel', pairs: train.pairs, bevel },
          error: Math.abs(train.error) + train.pairs.length * 0.01,
        });
    }
  return list
    .sort((a, b) => a.error - b.error)
    .slice(0, 8)
    .map((l) => l.way);
}

/** Sun and planets for one stage. Three planets have to fit evenly between sun and ring. */
const STAGES = Array.from({ length: 23 }, (_, i) => i + 18).flatMap((sun) =>
  Array.from({ length: 55 }, (_, i) => i + 18)
    .filter((planet) => (2 * (sun + planet)) % 3 === 0 && planet + 2 < (sun + planet) * Math.sin(Math.PI / 3))
    .map((planet): Stage => ({ sun, planet })),
);
function planetaries(slower: number): Way[] {
  const size = Math.max(slower, 1 / slower);
  if (size < 2.5) return [];
  const found: { stages: Stage[]; error: number; teeth: number }[] = [];
  for (let count = 1; count <= 4; count++) {
    const even = size ** (1 / count);
    if (even > 9 || even < 2.5) continue;
    const near = (want: number, many: number) =>
      [...STAGES]
        .sort(
          (a, b) =>
            Math.abs(stageRatio(a) / want - 1) - Math.abs(stageRatio(b) / want - 1) ||
            a.sun + a.planet - b.sun - b.planet,
        )
        .slice(0, many);
    const build = (left: number, rest: number, stages: Stage[]) => {
      if (rest === 0) {
        found.push({
          stages,
          error: Math.abs(1 / left - 1),
          teeth: stages.reduce((s, x) => s + x.sun + 2 * x.planet, 0),
        });
        return;
      }
      for (const s of near(left ** (1 / rest), rest === 1 ? 4 : 8))
        build(left / stageRatio(s), rest - 1, [...stages, s]);
    };
    build(size, count, []);
    // One stage more is only worth it when these come nowhere near.
    if (found.some((f) => f.error < 0.004)) break;
  }
  found.sort((a, b) => Math.round(a.error * 500) - Math.round(b.error * 500) || a.teeth - b.teeth);
  return found.slice(0, 5).map(({ stages }) => ({ gearing: 'planetary', pairs: [], stages }));
}

// ---------------------------------------------------------------- building

function build(way: Way, task: Task): Design | null {
  if (way.stages) return inOneLine(way.stages, task);
  if (way.worm) return withWorm(way, way.worm, task);
  if (way.bevel) return withBevel(way.pairs, way.bevel, task);
  return sideBySide(way, task);
}

/** A row of pairs laid down and made of the right stuff: helical if asked, and shafts as thick as they need. */
function laid(d: Drawing, way: Way, load: number, output: number, from?: string): string[] | null {
  const arbors = along(way.pairs, load, output);
  const helix = way.gearing === 'helical' ? HELIX : 0;
  const modules = sizes(way.pairs, arbors, helix);
  if (!modules) return null;
  const made = layTrain(d.design, {
    pairs: way.pairs,
    modules,
    inLine: way.inLine === true,
    ...(from ? { from } : {}),
  });
  d.design = made.design;
  let hand = 1;
  way.pairs.forEach((p, i) => {
    const [a, b] = [made.arbors[i], made.arbors[i + 1]];
    const module = modules[i] as number;
    const [small, large] = materialsFor(
      Math.min((arbors[i] as { torque: number }).torque, (arbors[i + 1] as { torque: number }).torque),
    );
    for (const [id, teeth, mate, way1] of [
      [a, p.driver, p.driven, 1],
      [b, p.driven, p.driver, -1],
    ] as const)
      change(
        d,
        (g) => g.arborId === id && g.teeth === teeth && g.module === module,
        (g) => ({
          ...g,
          material: teeth <= mate ? small : large,
          ...(way.gearing === 'helical'
            ? { type: 'helical' as const, helix: helix * way1 * hand, profile: 'involute' as const }
            : {}),
        }),
      );
    hand = -hand;
  });
  made.arbors.forEach((id, i) => {
    if (id !== from) thick(d, id, (arbors[i] as { torque: number }).torque);
  });
  return made.arbors;
}

function change(d: Drawing, which: (g: GearPart) => boolean, to: (g: GearPart) => GearPart) {
  d.design = { ...d.design, parts: d.design.parts.map((p) => (isGear(p) && which(p) ? to(p) : p)) };
}

/** As thick as the torque asks, and never thicker than its smallest gear allows. */
function thick(d: Drawing, id: string, torque: number) {
  const roots = d.design.parts
    .filter(isGear)
    .filter((g) => g.arborId === id && g.type !== 'worm')
    .map((g) => rootRadius(g) * 1.6);
  const diameter = round(Math.min(Math.max(thickness(torque), 8), ...roots), 1);
  d.design = updateArbor(d.design, id, { diameter });
}

/** Two plates around the gears. */
function housed(d: Drawing, only?: string[]) {
  const { design } = d;
  const some = only && {
    ...design,
    parts: design.parts.filter((p) => only.includes(p.arborId)),
    arbors: design.arbors.filter((a) => only.includes(a.id)),
    plates: [],
  };
  const box = boundsOf(some ?? { ...design, plates: [] });
  if (!box) return;
  const air = 14;
  const up = (v: number) => Math.ceil(v / 10) * 10;
  const [width, height] = [up(box.right - box.left + 2 * air), up(box.top - box.bottom + 2 * air)];
  return {
    shape: { type: 'rect' as const, width, height },
    at: { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 },
  };
}

function sideBySide(way: Way, task: Task): Design | null {
  const d = new Drawing('machine', '');
  const arbors = laid(d, way, task.load, task.output);
  if (!arbors) return null;
  named(d, arbors);
  const frame = housed(d);
  if (!frame) return null;
  d.take(addPlate(d.design, frame.shape, frame.at), 'Housing');
  d.take(addPlate(d.design, frame.shape, frame.at), 'Cover');
  return finished(d, arbors[0] as string, arbors.at(-1) as string, task);
}

function named(d: Drawing, arbors: string[]) {
  arbors.forEach((id, i) => {
    const name =
      i === 0
        ? 'Input shaft'
        : i === arbors.length - 1
          ? 'Output shaft'
          : arbors.length === 3
            ? 'Middle shaft'
            : `Middle shaft ${i}`;
    d.name(id, name);
  });
  const gears = d.design.parts.filter(isGear);
  arbors.forEach((id, i) => {
    for (const g of gears.filter((x) => x.arborId === id)) {
      const mates = arbors[i + 1];
      const drives = gears.some(
        (o) => o.arborId === mates && o.module === g.module && Math.abs(o.at - g.at) < 1e-6,
      );
      d.name(g.id, `${ORDER[drives ? i : i - 1] ?? 'Next'} ${drives ? 'driver' : 'driven gear'}`);
    }
  });
}
const ORDER = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];

function inOneLine(stages: Stage[], task: Task): Design | null {
  const { input, output, load } = task;
  const up = output > input;
  const d = new Drawing('machine', '');
  d.take(addPlate(d.design, { type: 'round', radius: 60 }, { x: 0, y: 0 }), 'Housing');
  // Each stage slows down from its sun to its carrier. To speed up, the motor goes on the last carrier.
  const list = up ? [...stages].reverse() : stages;
  const [fast, slow] = up ? [output, input] : [input, output];
  let arbor = d.arbor(0, 0, up ? 'Output shaft' : 'Input shaft');
  const first = arbor;
  let torque = up ? load : (load * output) / input / 0.97 ** list.length;
  let rpm = fast;
  let widest = 0;
  for (const [i, stage] of list.entries()) {
    const ratio = stageRatio(stage);
    // Planets of brass look best, and hardened ones do where brass would wear out.
    const rolls = (rpm * (1 - 1 / ratio) * stage.sun) / stage.planet;
    const pushed = (torque * stage.planet) / stage.sun / 3;
    const sizeIn = (material: MaterialId) =>
      moduleFor(
        [
          { teeth: stage.sun, torque: torque * 1.1, rpm, material: 'steel', shared: 3 },
          { teeth: stage.planet, torque: pushed, rpm: rolls, material },
        ],
        10,
      );
    const soft = sizeIn('brass');
    const hard = soft === null || soft > 2 ? sizeIn('steel') : null;
    const module = hard ?? soft;
    if (!module) return null;
    const id = d.take(
      addPlanetary(d.design, arbor),
      list.length === 1 ? 'Planetary stage' : `${ORDER[i]} stage`,
    );
    const part = d.design.parts.find((p) => p.id === id);
    if (part?.kind !== 'planetary') return null;
    const width = round(10 * module, 1);
    const at = round(part.at + (width - part.width) / 2);
    d.design = updatePart(d.design, id, {
      ...{ ...stage, module, width, at },
      ...(hard ? { material: 'steel' as const } : {}),
    });
    thick(d, arbor, torque);
    [torque, rpm, arbor] = [torque * ratio, rpm / ratio, part.outId];
    widest = Math.max(widest, module * (stage.sun + 2 * stage.planet) + 9 * module);
    d.name(arbor, i < list.length - 1 ? `Carrier ${i + 1}` : up ? 'Input shaft' : 'Output shaft');
  }
  thick(d, arbor, Math.max(torque, (load * output) / slow));
  const shape = { type: 'round' as const, radius: Math.ceil(widest / 2 + 12) };
  for (const p of d.design.plates) d.design = updatePlate(d.design, p.id, { shape });
  d.take(addPlate(d.design, shape, { x: 0, y: 0 }), 'Cover');
  return finished(d, up ? arbor : first, up ? first : arbor, task);
}

const pitchOf = (teeth: number, module: number) => (teeth * module) / 2;

/** The motor lies flat and drives a worm, under a wheel on an upright shaft. */
function withWorm(way: Way, worm: NonNullable<Way['worm']>, task: Task): Design | null {
  const { input, load } = task;
  const own = along(way.pairs, load, task.output);
  const [{ torque, rpm }] = own as [{ torque: number; rpm: number }];
  const set = { ...worm, worm: 'steel' as const, wheel: 'bronze' as const };
  const module = MODULES.find((m) => wormCarries({ ...set, module: m, width: 8 * m }, { torque, rpm }));
  if (!module) return null;
  const engine = motorFor(input, (load * task.output) / 9.55 / 0.7);
  const d = new Drawing('machine', '');
  // The rest of the train goes to the side of this plate, away from the worm.
  const base = d.take(
    addPlate(d.design, { type: 'rect', width: 1600, height: 1600 }, { x: 0, y: 500 }),
    'Base plate',
  );
  const upright = d.arbor(0, 0, way.pairs.length === 0 ? 'Output shaft' : 'Worm wheel shaft');
  const width = round(8 * module, 1);
  const wheel = d.on(upright, 'Worm wheel', worm.teeth, module, { width, material: 'bronze', match: false });
  // High enough for the motor beside it, which lies on the same line as the worm.
  const under = Math.max(MOTOR.radius * engine.size, (worm.thick / 2 + 1) * module, width / 2);
  d.design = updatePart(d.design, wheel.id, { at: Math.ceil(KIT.plate.thickness + KIT.gap + under + 2) });
  thick(d, upright, torque);
  const thread = d.beside(wheel.id, 270, 'Worm', worm.starts, {
    ...{ type: 'worm', material: 'steel', width: round(12 * module, 1) },
  });
  if (worm.thick !== 10) d.design = updatePart(d.design, thread.id, { worm: worm.thick });
  d.name(thread.arbor, 'Motor shaft');
  thick(d, thread.arbor, Math.max(0.1, (2 * torque * worm.starts) / worm.teeth / 0.6));
  const motor = d.take(addMotor(d.design, thread.arbor));
  const place = d.design.parts.find((p) => p.id === motor)?.at ?? 0;
  const clear = Math.max(
    Math.abs(place) + MOTOR.half * (engine.size - 1),
    pitchOf(worm.teeth, module) + MOTOR.half * engine.size + 6,
  );
  d.design = updatePart(d.design, motor, { ...engine, at: round(Math.sign(place || -1) * clear, 1) });
  let arbors = [upright];
  if (way.pairs.length > 0) {
    const row = laid(d, { ...way, gearing: 'spur' }, load, task.output, upright);
    if (!row) return null;
    arbors = row;
    named(d, arbors);
    d.name(upright, 'Worm wheel shaft');
    d.name(wheel.id, 'Worm wheel');
  }
  return covered(d, base, arbors, thread.arbor, task);
}

/**
 * The smaller of the two stands upright and the larger one lies on its side, which leaves room above for the
 * plate. So the output lies when it slows down, and the motor lies when it speeds up.
 */
function withBevel(pairs: Pair[], bevel: Pair, task: Task): Design | null {
  const { load, output, input } = task;
  const up = bevel.driver > bevel.driven;
  const row = along(pairs, load, output);
  const [before, after] = along(
    [bevel],
    up ? (row[0] as Step).torque : load,
    up ? (row[0] as Step).rpm : output,
  ) as [Step, Step];
  const [low, high] = [Math.min(bevel.driver, bevel.driven), Math.max(bevel.driver, bevel.driven)];
  const [standing, lying] = up ? [after, before] : [before, after];
  const metals = materialsFor(Math.min(before.torque, after.torque));
  const module = moduleFor(
    [
      { teeth: low, ...standing, material: metals[0] },
      { teeth: high, ...lying, material: metals[1] },
    ],
    6,
  );
  if (!module) return null;
  const width = round(6 * module, 1);
  const d = new Drawing('machine', '');
  const base = d.take(
    addPlate(d.design, { type: 'rect', width: 1600, height: 1600 }, { x: up ? 500 : 0, y: 0 }),
    'Base plate',
  );
  let arbors: string[];
  if (pairs.length > 0 && !up) {
    const made = laid(d, { gearing: 'spur', pairs }, before.torque, before.rpm);
    if (!made) return null;
    arbors = made;
    named(d, arbors);
    d.name(arbors.at(-1) as string, 'Upright shaft');
  } else arbors = [d.arbor(0, 0, up ? 'Output shaft' : 'Input shaft')];
  const upright = arbors.at(-1) as string;
  const one = d.on(upright, 'Upright bevel gear', low, module, {
    ...{ type: 'bevel', width, material: metals[0], match: false },
  });
  // The large gear reaches a little lower than the small one, and may not touch what is under it.
  if (pairs.length > 0 && !up) {
    const under = d.design.parts.filter((p) => p.id !== one.id).map((p) => p.at + halfHeight(p));
    d.design = updatePart(d.design, one.id, {
      at: round(Math.max(...under) + KIT.gap + width / 2 + module),
    });
  }
  const engine = motorFor(input, (load * output) / 9.55 / 0.85);
  if (up) {
    // The motor on the lying shaft has to clear the plate under it.
    const at =
      KIT.plate.thickness + KIT.gap + Math.max(MOTOR.radius * engine.size - pitchOf(high, module), width / 2);
    d.design = updatePart(d.design, one.id, { at: Math.ceil(at + 2) });
  }
  thick(d, upright, standing.torque);
  // Away from the shaft before it.
  const [here, last] = [arborOf(d.design, upright), arbors.at(-2)];
  const from = last ? arborOf(d.design, last) : null;
  const way = from
    ? Math.round((Math.atan2(here.y - from.y, here.x - from.x) * 2) / Math.PI) * 90
    : up
      ? 180
      : 0;
  const two = d.beside(one.id, way, 'Flat bevel gear', high, { type: 'bevel', width, material: metals[1] });
  d.name(two.arbor, up ? 'Motor shaft' : 'Output shaft');
  thick(d, two.arbor, lying.torque);
  if (up) {
    if (pairs.length > 0) {
      const made = laid(d, { gearing: 'spur', pairs }, load, output, upright);
      if (!made) return null;
      arbors = made;
      named(d, arbors);
      d.name(upright, 'Upright shaft');
    }
    const motor = d.take(addMotor(d.design, two.arbor));
    d.design = updatePart(d.design, motor, { ...engine, at: 1000 });
  }
  return covered(d, base, arbors, two.arbor, task);
}
type Step = { torque: number; rpm: number };

/** A plate under everything and one over the upright shafts, with one shaft that lies and leaves at the side. */
function covered(d: Drawing, base: string, arbors: string[], flat: string, task: Task): Design | null {
  const over = housed(d, arbors);
  if (!over) return null;
  const lying = arborOf(d.design, flat);
  // What is on its end stands beside the housing, so that nothing is over it.
  const angle = ((lying.lying?.angle ?? 0) * Math.PI) / 180;
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const edge = round(
    Math.abs(dx) * (over.shape.width / 2) +
      Math.abs(dy) * (over.shape.height / 2) +
      (over.at.x - lying.x) * dx +
      (over.at.y - lying.y) * dy,
    1,
  );
  const engine = d.design.parts.find((p) => p.kind === 'motor' && p.arborId === flat);
  const own = engine !== undefined;
  if (!own) d.design = updateArbor(d.design, flat, { to: edge + 30 });
  else if (engine.at > 0)
    d.design = updatePart(d.design, engine.id, { at: Math.max(edge, 0) + halfHeight(engine) + 24 });
  d.take(addPlate(d.design, over.shape, over.at), 'Top plate');
  const made = finished(d, own ? flat : (arbors[0] as string), own ? (arbors.at(-1) as string) : flat, task);
  if (!made) return null;
  d.design = made;
  const under = boundsOf({ ...made, plates: made.plates.filter((p) => p.id !== base) });
  if (!under) return made;
  const up = (v: number) => Math.ceil(v / 10) * 10;
  const shape = {
    type: 'rect' as const,
    width: up(under.right - under.left + 24),
    height: up(under.top - under.bottom + 24),
  };
  return updatePlate(made, base, {
    shape,
    x: round((under.left + under.right) / 2),
    y: round((under.top + under.bottom) / 2),
  });
}

/** A motor that keeps its speed under a load, W at the output. Larger ones are drawn larger. */
function motorFor(input: number, power: number) {
  const running = (power * 9.55) / input;
  const size = round(Math.min(2.5, Math.max(0.7, (running / 0.35) ** (1 / 3))), 1);
  return { torque: Number((running / SLIP).toPrecision(3)), rpm: round(input / (1 - SLIP), 3), size };
}

/** Puts the motor and the load on, and sets the motor so that it runs at the wanted speed under the load. */
function finished(d: Drawing, first: string, last: string, task: Task): Design | null {
  const { wish, input, output, load } = task;
  let motor = find(d.design, 'motor')?.id;
  if (!motor) {
    motor = d.take(addMotor(d.design, first));
    d.design = updatePart(d.design, motor, motorFor(input, (load * output) / 9.55 / 0.9));
    const own = d.design.parts.find((p) => p.id === motor);
    const [a, b] = [arborOf(d.design, first), arborOf(d.design, last)];
    const room = Math.hypot(a.x - b.x, a.y - b.y);
    // Where the shafts are too close for both, the motor goes under the housing.
    if (own && !b.lying && room > 1 && room < reach(own) + LOAD + 6)
      d.design = updatePart(d.design, motor, { at: round(-halfHeight(own) - 2 * KIT.gap, 1) });
  }
  const brake = d.take(addBrake(d.design, last));
  if (wish.lift !== undefined) {
    d.set(brake, 'Kind', 'hoist');
    d.design = updatePart(d.design, brake, { mass: wish.lift, drum: DRUM, lift: 2000 });
    d.name(brake, 'Hoist');
  } else d.design = updatePart(d.design, brake, { torque: load });
  for (let i = 0; i < 3; i++) {
    const own = d.design.parts.find((p) => p.id === motor);
    const train = new Train(d.design);
    if (own?.kind !== 'motor') return null;
    const running = train.steady(own);
    if (running <= 0) {
      d.design = updatePart(d.design, own.id, { torque: own.torque * 2 });
      continue;
    }
    if (Math.abs(running / input - 1) < 2e-4) break;
    d.design = updatePart(d.design, own.id, { rpm: Number(((own.rpm * input) / running).toPrecision(6)) });
  }
  return rename(d.design, motor, 'Motor');
}

/** "0.4% too slow" */
const percent = (share: number) =>
  `${Number((Math.abs(share) * 100).toPrecision(2))}% too ${share > 0 ? 'fast' : 'slow'}`;

const METHOD: Record<Gearing, string> = {
  spur: 'spur gears',
  helical: 'helical gears',
  planetary: 'planetary gears',
  worm: 'a worm',
  bevel: 'bevel gears',
};
export const gearingOf = (design: Design): Gearing => {
  const has = (type: GearPart['type']) => design.parts.some((p) => isGear(p) && p.type === type);
  if (find(design, 'planetary')) return 'planetary';
  return has('worm') ? 'worm' : has('bevel') ? 'bevel' : has('helical') ? 'helical' : 'spur';
};

/** A motor, gears and a load, from one speed to another. */
export function gearbox(wish: Wish): Made | null {
  const [input, output, load] = [wish.input, wish.output, wish.load] as [number, number, number];
  const task: Task = { wish, input, output, load, misses: [] };
  const off = (w: Way) => Math.abs((ratioOf(w) * input) / output - 1);
  let made: Best<Way> | null = null;
  for (const kind of ways(task)) {
    const plans = kind();
    // The order says what suits best, but a way that is far off waits until the others have failed.
    const close = Math.max(0.01, Math.min(...plans.map(off)) * 1.5);
    const sorted = [...plans.filter((w) => off(w) <= close), ...plans.filter((w) => off(w) > close)];
    const found = best(sorted, (way) => build(way, task));
    if (!found) continue;
    const nearer = made?.faults === found.faults && off(found.plan) < off(made.plan) * 0.5;
    if (!made || found.faults < made.faults || nearer) made = found;
    // Another kind of gears can come nearer to the speed, unless this kind was asked for.
    if (made.faults === 0 && (wish.gears || off(made.plan) < 0.02)) break;
  }
  if (!made) return null;
  const design = durable(made.design);
  return { design, ...told(design, task) };
}

function told(design: Design, { wish, output, misses }: Task) {
  const train = new Train(design);
  const [motor, brake] = [find(design, 'motor'), find(design, 'brake')];
  const facts: string[] = [];
  if (!motor || !brake) return { facts, misses };
  const [fast, slow] = [train.steady(motor), train.steadyOf(brake.arborId)];
  const gearing = gearingOf(design);
  facts.push(
    `The motor turns ${many(fast)} rpm and the output ${many(slow)} rpm, through ${METHOD[gearing]}.`,
  );
  const share = slow / output - 1;
  if (Math.abs(share) > 0.002)
    misses.push(
      `The output turns ${many(slow)} rpm instead of ${many(output)}, which is ${percent(share)}. No whole numbers of teeth that fit come closer.`,
    );
  facts.push(
    `It gives ${many(loadTorque(brake))} N·m at the output${wish.lift === undefined ? '' : `, enough to lift ${many(wish.lift)} kg on a drum of ${2 * DRUM} mm`}.`,
  );
  const life = lifeOf(design);
  if (life.fact) facts.push(life.fact);
  if (life.miss) misses.push(life.miss);
  if (wish.locks && train.contacts.some((c) => c.a.type === 'worm' && c.backward <= 0))
    facts.push('The worm holds the load when the motor stops.');
  const box = boundsOf({ ...design, plates: design.plates });
  if (box)
    facts.push(
      `It is ${many(Math.round(box.right - box.left))} by ${many(Math.round(box.top - box.bottom))} mm.`,
    );
  if (gearing !== 'worm' && gearing !== 'bevel' && brake) {
    const same = train.ratio(brake.arborId) * train.ratio(motor.arborId) > 0;
    facts.push(`Motor and output turn ${same ? 'the same way' : 'in opposite ways'}.`);
    if (
      wish.turning &&
      same !== (wish.turning === 'same') &&
      !misses.some((m) => m.startsWith('In one line'))
    )
      misses.push(`The output turns the ${same ? 'same' : 'other'} way, because only that fits.`);
  }
  return { facts, misses };
}

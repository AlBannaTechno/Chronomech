/**
 * Finds tooth counts for a wanted ratio. A train of pairs multiplies its wheels and divides by its pinions,
 * so for each choice of pinions the wheels are the factors of one whole number. That finds every exact train
 * first, and the closest ones when there is no exact one.
 */
export interface Pair {
  driver: number;
  driven: number;
}

export interface Wish {
  /** Turns of the last arbor for each turn of the first, whatever the direction. */
  ratio: number;
  /** Teeth of the smallest and the largest gear. */
  least: number;
  most: number;
  /** Tooth size of each pair, mm. The last one counts for all that follow. */
  modules: number[];
  /** Number of pairs. Left out, from one to four. */
  stages?: number;
  /** The last arbor in line with the first. Takes an even number of pairs. */
  inLine?: boolean;
  /** Which way the last arbor turns, seen against the first. */
  turning?: 'same' | 'opposite';
  /** Longest train that fits, with its arbors in a row, mm. */
  room?: number;
  /** No common factor in a pair, so that every tooth meets every other one and they wear evenly. */
  evenWear?: boolean;
  /** Thickness of the arbors, mm. Each one has to pass beside the wheels of its neighbours. */
  shaft?: number;
  /** Gears below this many teeth count against an answer, because their feet get thin. */
  slim?: number;
  /** Only exact trains will do, as in a clock. */
  exact?: boolean;
}

export interface Answer {
  pairs: Pair[];
  ratio: number;
  /** Share by which it turns too fast, or too slow when negative. */
  error: number;
  /** Length with the arbors in a row, mm. */
  length: number;
  /** Gears with fewer teeth than is good for them. */
  thin: number;
}

/** How far from the wish an answer may be when there are closer ones. */
const NEAR = 0.03;
/** Pinions to try above the smallest, and whole numbers to each side of the wanted one, by number of pairs. */
const SEARCH = [
  { pinions: 400, spread: 1 },
  { pinions: 20, spread: 6 },
  { pinions: 12, spread: 6 },
  { pinions: 8, spread: 3 },
];

const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b));
const product = (list: number[]) => list.reduce((a, b) => a * b, 1);

/** Every way to write a number as `count` factors between two limits, smallest first. */
function factors(n: number, count: number, low: number, high: number): number[][] {
  if (count === 1) return n >= low && n <= high ? [[n]] : [];
  const found: number[][] = [];
  const end = Math.min(high, Math.floor(n ** (1 / count) + 1e-9));
  for (let f = low; f <= end; f++)
    if (n % f === 0) for (const rest of factors(n / f, count - 1, f, high)) found.push([f, ...rest]);
  return found;
}

/** Every choice of `count` numbers between two limits, in rising order. */
function choices(count: number, low: number, high: number): number[][] {
  if (count === 0) return [[]];
  const found: number[][] = [];
  for (let n = low; n <= high; n++) for (const rest of choices(count - 1, n, high)) found.push([n, ...rest]);
  return found;
}

const orders = <T>(list: T[]): T[][] =>
  list.length < 2
    ? [list]
    : list.flatMap((first, i) =>
        list.indexOf(first) === i
          ? orders(list.filter((_, j) => j !== i)).map((rest) => [first, ...rest])
          : [],
      );

/** Small gear and large gear of each pair. */
type Steps = [pinion: number, wheel: number][];

/** Gives each pinion a wheel so that the pairs do about the same work. */
function pairUp(pinions: number[], wheels: number[], evenWear: boolean): Steps | null {
  let best: Steps | null = null;
  let least = Number.POSITIVE_INFINITY;
  // Both in rising order is the most even way. Another one is only needed when that has common factors.
  for (const order of evenWear ? orders(wheels) : [wheels]) {
    const steps = pinions.map((p, i): [number, number] => [p, order[i] as number]);
    if (evenWear && steps.some(([p, w]) => divisor(p, w) > 1)) continue;
    const highest = Math.max(...steps.map(([p, w]) => w / p));
    const lowest = Math.min(...steps.map(([p, w]) => w / p));
    // Several pairs of which one does nothing are a pair too many.
    if (lowest < (steps.length > 1 ? 1.15 : 1) || highest / lowest >= least) continue;
    best = steps;
    least = highest / lowest;
  }
  // The larger step comes first, where the forces are still small.
  return (best as Steps | null)?.sort((a, b) => b[1] / b[0] - a[1] / a[0]) ?? null;
}

function plainTrains(size: number, count: number, wish: Wish): Steps[] {
  const { pinions, spread } = SEARCH[count - 1] as (typeof SEARCH)[number];
  const found: Steps[] = [];
  for (const small of choices(count, wish.least, Math.min(wish.most, wish.least + pinions))) {
    const whole = size * product(small);
    const middle = Math.round(whole);
    const exact = Math.abs(whole - middle) < 1e-6 * whole;
    if (wish.exact && !exact) continue;
    const around = wish.exact ? 0 : spread;
    for (let n = middle - around; n <= middle + around; n++)
      for (const large of factors(n, count, small[0] as number, wish.most)) {
        const steps = pairUp(small, large, wish.evenWear === true);
        if (steps) found.push(steps);
      }
  }
  return found;
}

/** For a ratio near the limit of what the teeth allow: all wheels but one are tried, the last one follows. */
function closeTrains(size: number, count: number, wish: Wish): Steps[] {
  const found: Steps[] = [];
  for (const small of choices(count, wish.least, Math.min(wish.most, wish.least + 1))) {
    const whole = size * product(small);
    const even = whole ** (1 / count);
    const low = Math.max(small[0] as number, Math.floor(even * 0.85));
    for (const large of choices(count - 1, low, Math.min(wish.most, Math.ceil(even * 1.15)))) {
      const last = Math.round(whole / product(large));
      if (last < low || last > wish.most) continue;
      const wheels = [...large, last].sort((a, b) => a - b);
      if (Math.abs(product(wheels) / whole - 1) > NEAR) continue;
      const steps = pairUp(small, wheels, wish.evenWear === true);
      if (steps) found.push(steps);
    }
  }
  return found;
}

/** Two pairs with the same distance between their arbors, so that the second leads back to the first axis. */
function foldedPairs(wish: Wish, pinions: number): { steps: Steps; size: number }[] {
  const found: { steps: Steps; size: number }[] = [];
  const end = Math.min(wish.most, wish.least + pinions);
  for (let p = wish.least; p <= end; p++)
    for (let q = wish.least; q <= end; q++)
      for (let sum = 2 * Math.max(p, q); sum - Math.min(p, q) <= wish.most; sum++) {
        const [w, v] = [sum - p, sum - q];
        if (w / p < v / q || (wish.evenWear && (divisor(w, p) > 1 || divisor(v, q) > 1))) continue;
        found.push({
          steps: [
            [p, w],
            [q, v],
          ],
          size: (w * v) / (p * q),
        });
      }
  return found;
}

function foldedTrains(size: number, count: number, wish: Wish): Steps[] {
  const good = wish.exact ? 1e-9 : NEAR;
  if (count === 2)
    return foldedPairs(wish, 30)
      .filter((f) => Math.abs(f.size / size - 1) <= good)
      .map((f) => f.steps);
  if (count !== 4) return [];
  // Of the many that give the same, the smallest is enough.
  const seen = new Map<number, { steps: Steps; size: number }>();
  for (const f of foldedPairs(wish, 10)) {
    const key = Math.round(f.size * 1e7);
    const known = seen.get(key);
    const teeth = (s: Steps) => (s[0]?.[0] ?? 0) + (s[0]?.[1] ?? 0);
    if (!known || teeth(known.steps) > teeth(f.steps)) seen.set(key, f);
  }
  const list = [...seen.values()].sort((a, b) => a.size - b.size);
  const found: Steps[] = [];
  const middle = Math.sqrt(size);
  for (const a of list) {
    if (a.size < middle || a.size > middle * 1.6) continue;
    const want = size / a.size;
    let [low, high] = [0, list.length];
    while (low < high) {
      const half = (low + high) >> 1;
      if ((list[half] as (typeof list)[number]).size < want) low = half + 1;
      else high = half;
    }
    for (const b of [list[low - 1], list[low]])
      if (b && Math.abs(b.size / want - 1) <= good) found.push([...a.steps, ...b.steps]);
  }
  return found;
}

const moduleOf = (modules: number[], i: number) => modules[Math.min(i, modules.length - 1)] ?? 1;

/** Length of a train with its arbors in a row, mm. In line, the second pair of each two leads back. */
export function lengthOf(pairs: Pair[], modules: number[], inLine = false): number {
  let [x, low, high] = [0, 0, 0];
  pairs.forEach((p, i) => {
    const m = moduleOf(modules, i);
    const next = x + ((inLine && i % 2 === 1 ? -1 : 1) * (m * (p.driver + p.driven))) / 2;
    low = Math.min(low, x - (m * p.driver) / 2, next - (m * p.driven) / 2);
    high = Math.max(high, x + (m * p.driver) / 2, next + (m * p.driven) / 2);
    x = next;
  });
  return high - low;
}

/** Whether every arbor has room beside the gears on the arbors next to it. */
function passes(pairs: Pair[], modules: number[], shaft: number): boolean {
  const apart = (i: number) => {
    const p = pairs[i] as Pair;
    return (moduleOf(modules, i) * (p.driver + p.driven)) / 2;
  };
  const beside = (teeth: number, i: number, distance: number) =>
    distance > moduleOf(modules, i) * (teeth / 2 + 1.3) + shaft;
  return pairs.every(
    (p, i) =>
      (i === pairs.length - 1 || beside(p.driven, i, apart(i + 1))) &&
      (i === 0 || beside(p.driver, i, apart(i - 1))),
  );
}

/** The best trains for a wish, the first one the best of all. */
export function findTrains(wish: Wish, count = 5): Answer[] {
  const { ratio, least, most, slim = 17, shaft = 0 } = wish;
  if (!(ratio > 0) || !Number.isFinite(ratio) || least < 4 || most < least) return [];
  const slower = ratio <= 1;
  const size = slower ? 1 / ratio : ratio;
  const seen = new Set<string>();
  const all: (Answer & { score: number })[] = [];
  const search = (stages: number) => {
    if (wish.inLine) return foldedTrains(size, stages, wish);
    const found = plainTrains(size, stages, wish);
    return found.length > 0 || wish.exact ? found : closeTrains(size, stages, wish);
  };
  for (let stages = 1; stages <= 4; stages++) {
    if (wish.stages !== undefined && wish.stages !== stages) continue;
    // Each pair of outside gears turns the direction around.
    if (wish.turning && (stages % 2 === 0) !== (wish.turning === 'same')) continue;
    if (size > (most / least) ** stages * 1.0001) continue;
    for (const steps of search(stages)) {
      const usual = slower
        ? steps.map(([p, w]): Pair => ({ driver: p, driven: w }))
        : steps.map(([p, w]): Pair => ({ driver: w, driven: p }));
      // Speeding up, the forces are largest at the start, so the larger step comes last.
      if (!slower && !wish.inLine) usual.reverse();
      // The same pairs in another order often leave room where this one does not.
      const pairs = (wish.inLine ? [usual] : orders(usual)).find((o) => passes(o, wish.modules, shaft));
      if (!pairs) continue;
      const key = pairs.map((p) => `${p.driver}/${p.driven}`).join(' ');
      if (seen.has(key)) continue;
      seen.add(key);
      const made = pairs.reduce((r, p) => (r * p.driver) / p.driven, 1);
      const length = lengthOf(pairs, wish.modules, wish.inLine);
      if (wish.room !== undefined && length > wish.room) continue;
      const error = Math.abs(made / ratio - 1) < 1e-9 ? 0 : made / ratio - 1;
      const thin = steps.filter(([p]) => p < slim).length;
      all.push({ pairs, ratio: made, error, length, thin, score: 0 });
    }
  }
  if (all.length === 0) return [];
  const closest = Math.min(...all.map((a) => Math.abs(a.error)));
  const near = all.filter((a) => Math.abs(a.error) <= Math.max(NEAR, closest));
  const shortest = Math.min(...near.map((a) => a.length));
  for (const a of near) {
    const steep = Math.max(...a.pairs.map((p) => Math.max(p.driver / p.driven, p.driven / p.driver)));
    a.score =
      40 * Math.abs(a.error) +
      (a.error === 0 ? 0 : 0.05) +
      a.length / shortest +
      0.25 * a.thin +
      0.5 * a.pairs.length +
      0.12 * Math.max(0, steep - 6);
  }
  near.sort((a, b) => a.score - b.score);
  return varied(near, count).map(({ score: _, ...answer }) => answer);
}

/** Leaves out answers that are nearly the same as a better one, unless there are too few. */
function varied<T extends Answer>(sorted: T[], count: number): T[] {
  const like = (a: T, b: T) =>
    a.pairs.length === b.pairs.length &&
    Math.abs(a.length / b.length - 1) < 0.05 &&
    Math.abs(a.error) >= Math.abs(b.error) - 1e-12;
  const chosen: T[] = [];
  const spare: T[] = [];
  for (const a of sorted) {
    if (chosen.length === count) break;
    if (chosen.some((c) => like(a, c))) spare.push(a);
    else chosen.push(a);
  }
  return [...chosen, ...spare].slice(0, count).sort((a, b) => sorted.indexOf(a) - sorted.indexOf(b));
}

/** What a watch or clock has to do. */
export interface Movement {
  beats: number;
  /** Teeth of the escape wheel. */
  escape: number;
  /** Whether one arbor turns once a minute, for a seconds hand. */
  seconds: boolean;
  /** How long it runs, in hours, and the turns that the barrel or drum makes in that time. */
  hours: number;
  turns: number;
  least: number;
  most: number;
  modules: number[];
  shaft?: number;
}

export interface MovementAnswer extends Answer {
  /** Which arbor turns once an hour, and once a minute if one does, counted from the barrel. */
  centre: number;
  fourth?: number;
}

/** Trains from the barrel to the escape wheel, with an arbor that turns exactly once an hour. */
export function findMovements(m: Movement, count = 5): MovementAnswer[] {
  const limits = { least: m.least, most: m.most, slim: 0 };
  const part = (ratio: number, modules: number[], extra: Partial<Wish>, many: number) =>
    findTrains({ ...limits, ratio, modules, shaft: m.shaft, ...extra }, many);
  const starts = [1, 2].flatMap((stages) => part(m.hours / m.turns, m.modules, { stages }, 2)).slice(0, 2);
  const found: (MovementAnswer & { score: number })[] = [];
  for (const start of starts) {
    const after = (n: number) => m.modules.slice(Math.min(start.pairs.length + n, m.modules.length - 1));
    const centre = start.pairs.length;
    const trains = m.seconds
      ? part(60, after(0), { stages: 2, exact: true }, 40).flatMap((to) =>
          part(m.beats / 120 / m.escape, after(2), { stages: 1, exact: true }, 12).map((on) => [
            ...to.pairs,
            ...on.pairs,
          ]),
        )
      : [2, 3].flatMap((stages) =>
          part(m.beats / 2 / m.escape, after(0), { stages, exact: true }, 40).map((a) => a.pairs),
        );
    for (const train of trains) {
      const pairs = [...start.pairs, ...train];
      if (!passes(pairs, m.modules, m.shaft ?? 0)) continue;
      const length = lengthOf(pairs, m.modules);
      found.push({
        ...{ pairs, length, centre, error: 0, thin: 0, score: length * (1 + Math.abs(start.error)) },
        ratio: pairs.reduce((r, p) => (r * p.driver) / p.driven, 1),
        ...(m.seconds ? { fourth: centre + 2 } : {}),
      });
    }
  }
  found.sort((a, b) => a.score - b.score);
  return varied(found, count).map(({ score: _, ...answer }) => answer);
}

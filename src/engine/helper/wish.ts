/**
 * What a person wants to build, as plain data: some of it said, the rest left open. `settle` fills in what is
 * open with values that suit the rest, and keeps apart what was said from what was chosen.
 */
export const WHATS = ['watch', 'wall', 'table', 'gearbox', 'watermill', 'windmill'] as const;
export type What = (typeof WHATS)[number];
export const GEARINGS = ['spur', 'helical', 'planetary', 'worm', 'bevel'] as const;
export type Gearing = (typeof GEARINGS)[number];
/** Where the output is, seen from the input. */
export const SHAFTS = ['beside', 'line', 'corner'] as const;
export type Shafts = (typeof SHAFTS)[number];

export interface Wish {
  what: What;
  /** Watches and clocks: how long they run on one winding, and beats an hour. */
  hours?: number;
  beats?: number;
  /** Across the main plate of a watch, the dial of a clock, a water wheel or the sails, mm. */
  size?: number;
  seconds?: boolean;
  date?: boolean;
  moon?: boolean;
  /** A hand that shows how long it still runs. */
  reserve?: boolean;
  /** Sounds the hours by itself. A watch does so when it is asked. */
  strikes?: boolean;
  alarm?: boolean;
  /** Date, month and leap year, right until 2100. */
  perpetual?: boolean;
  stopwatch?: boolean;
  automatic?: boolean;
  tourbillon?: boolean;
  /** Gearboxes: speeds in rpm, and the torque that the output has to give, N·m. */
  input?: number;
  output?: number;
  /** Turns of the output for one of the input, for as long as one of the speeds is open. */
  ratio?: number;
  load?: number;
  /** The same as a power, W, for as long as no torque is named. */
  power?: number;
  /** kg on the cord of a drum at the output, in place of a torque. */
  lift?: number;
  gears?: Gearing;
  shafts?: Shafts;
  turning?: 'same' | 'opposite';
  /** Stays where it is when the motor stops, because the load cannot turn it back. */
  locks?: boolean;
  quiet?: boolean;
  compact?: boolean;
  /** Mills: pairs of stones. */
  stones?: number;
}
export type Key = Exclude<keyof Wish, 'what'>;

/** Which lines each kind of machine has, the most important ones first. */
export const LINES: Record<What, Key[]> = {
  watch: [
    ...(['hours', 'beats', 'size', 'seconds', 'date', 'moon', 'reserve', 'automatic', 'tourbillon'] as const),
    ...(['stopwatch', 'perpetual', 'strikes', 'alarm'] as const),
  ],
  wall: ['hours', 'beats', 'size', 'seconds', 'date', 'moon', 'reserve', 'strikes', 'alarm', 'perpetual'],
  table: ['hours', 'beats', 'size', 'seconds', 'date', 'moon', 'reserve', 'strikes', 'alarm', 'perpetual'],
  gearbox: [
    'input',
    'output',
    'ratio',
    'load',
    'power',
    'lift',
    'gears',
    'shafts',
    'turning',
    'quiet',
    'compact',
    'locks',
  ],
  watermill: ['size', 'stones'],
  windmill: ['size', 'stones'],
};

type Range = readonly [least: number, most: number];
const LONG: Range = [1, 2400];
/** Numbers that make sense to ask for. The builder may still fall short of some, and then says so. */
export const RANGES: Record<What, Partial<Record<Key, Range>>> = {
  watch: { hours: LONG, beats: [7200, 36000], size: [10, 80] },
  wall: { hours: LONG, beats: [1800, 18000], size: [60, 1500] },
  table: { hours: LONG, beats: [1800, 18000], size: [60, 1000] },
  gearbox: {
    ...{ input: [1e-4, 1e5], output: [1e-4, 1e5], ratio: [1e-5, 1e4] },
    ...{ load: [1e-3, 1e4], power: [0.1, 1e5], lift: [0.1, 5000] },
  },
  watermill: { size: [1000, 12000], stones: [1, 2] },
  windmill: { size: [4000, 30000], stones: [1, 2] },
};
const CHOICES: Partial<Record<Key, readonly string[]>> = {
  gears: GEARINGS,
  shafts: SHAFTS,
  turning: ['same', 'opposite'],
};
const FLAGS: Key[] = [
  ...(['seconds', 'date', 'moon', 'reserve', 'automatic', 'tourbillon'] as const),
  ...(['stopwatch', 'perpetual', 'strikes', 'alarm', 'locks', 'quiet', 'compact'] as const),
];
export const isFlag = (key: Key) => FLAGS.includes(key);

/** Gear pairs are not made for a load that nobody named, so an ordinary one is taken from this power, W. */
export const POWER = { light: 20, usual: 100, heavy: 1000 };
/** Torque at the output for a power, N·m. */
export const torqueFor = (power: number, rpm: number) => {
  const torque = (power * 60) / (2 * Math.PI * rpm);
  return Number(Math.min(torque, 40 * Math.sqrt(power)).toPrecision(2));
};

/** Drums of a hoist are this large, mm, so that the speed at which it lifts can be told. */
export const DRUM = 25;
export const hoistLoad = (kg: number) => (kg * 9.81 * DRUM) / 1000;

export interface Settled {
  /** With a value for everything that its lines need. */
  wish: Wish;
  /** What nobody asked for, and was filled in. */
  chosen: Set<Key>;
}

/** A motor that suits an output, rpm. Very slow ones start from a motor that has gears of its own. */
const usualMotor = (output: number) =>
  output >= 600 && output < 1500 ? 3000 : output === 0 || output >= 0.5 ? 1500 : output >= 0.01 ? 30 : 1;

const usual = (w: Wish): Omit<Wish, 'what'> => {
  switch (w.what) {
    case 'watch':
      // A cage and its small balance are made for one beat.
      return {
        hours: 42,
        beats: w.tourbillon ? 28800 : w.automatic ? 28800 : 21600,
        size: 30,
        // The discs of a calendar and the hammers of a repeater need all the room behind the dial.
        seconds: !(w.perpetual || w.strikes || w.alarm),
      };
    case 'wall':
      return { hours: 192, beats: 7200, size: 240, seconds: w.beats === 3600 };
    case 'table':
      return { hours: 192, beats: 10800, size: 200, seconds: false };
    case 'gearbox': {
      const { output: out = 0 } = w;
      const alone = w.ratio !== undefined && out > 0 ? out / w.ratio : usualMotor(out);
      const input = w.input ?? alone;
      const output = w.output ?? input * (w.ratio ?? 1 / 20);
      return { input, output, load: torqueFor(w.power ?? POWER.usual, output) };
    }
    case 'watermill':
      return { size: 3600, stones: 1 };
    case 'windmill':
      return { size: 11000, stones: 2 };
  }
};

/** Fills in what was left open. */
export function settle(wish: Wish): Settled {
  const own = Object.fromEntries(
    Object.entries(wish).filter(
      ([k, v]) => k === 'what' || (v !== undefined && LINES[wish.what].includes(k as Key)),
    ),
  ) as unknown as Wish;
  const filled = { ...usual(own), ...own };
  // It shows the date itself, and a stopwatch is driven by the arbor of the seconds hand.
  if (filled.perpetual) filled.date = false;
  if (filled.stopwatch) filled.seconds = true;
  // A lift says how hard it is to turn, whatever else was said.
  if (filled.lift !== undefined) filled.load = hoistLoad(filled.lift);
  const chosen = new Set(LINES[own.what].filter((k) => own[k] === undefined && filled[k] !== undefined));
  if (filled.lift !== undefined || filled.power !== undefined) chosen.delete('load');
  // A ratio says what one speed is as soon as the other one is there.
  if (filled.ratio !== undefined) chosen.delete(own.output === undefined ? 'output' : 'input');
  return { wish: filled, chosen };
}

/**
 * Takes a wish from outside, as from a language model, and keeps only what makes sense. Null when not even
 * the kind of machine is there.
 */
export function checked(value: unknown): Wish | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const from = value as Record<string, unknown>;
  const what = WHATS.find((w) => w === from.what);
  if (!what) return null;
  const wish: Record<string, unknown> = { what };
  for (const key of LINES[what]) {
    if (!Object.hasOwn(from, key)) continue;
    const v = from[key];
    const range = RANGES[what][key];
    if (range) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < range[0] || v > range[1]) continue;
      wish[key] = key === 'stones' ? Math.round(v) : v;
    } else if (isFlag(key)) {
      if (typeof v === 'boolean') wish[key] = v;
    } else if (typeof v === 'string' && CHOICES[key]?.includes(v)) wish[key] = v;
  }
  return wish as unknown as Wish;
}

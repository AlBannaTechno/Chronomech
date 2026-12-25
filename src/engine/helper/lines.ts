import { type Key, LINES, RANGES, settle, type What, type Wish } from './wish';

/** What stands for "nobody said", in a list to choose from. */
export const ANY = 'any';

/** One thing about a machine, with the field that changes it. */
export type Line = {
  key: Key | 'what';
  label: string;
  /** Nobody asked for it, so the helper took what suits the rest. */
  chosen: boolean;
  /** Always worth showing. The others are only shown when somebody asked for them. */
  main: boolean;
} & (
  | {
      type: 'number';
      value: number;
      unit: string;
      min: number;
      max: number;
      step: number;
      whole: boolean;
      scale: number;
    }
  | { type: 'choice'; value: string; options: { value: string; label: string }[] }
  | { type: 'check'; value: boolean }
);

const NAMES: Record<What, string> = {
  watch: 'A watch',
  wall: 'A wall clock',
  table: 'A table clock',
  gearbox: 'A gearbox',
  watermill: 'A water mill',
  windmill: 'A windmill',
};
/** "a wall clock" */
export const nameOf = (what: What) => NAMES[what].toLowerCase();

const options = (names: Record<string, string>) =>
  Object.entries(names).map(([value, label]) => ({ value, label }));
const CHOICES: Partial<Record<Key, { label: string; options: { value: string; label: string }[] }>> = {
  gears: {
    label: 'Kind of gears',
    options: options({
      ...{
        [ANY]: 'What fits best',
        spur: 'Spur gears',
        helical: 'Helical gears',
        planetary: 'Planetary gears',
      },
      ...{ worm: 'A worm', bevel: 'Bevel gears' },
    }),
  },
  shafts: {
    label: 'The output is',
    options: options({
      [ANY]: 'Where it fits best',
      beside: 'Beside the motor',
      line: 'In one line',
      corner: 'Around a corner',
    }),
  },
  turning: {
    label: 'The output turns',
    options: options({ [ANY]: 'Either way', same: 'The same way as the motor', opposite: 'The other way' }),
  },
};
const CHECKS: Partial<Record<Key, string>> = {
  ...{ seconds: 'Seconds hand', date: 'Date', moon: 'Moon', reserve: 'Power reserve' },
  ...{ automatic: 'Winds itself', tourbillon: 'Tourbillon', stopwatch: 'Chronograph (stopwatch)' },
  ...{ strikes: 'Strikes the hours', alarm: 'Alarm', perpetual: 'Perpetual calendar' },
  ...{ locks: 'Holds the load when the motor stops', quiet: 'Quiet', compact: 'As small as it can be' },
};
/** Lines that most people never think of. */
const RARE: Key[] = [
  ...(['gears', 'shafts', 'turning', 'quiet', 'compact', 'locks'] as const),
  ...(['stopwatch', 'strikes', 'alarm', 'perpetual'] as const),
];

const ACROSS: Record<What, string> = {
  ...{ watch: 'Size', wall: 'Dial size', table: 'Dial size', gearbox: '' },
  ...{ watermill: 'Wheel size', windmill: 'Across the sails' },
};

/** Label, unit, how many of that unit make one of ours, and what the arrow keys add. */
function measured(
  what: What,
  key: Key,
  value: number,
): [label: string, unit: string, scale: number, step: number] | null {
  const speed = (label: string): [string, string, number, number] =>
    // Very slow shafts are easier to picture by the hour or by the day.
    value < 0.02
      ? [label, 'turns a day', 1440, 1]
      : value < 1
        ? [label, 'turns an hour', 60, 1]
        : [label, 'rpm', 1, 1];
  switch (key) {
    case 'hours':
      return what === 'watch' ? ['Runs for', 'hours', 1, 1] : ['Runs for', 'days', 1 / 24, 1];
    case 'beats':
      return ['Beats per hour', '', 1, 1800];
    case 'size':
      return what === 'watermill' || what === 'windmill'
        ? [ACROSS[what], 'm', 0.001, 0.5]
        : [ACROSS[what], 'mm', 1, what === 'watch' ? 1 : 10];
    case 'input':
      return speed('Motor speed');
    case 'output':
      return speed('Output speed');
    case 'load':
      return ['Output torque', 'N·m', 1, 1];
    case 'lift':
      return ['Lifts', 'kg', 1, 1];
    case 'stones':
      return ['Pairs of stones', '', 1, 1];
    default:
      return null;
  }
}

/** Every line of a wish, with what was left open filled in. */
export function linesOf(asked: Wish): Line[] {
  const { wish, chosen } = settle(asked);
  const { what } = wish;
  const lines: Line[] = [
    {
      key: 'what',
      type: 'choice',
      label: 'Build',
      value: what,
      options: options(NAMES),
      chosen: false,
      main: true,
    },
  ];
  for (const key of LINES[what]) {
    const base = { key, chosen: chosen.has(key), main: !RARE.includes(key) || asked[key] !== undefined };
    const value = wish[key];
    const check = CHECKS[key];
    const choice = CHOICES[key];
    const label = key === 'strikes' && what === 'watch' ? 'Chimes the time when asked' : check;
    if (label) lines.push({ ...base, type: 'check', label, value: value === true });
    else if (choice)
      lines.push({ ...base, ...choice, type: 'choice', value: typeof value === 'string' ? value : ANY });
    else if (typeof value === 'number') {
      // What hangs on a cord says how hard it is to turn.
      if (key === 'load' && wish.lift !== undefined) continue;
      const own = measured(what, key, value);
      const [least, most] = RANGES[what][key] ?? [0, 1e6];
      if (!own) continue;
      const [label, unit, scale, step] = own;
      lines.push({
        ...base,
        type: 'number',
        label,
        value: value * scale,
        unit,
        scale,
        step,
        min: least * scale,
        max: most * scale,
        whole: key === 'stones' || key === 'beats',
      });
    }
  }
  return lines;
}

/** The wish after somebody changed one of its lines. What was chosen to suit the old value is open again. */
export function changed(wish: Wish, key: Line['key'], value: number | string | boolean): Wish {
  if (key === 'what') {
    const what = value as What;
    const kept = Object.entries(wish).filter(([k, v]) => {
      if (!LINES[what].includes(k as Key)) return false;
      const range = RANGES[what][k as Key];
      // A size that suits a watch is no size for a mill.
      return (
        k !== 'size' && k !== 'beats' && (!range || (typeof v === 'number' && v >= range[0] && v <= range[1]))
      );
    });
    return { ...(Object.fromEntries(kept) as Partial<Wish>), what };
  }
  const next: Wish = { ...wish, [key]: value === ANY ? undefined : value };
  if (key === 'load' || key === 'lift') {
    delete next.power;
    delete next[key === 'load' ? 'lift' : 'load'];
  }
  // With both speeds there, the ratio has nothing left to say.
  if (key === 'output' && wish.ratio !== undefined) {
    next.input = settle(wish).wish.input;
    delete next.ratio;
  }
  if (next[key] === undefined) delete next[key];
  return next;
}

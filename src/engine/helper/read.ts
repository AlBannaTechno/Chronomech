import { N, Sentence } from './sentence';
import {
  type Gearing,
  isFlag,
  type Key,
  LINES,
  POWER,
  RANGES,
  type Shafts,
  type What,
  type Wish,
} from './wish';
import { EXTRAS, KNOWN, OTHERS, PLAIN } from './words';

export interface Reading {
  /** Null when the sentence says nothing that can be built. */
  wish: Wish | null;
  /** The kind of machine was not named, but taken from the rest. */
  guessed: boolean;
  /** Everything in it was understood, as far as can be told. */
  sure: boolean;
  /** What to say about it: typing errors that were put right, and what is left out. */
  notes: string[];
  /** Words that nothing was done with. */
  unused: string[];
  /** Something in the gallery that comes nearer than what the helper can make. */
  example?: string;
}

/** Seconds of a unit of time. */
const TIME: Record<string, number> = {
  second: 1,
  minute: 60,
  hour: 3600,
  day: 86400,
  week: 604800,
  month: 2592000,
  year: 31536000,
};
const SPAN = '(second|minute|hour|day|week|month|year)';
const RPM: Record<string, number> = { rpm: 1, rph: 1 / 60, rps: 60, rpd: 1 / 1440, hz: 60 };
const LENGTH: Record<string, number> = { mm: 1, cm: 10, m: 1000, inch: 25.4, feet: 304.8 };
const WEIGHT: Record<string, number> = { kg: 1, g: 0.001, ton: 1000, lb: 0.4536 };
const re = (text: string) => new RegExp(text.replace(/N(?![a-z])/g, N));
const exact = (v: number) => Number(v.toPrecision(6));

/** Puts everything that says how often in a few units of its own: rpm, rph, rps, rpd, vph and bps. */
function units(s: Sentence) {
  s.swap(/\bdays? and (a )?half\b/g, 'days_half');
  s.swap(/(\d+(?:\.\d+)?) days_half/g, (_, n) => `${Number(n) + 0.5} days`);
  s.swap(/\ban? days_half/g, '1.5 days');
  s.swap(/\b(\d+|one|a) and (?:a |1 )?half\b/g, (_, n) => String((Number(n) || 1) + 0.5));
  s.swap(/\btwice (a|an|per|every|each|in)\b/g, '2 times $1');
  s.swap(/\bonce (a|an|per|every|each|in)\b/g, '1 times $1');
  s.swap(/\bnewton ?m\b/g, 'nm');
  s.swap(/\bhalf an? (kw|hp|kg|m)\b/g, '0.5 $1');
  s.swap(/(\d) x(?! ?\d)/g, '$1 times');
  s.swap(/\bform (?=\d)/g, 'from ');
  s.swap(/(\d( rpm)?) too (?=\d)/g, '$1 to ');
  const each = '(?:per|an?|each|every|in an?|in 1|1)';
  const letter = (unit: string) =>
    unit === 'second' ? 's' : unit === 'minute' ? 'm' : unit === 'hour' ? 'h' : 'd';
  // "ticks twice a second", "2 beats per second", "18000 beats an hour"
  s.swap(
    new RegExp(`\\b(ticks?|beats?|swings?)( [a-z]+)? ${N} times ${each} (second|minute|hour)\\b`, 'g'),
    (_, verb, __, n, unit) => `${verb} ${n} bp${letter(unit as string)}`,
  );
  s.swap(
    new RegExp(`\\b${N} (?:half )?(?:ticks?|beats?|swings?) ${each} (second|minute|hour)\\b`, 'g'),
    (_, n, unit) => `${n} bp${letter(unit as string)}`,
  );
  s.swap(new RegExp(`\\b${N} (?:ticks?|beats?|swings?)(?= [^s])`, 'g'), '$1 bph');
  s.swap(new RegExp(`\\bbeats? ${N} (?:times )?${each} hour\\b`, 'g'), '$1 bph');
  s.swap(/\bvph\b/g, 'bph');
  // "wound once a week"
  s.swap(
    new RegExp(`\\b(wind(?:ing|s)?|wound)((?: [a-z]+){0,3}) ${N} times ${each} ${SPAN}\\b`, 'g'),
    (_, verb, between, n, unit) => `${verb}${between} every ${exact(1 / Number(n))} ${unit}s`,
  );
  s.swap(
    new RegExp(`\\b(wind(?:ing|s)?|wound)((?: [a-z]+){0,3}) (?:every|each) ${SPAN}\\b`, 'g'),
    '$1$2 every 1 $3',
  );
  s.swap(/\bweekly\b/g, 'every 1 week');
  s.swap(/\bdaily\b/g, 'every 1 day');
  // "one turn every 10 seconds"
  s.swap(
    new RegExp(
      `\\b(?:1 times|(?:an? |1 )?turns?(?: around| round)?(?: 1 times)?) (?:every|in|per|each) ${N} (second|minute|hour)s?\\b`,
      'g',
    ),
    (_, n, unit) => `${exact(60 / (Number(n) * (TIME[unit as string] as number)))} rpm`,
  );
  s.swap(
    new RegExp(`\\ban? turns? ${each} (second|minute|hour|day)\\b`, 'g'),
    (_, unit) => `1 rp${letter(unit as string)}`,
  );
  s.swap(
    new RegExp(`\\b${N} times ${each} (second|minute|hour|day)\\b`, 'g'),
    (_, n, unit) => `${n} rp${letter(unit as string)}`,
  );
  s.swap(
    new RegExp(`\\bturns?(?: around| round)? ${each} (second|minute|hour|day)\\b`, 'g'),
    (_, unit) => `rp${letter(unit as string)}`,
  );
  // "a week", "half a day", "half an hour"
  s.swap(new RegExp(`\\bhalf (?:an? )?${SPAN}\\b(?! pendulum)`, 'g'), '0.5 $1');
  s.swap(
    new RegExp(
      `(?<!${N} seconds? )\\b(?:an?|one|whole|full|entire|1)( whole| full| entire)? (week|day|month|year|hour)\\b`,
      'g',
    ),
    (...m) => `1 ${m.find((p) => /^(week|day|month|year|hour)$/.test(p ?? ''))}`,
  );
}

/** Whether what stands just before a place says that it is not wanted. */
const denied = (before: string) =>
  /\b(no|not|never|without|dont|skip|minus|except|cannot|neither|nor)( (a|an|any|the|need|want|have|show|be|use|like|of|please))*( [a-z]+){0,2}( (or|nor)( [a-z]+){0,2})* $/.test(
    before,
  ) || /\bwithout( (a|an|any|the))?( [a-z]+){1,2} and( (a|an|any|the))? $/.test(before);

/** Whether something is wanted, not wanted, or not spoken of. */
function flag(s: Sentence, pattern: RegExp): boolean | undefined {
  let said: boolean | undefined;
  for (let i = 0; i < 4; i++) {
    const at = s.rest.search(pattern);
    if (at < 0) break;
    // "without a date" leaves nothing of the word behind, but the "without" may count for what follows.
    said ??= !denied(
      ` ${s.rest
        .slice(0, at)
        .split(/[,·](?! or| and| nor)/)
        .at(-1)
        ?.trim()} `.replace(/^ {2}$/, ' '),
    );
    s.take(pattern, 'it');
  }
  return said;
}

type Role = 'input' | 'output' | null;
const IN = '(?:motor|engine|input|in|driven|from|source|drives|drive)';
const OUT =
  '(?:output|out|to|into|drum|wheel|shaft|needs?|gives?|get|table|roller|load|mixer|wants?|down|at the end|result)';

/** Speeds, and which end of the gearbox each belongs to. */
function speeds(s: Sentence, gears: boolean): { input?: number; output?: number } {
  const unit = '(rpm|rph|rps|rpd|hz)';
  const other =
    '(?! ?(?:days?|hours?|weeks?|months?|years?|minutes?|seconds?|mm|cm|m|inch|feet|nm|ncm|kg|g|w|kw|hp|times|percent|bph|bps|degrees|to 1)\\b)';
  // "Input 100, output 25"
  if (gears)
    s.swap(
      new RegExp(
        `\\b(input|output)((?: speed| of| is| at)*) ${N}(?![\\d.])(?= *(?:$|,|output|input|and |to ))`,
        'g',
      ),
      '$1$2 $3 rpm',
    );
  s.take(/\b[2-9] shafts?\b/);
  const pair = s.take(
    re(
      `(?:from |between )?N(?: ${unit})?(?: [a-z]+){0,2}?(?: down| up)? (?:to|into|and|gives|becomes|makes|out)(?: (?:about|only|around|just|an?|output|of|at|the))* N(?: ${unit}| (?=[a-z]*))${other}`,
    ),
  );
  if (pair) {
    const [, a, first, b, second] = pair;
    const wide = Math.max(Number(a), Number(b)) / Math.min(Number(a), Number(b));
    const one = Math.min(Number(a), Number(b)) === 1 && !first && !second;
    if ((first || second || (gears && !one)) && Number.isFinite(wide)) {
      const [x, y] = [RPM[first ?? second ?? 'rpm'] as number, RPM[second ?? first ?? 'rpm'] as number];
      const [from, to] = [exact(Number(a) * x), exact(Number(b) * y)];
      // "output 50 rpm and input 3000 rpm"
      const back =
        /\b(output|out|load)( [a-z]+){0,3} $/.test(s.rest.slice(0, pair.index + 1)) ||
        /^·? ?(at the )?input\b/.test(s.rest.slice(pair.index + 3));
      return back ? { input: to, output: from } : { input: from, output: to };
    }
    // It was something else, such as "20 to 1".
    s.rest = s.rest.slice(0, pair.index) + pair[0] + s.rest.slice(pair.index).replace(/^ ?· ?/, '');
  }
  const found: { rpm: number; role: Role }[] = [];
  for (let i = 0; i < 4; i++) {
    const m = s.take(
      new RegExp(
        `((?:[a-z]+ ){0,6})${N} ${unit}\\b((?: (?:at the |on the |of the |for the |a )?(?:in|input|motor|engine|out|output)\\b)?)`,
      ),
    );
    if (!m) break;
    const [, before = '', value, u, after = ''] = m;
    const words = before.trim().split(' ').reverse();
    const near = words.findIndex((w) => new RegExp(`^${IN}$|^${OUT}$`).test(w));
    const ahead = near < 0 ? '' : (words[near] as string);
    const behind = after.trim().split(' ').at(-1) ?? '';
    // What stands right next to the number counts before what stands further away.
    const word = near === 0 || !behind ? ahead : behind;
    // "Reduce 1500 rpm" speaks of what goes in.
    const changed =
      /\b(slow\w*|reduc\w*|speed\w*|gear\w*|step\w*|increas\w*|turn)( up| down)?( the| a| an)? $/.test(
        before,
      );
    const role: Role =
      changed && !after
        ? 'input'
        : new RegExp(`^${IN}$`).test(word)
          ? 'input'
          : new RegExp(`^${OUT}$`).test(word)
            ? 'output'
            : null;
    found.push({ rpm: exact(Number(value) * (RPM[u as string] as number)), role });
    // Kept, because other rules read them as well.
    s.rest = s.rest.replace(
      '·',
      `${near >= 0 && near < 6 ? words.slice().reverse().join(' ') : before.trim()} ·`,
    );
  }
  const [a, b] = found;
  if (!a) return {};
  if (!b) return { [a.role ?? 'output']: a.rpm };
  if (a.role === b.role) return { input: a.rpm, output: b.rpm };
  return a.role === 'output' || b.role === 'input'
    ? { input: b.rpm, output: a.rpm }
    : { input: a.rpm, output: b.rpm };
}

/** Turns of the output for one of the input. */
function ratio(s: Sentence): number | undefined {
  const parts: Record<string, number> = { half: 2, third: 3, quarter: 4, fifth: 5, tenth: 10, '0.5': 2 };
  const slows = s.has(/\b(reduc\w*|slow\w*|gear(ed)? down|step\w* down|less)\b/);
  const colon =
    s.take(/(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)/) ??
    s.take(re('N to 1(?= |$)(?! (?:rp|b))')) ??
    s.take(/ (1) to (\d+(?:\.\d+)?)(?= )/);
  if (colon) {
    const [a, b] = [Number(colon[1]), Number(colon[2] ?? 1)];
    return slows && a < b ? a / b : b / a;
  }
  const speed = '(?: (?:the|of|its|that|input|motor|as))* ?(?:speed|fast|quick|rpm)?';
  const part = s.take(
    new RegExp(
      `\\b(half|third|quarter|fifth|tenth|0\\.5)(?= (?:of the |the |of |as |its |motor |input )*(?:speed|fast|quick))${speed}`,
    ),
  );
  if (part) return 1 / (parts[part[1] as string] as number);
  const percent = s.take(re('N percent(?: of)?(?: the)? speed'));
  if (percent) return Number(percent[1]) / 100;
  s.swap(/\b(twice|double)\b/g, '2 times');
  s.swap(/\btriple\b/g, '3 times');
  const less =
    s.take(re('N (?:times|x)(?: as)? (?:slower|slow|less|reduction)')) ??
    s.take(re('(?:ratio|reduction)(?: of| is)? (?:about )?N(?: times)?(?! (?:rp|to))'));
  if (less) return 1 / Number(less[1]);
  const more = s.take(re('N (?:times|x)(?: as)? (?:the )?(?:faster|fast|quicker|quick|speed|rpm)'));
  if (more) return Number(more[1]);
  const factor = s.take(
    re('\\bby (?:a factor (?:of )?)?N(?: times)?(?! ?(?:rp|to|mm|cm|m|kg|nm|w|kw|days?|hours?|hz)\\b)'),
  );
  if (factor) return slows ? 1 / Number(factor[1]) : Number(factor[1]);
  const by = s.take(
    re(
      '(slow\\w*|reduc\\w*|speeds?|increas\\w*|step\\w*)((?: [a-z]+){0,4}) (?:by )?(?:a factor (?:of )?)?N(?: times)?(?! ?(?:rp|to|mm|cm|m|kg|nm|w|kw|days?|hours?|hz)\\b)',
    ),
  );
  if (by)
    return /^(slow|reduc)/.test(by[1] as string) || /\bdown\b/.test(by[2] as string)
      ? 1 / Number(by[3])
      : Number(by[3]);
  const times = s.take(re('N times'));
  if (times && (slows || s.has(/\b(speed\w*|increas\w*|up)\b/)))
    return slows ? 1 / Number(times[1]) : Number(times[1]);
  if (s.take(/\b(at )?(the )?same speed\b/)) return 1;
  return undefined;
}

const GEARS: [Gearing, RegExp][] = [
  ['planetary', /\b(planetary|epicyclic|planet|sun and planets?)( (gears?|gearbox|stage))?\b/],
  ['worm', /\bworm( (gears?|drive|gearbox|wheel))*\b/],
  ['bevel', /\b(bevel|mitre|miter|conical|cone)( (gears?|gearbox))?\b/],
  ['helical', /\b(helical|slanted|skew|slanting)( (gears?|gearbox|teeth))?\b/],
  ['spur', /\b(spur|straight (cut )?(teeth|gears?)|plain gears|ordinary gears)( (gears?|gearbox))?\b/],
];
const SHAFTS: [Shafts, RegExp][] = [
  ['corner', /\b((at |around |round )?(a |the )?(right angles?|corner|90 degrees)|perpendicular|sideways)\b/],
  ['line', /\b((in |on )(a |one |the same |straight )*(line|axis)|coaxial|concentric|straight through)\b/],
  ['beside', /\b(side by side|parallel( shafts?)?|next to each other|offset)\b/],
];

function gearWish(s: Sentence, wish: Wish, gears: boolean) {
  for (const [type, pattern] of GEARS) if (flag(s, pattern)) wish.gears ??= type;
  for (const [shafts, pattern] of SHAFTS) if (flag(s, pattern)) wish.shafts ??= shafts;
  if (
    flag(
      s,
      /\b((self|auto) ?locking|holds?( up)? (the|its|a)? ?(load|weight|position)|(turn|run|slip|fall|roll|drive|slide)s? back|stays? (put|where it is)|(non|not) reversible|irreversible|brakes? itself)\b/,
    ) !== undefined
  )
    wish.locks = true;
  if (
    s.take(
      /\b((the |in |in the )*(opposite|other|reversed) (ways?|directions?|sense)|opposite|revers(e|es|ed|ing)( (the |its )?(direction|turn|sense))?|counter turning|backwards)\b/,
    )
  )
    wish.turning = 'opposite';
  else if (s.take(/\b(the |in the )*same (way|direction|sense)\b/)) wish.turning = 'same';
  if (
    flag(s, /\b(quiet(ly|er)?|silent(ly)?|silence|noiseless|low noise|(no|without|little|less) noise)\b/) !==
    undefined
  )
    wish.quiet = true;

  const torque = s.take(re('(?:torque (?:of )?)?N (nm|ncm|n cm|kg cm)(?: (?:of )?torque)?'));
  if (torque)
    wish.load = exact(
      Number(torque[1]) *
        ({ nm: 1, ncm: 0.01, 'n cm': 0.01, 'kg cm': 0.0981 }[torque[2] as string] as number),
    );
  const power = s.take(re('N (w|kw|hp)(?= |$)(?: (?:motor|engine|power))?'));
  if (power)
    wish.power = exact(Number(power[1]) * ({ w: 1, kw: 1000, hp: 745.7 }[power[2] as string] as number));
  const lift = s.take(
    re(
      '(?:(?:lifts?|lifting|raises?|hoists?|winch|pulls?)(?: [a-z]+){0,3} )?N (kg|ton|lb|g)(?= |$)(?: (?:load|weight|bucket|box))?',
    ),
  );
  if (lift) wish.lift = exact(Number(lift[1]) * (WEIGHT[lift[2] as string] as number));
  if (
    s.take(
      /\b(heavy|high|hard|big|large|lots? of|a lot of) ?(loads?|duty|torque|power|work|weight|machine)?\b|\b(strong|powerful|sturdy)\b/,
    )
  )
    wish.power ??= (wish.load ?? wish.lift) ? undefined : POWER.heavy;
  if (s.take(/\b(light|low|tiny|small|little) (loads?|duty|torque|power|work|motor)\b|\b(toy|model)\b/))
    wish.power ??= (wish.load ?? wish.lift) ? undefined : POWER.light;

  const { input, output } = speeds(s, gears);
  if (input !== undefined) wish.input = input;
  if (output !== undefined) wish.output = output;
  if (input === undefined || output === undefined) {
    const r = ratio(s);
    if (r !== undefined && Number.isFinite(r) && r > 0) wish.ratio = exact(r);
  }
  if (flag(s, /\b(compact|small(er)?|tiny|little|mini|space saving|tight)\b/)) wish.compact = true;
}

/** A pendulum of a length, mm, in beats an hour. A common one is taken when it is that near. */
function beatsOf(length: number): number {
  const beats = 3600 / (Math.PI * Math.sqrt(length / 9810));
  return (
    [3600, 5400, 7200, 9000, 10800, 14400].find((b) => Math.abs(b / beats - 1) < 0.02) ?? Math.round(beats)
  );
}

/** What fits into one watch or clock together, for somebody who wants it all. */
const EASY: Key[] = ['date', 'moon', 'reserve'];

function timeWish(s: Sentence, wish: Wish, extras: string[]) {
  const watch = wish.what === 'watch';
  // How well it keeps time is not how long it runs.
  if (
    s.take(
      re(
        '(?:accurate|exact|precise|within|loses?|gains?|error)(?: [a-z]+){0,3} N (?:seconds?|minutes?)(?: (?:per|an?|1|in 1|each|every) ?(?:day|week|month))?',
      ),
    )
  )
    void 0;
  s.take(re('N seconds? (?:per|an?|1|each|every) ?(?:day|week|month)'));
  if (s.has(/\bpendulum\b/)) {
    const long =
      s.take(re('pendulum(?: (?:of|that|is|about|a|with|long|length))* N (mm|cm|m|inch|feet)(?: long)?')) ??
      s.take(re('N (mm|cm|m|inch|feet)(?: long)? pendulum'));
    if (long) wish.beats = beatsOf(Number(long[1]) * (LENGTH[long[2] as string] as number));
    if (s.take(/\bhalf seconds? pendulum\b/)) wish.beats = 7200;
    else if (s.take(/\b((1|one|a) seconds?|seconds) pendulum\b/)) wish.beats = 3600;
  }
  const beats = s.take(
    re('(?:(?:ticks?|beats?|swings?|balance|frequency|at)(?: [a-z]+)? )?N (bph|bps|bpm|hz)(?= |$)'),
  );
  if (beats)
    wish.beats ??= Math.round(
      Number(beats[1]) * ({ bph: 1, bps: 3600, bpm: 60, hz: 7200 }[beats[2] as string] as number),
    );
  const bare = watch && s.take(/\b(14400|18000|19800|21600|25200|28800|36000)\b/);
  if (bare) wish.beats ??= Number(bare[1]);

  // "a power reserve of 72 hours" is how long it runs, and "a power reserve" is a hand.
  const run = s.take(
    re(
      `(?:(?:power |running )?reserve(?: (?:of|is|for|about|at|least))* |(?:running|run) time(?: of)? |(?:runs?|running|goes|going|lasts?|works?|wind(?:ing|s)?|wound|every)(?: [a-z]+){0,3} )?N ${SPAN}s?(?= |$)(?: (?:power |running )?(?:reserve|run|running time))?`,
    ),
  );
  if (run) wish.hours = exact((Number(run[1]) * (TIME[run[2] as string] as number)) / 3600);

  if (s.take(/\b(only|just) (hours?|1 hour) and minutes?\b|\bhours? and minutes? only\b/))
    wish.seconds = false;
  const all = s.take(
    /\b(with )?(all|every|full of|lots of|many) (the |possible )?(complications?|displays?|extras|functions|features)\b|\bwith everything\b|\b(very )?complicated\b/,
  );
  const flags: [Key, RegExp][] = [
    // A plain calendar is a date, so the clever one is looked for first.
    ['perpetual', /\b(perpetual|annual|full|triple) (calendar|date)\b/],
    ['date', /\b((big |large |small )?date( window| display)?|calendar|day of 1 month)\b/],
    ['moon', /\b(phases? of (the )?)?moon( ?phases?| display| hand)?\b/],
    [
      'reserve',
      /\b((power|running) reserve|reserve|how long (it|the watch|the clock) (still |will )?(runs?|goes|lasts?|has left))( (hand|display|indicator|gauge))?\b/,
    ],
    ['tourbillon', /\b(tourbillon|(turning|rotating) cage)\b/],
    ['alarm', /\balarm( clock| watch)?\b|\bwakes? me( up)?\b/],
    ['stopwatch', /\b(chronographs?|stop ?watch( function)?)\b/],
    [
      'strikes',
      /\b((minute|quarter) repeater|repeater|(westminster )?chim(es?|ing)|(strikes?|striking|sounds?|rings?)( (on )?(the |every |each |a )?(full )?(hours?|quarters?|bells?|gongs?|time))*|bells?|gongs?)\b/,
    ],
  ];
  for (const [key, pattern] of flags) {
    const said = flag(s, pattern);
    if (said !== undefined || (all && EASY.includes(key)))
      (wish as unknown as Record<string, boolean>)[key] = said ?? true;
  }
  if (all) wish.seconds = true;
  const seconds = flag(
    s,
    /\b(small |centre |center |central |sweep |running |sub |big )?seconds?( (hand|dial|pointer))?\b/,
  );
  if (seconds !== undefined) wish.seconds = seconds;
  const wound = s.take(
    /\b(hand|hands|manual(ly)?|manually) (wound|wind|winding|winds?)\b|\b(wind|wound|winding|wind it) (by hand|manually|myself|with a crown)\b|\bmanual\b/,
  );
  const self = flag(s, /\b(automatic(ally)?|self ?winding|winds? itself|rotor)( (winding|watch(?= )))?\b/);
  if (self !== undefined || wound) wish.automatic = self ?? false;
  if (wish.automatic && !watch) {
    delete wish.automatic;
    extras.push('Automatic winding needs a wrist that moves, so it is for watches only.');
  }
  if (wish.stopwatch && !watch) {
    delete wish.stopwatch;
    extras.push('A chronograph is for watches only.');
  }
  if (wish.tourbillon && !watch) {
    delete wish.tourbillon;
    extras.push('A tourbillon is for watches only.');
  }
}

/** Across a plate, a dial, a wheel or sails, mm: small, usual words for large, and a pocket watch. */
const SIZES: Record<What, [small: number, large: number] | null> = {
  ...{ watch: [26, 36], wall: [160, 340], table: [150, 280], gearbox: null },
  ...{ watermill: [2400, 5000], windmill: [7000, 18000] },
};

function sizeWish(s: Sentence, wish: Wish) {
  const sizes = SIZES[wish.what];
  if (!sizes) return;
  // The height of a case, or how thick a watch is, is not what the helper sizes.
  s.take(re('N (?:mm|cm|m|inch|feet) (?:tall|high|thick|deep)'));
  const long = s.take(
    re(
      '(?:diameter(?: of)? |size(?: of)? )?N (mm|cm|m|inch|feet)(?= |$)(?: (?:x|by|times) N(?: (?:mm|cm|m|inch|feet))?)?(?: (?:across|wide|diameter|in diameter|large|big|dial|wheel|sails))*',
    ),
  );
  if (long) wish.size = exact(Number(long[1]) * (LENGTH[long[2] as string] as number));
  if (s.take(/\bpocket\b/)) wish.size ??= 44;
  if (s.take(/\b(small(er)?|tiny|little(?! bit)|mini|ladies|compact|thin|slim)\b/)) wish.size ??= sizes[0];
  if (s.take(/\b(large|big(ger)?|huge|great|giant)\b/)) wish.size ??= sizes[1];
}

/** The noun that says what is wanted. The first one counts: a gearbox for a windmill is a gearbox. */
const KINDS: [What, RegExp][] = [
  ['windmill', /\b(windmill|wind mill|mill( [a-z]+){0,4} (wind|sails)|(wind|sails?)( [a-z]+){0,3} mill)\b/],
  [
    'watermill',
    /\b(watermill|water mill|water wheel|mill( [a-z]+){0,4} (water|river|stream)|(water|river|stream)( [a-z]+){0,3} mill)\b/,
  ],
  [
    'table',
    /\b(table|mantel|mantle|desk|shelf|bedside|carriage|bracket|small table|alarm) (clock|timepiece)\b|\bclock( [a-z]+){0,4} (table|desk|shelf|mantel|mantle|fireplace)\b/,
  ],
  [
    'wall',
    /\b((wall|grandfather|grandmother|longcase|long case|regulator|cuckoo|pendulum|hanging|kitchen) )?clock( [a-z]+){0,4} wall\b|\b(wall|grandfather|grandmother|longcase|long case|regulator|cuckoo|pendulum|hanging|kitchen) clock\b|\bregulator\b/,
  ],
  [
    'watch',
    /\b((pocket|wrist|hand|dress|diver?s?) )?watch\b|\btourbillon\b|\b(chronograph|stop ?watch|minute repeater)\b/,
  ],
  ['wall', /\bclock\b/],
  [
    'gearbox',
    /\b(gear ?box|gear (reducer|drive|train|unit)|gearing|(speed )?reducer|transmission|winch|hoist|gear motor|angle drive)\b/,
  ],
];
/** Words that only fit one kind, when no noun is there. */
const HINTS: [What, RegExp][] = [
  [
    'gearbox',
    /\b(gears?|rpm|rph|rps|rpd|motor|input|output|ratio|torque|nm|worm|planetary|bevel|helical|kw|hp|lifts?)\b|\d:\d|\b(times|twice|half|double|triple|same|slower|faster)\b.*\b(fast|slow|slower|faster|quick|speed)\b|\bspeed\b.*\b(factor|by) /,
  ],
  [
    'windmill',
    /\b(wind|sails?)\b.*\b(grind\w*|flour|grain|corn|wheat)\b|\b(grind\w*|flour|grain|corn|wheat)\b.*\b(wind|sails?)\b/,
  ],
  ['watermill', /\b(grind\w*|flour|grain|corn|wheat|millstones?|mill)\b/],
  ['watch', /\b(wrist|automatic|self winding|chronograph|stop ?watch)\b/],
  ['wall', /\b(pendulum|tells? the time|timepiece|(shows?|display) (me )?the time)\b/],
  ['gearbox', /\b(turns?|shaft|speed)\b.*\b(shaft|right angle|corner|opposite|slowly|direction)\b/],
];

/** The first noun in the sentence that names a machine, and otherwise what the other words point to. */
function kindOf(s: Sentence): { what: What; guessed: boolean } | null {
  let first: { what: What; at: number; pattern: RegExp } | null = null;
  for (const [what, pattern] of KINDS) {
    const at = s.rest.search(pattern);
    if (at >= 0 && (!first || at < first.at)) first = { what, at, pattern };
  }
  if (first) {
    const found = first.pattern.exec(s.rest)?.[0] ?? '';
    // Words between the two halves of a name stay, because they can say something else.
    s.take(
      first.pattern,
      `· ${found
        .split(' ')
        .filter(
          (w) =>
            !/^(clock|watch|wall|table|mill|wind|water|river|stream|sails?|desk|shelf|mantel|mantle|watermill|windmill|grandfather|grandmother|longcase|gear|box|gearbox|winch|hoist|tourbillon|pendulum|kitchen|hanging|regulator)$/.test(
              w,
            ),
        )
        .join(' ')}`,
    );
    if (/tourbillon/.test(found)) s.rest += 'tourbillon ';
    if (/winch|hoist/.test(found)) s.rest += 'hoist ';
    if (/pocket/.test(found) && !/\bpocket\b/.test(s.rest)) s.rest += 'pocket ';
    if (/grandfather|longcase|long case|grandmother|regulator/.test(found)) s.rest += 'seconds pendulum ';
    return { what: first.what, guessed: false };
  }
  const hint = HINTS.find(([, pattern]) => s.has(pattern));
  return hint ? { what: hint[0], guessed: true } : null;
}

const LIMITS: Partial<Record<Key, (least: string, most: string) => string>> = {
  hours: (a, b) => `It can run for ${a} hour to ${b} hours`,
  beats: (a, b) => `It can beat ${a} to ${b} times an hour`,
  size: (a, b) => `It can be ${a} to ${b} mm across`,
  stones: (a, b) => `A mill can have ${a} or ${b} pairs of stones`,
  input: (a, b) => `The motor can turn ${a} to ${b} rpm`,
  output: (a, b) => `The output can turn ${a} to ${b} rpm`,
  ratio: () => 'The two speeds are too far apart',
  load: (a, b) => `The load can be ${a} to ${b} N·m`,
  power: (a, b) => `The power can be ${a} to ${b} W`,
  lift: (a, b) => `It can lift ${a} to ${b} kg`,
};

/** Takes the nearest number that can be made in place of one that cannot, and says so. */
function within(wish: Wish, notes: string[]) {
  for (const [key, range] of Object.entries(RANGES[wish.what]) as [Key, readonly [number, number]][]) {
    const v = wish[key];
    if (typeof v !== 'number' || (v >= range[0] && v <= range[1])) continue;
    const near = v < range[0] ? range[0] : range[1];
    if (v > 0) (wish as unknown as Record<string, number>)[key] = near;
    else delete wish[key];
    const [a, b, taken] = [...range, near].map((n) =>
      n.toLocaleString('en', { maximumFractionDigits: 6 }),
    ) as [string, string, string];
    notes.push(
      `${LIMITS[key]?.(a, b) ?? 'That number does not fit'}, so I ${v > 0 ? `took ${taken}` : 'left it out'}.`,
    );
  }
}

/** Reads what somebody wants to build. It never fails: what it cannot read, it says. */
export function read(text: string): Reading {
  const s = new Sentence(text);
  const notes = s.fixed.map(([wrong, right]) => `I read “${wrong}” as “${right}”.`);
  // Looking at something is not wearing it.
  s.swap(
    /\b(to|can|could|and|we|i|you) watch (?=(it|the|a|how|them|its|my|every|gears|while)\b)/g,
    '$1 see ',
  );
  units(s);

  const measured = s.has(/\d (rpm|rph|rps|rpd|nm|kw|w|kg)\b|\d:\d|\d times (faster|slower)|\bratio\b/);
  const before = s.rest;
  const kind = kindOf(s);
  const other = OTHERS.find((o) => o.is.test(before));
  if (
    other &&
    !(measured && (!kind || kind.what === 'gearbox')) &&
    (other.example || !kind || kind.guessed)
  ) {
    const near = other.example
      ? 'There is one in the gallery that you can open and change.'
      : 'It is not one of the machines that I know.';
    return {
      wish: null,
      guessed: false,
      sure: false,
      unused: [],
      notes: [`I cannot make ${other.text} from a sentence. ${near}`],
      example: other.example,
    };
  }
  if (!kind) return { wish: null, guessed: false, sure: false, notes, unused: [] };

  const wish: Wish = { what: kind.what };
  const extras: string[] = [];
  for (const extra of EXTRAS) {
    // Speeds and belts are only something to miss on a gearbox, and "strikes" only on a clock.
    if (extra.is.test(s.rest) && !(extra.electric && kind.what === 'gearbox')) {
      while (s.take(extra.is));
      extras.push(`${extra.text} is not something that I can make, so I left it out.`);
    }
  }
  if (kind.what === 'gearbox') gearWish(s, wish, true);
  else if (kind.what === 'watermill' || kind.what === 'windmill') {
    const stones =
      s.take(re('N (?:pairs? of )?(?:mill)?(?:stones?|pairs?)(?: of stones)?')) ??
      s.take(/\b(a|single|double) pair of stones\b/);
    if (stones) wish.stones = Number(stones[1]) || (stones[1] === 'double' ? 2 : 1);
  } else timeWish(s, wish, extras);
  sizeWish(s, wish);
  within(wish, notes);
  for (const key of Object.keys(wish) as (keyof Wish)[])
    if (key !== 'what' && (wish[key] === undefined || !LINES[wish.what].includes(key))) delete wish[key];

  const { words, numbers } = leftOver(s, wish.what);
  const unused = [...numbers, ...words];
  if (unused.length > 0) extras.push(`I did nothing with ${quoted(unused)}.`);
  const said = Object.keys(wish).filter(
    (k) => k !== 'what' && (!isFlag(k as Key) || wish[k as Key] !== undefined),
  ).length;
  const sure = !kind.guessed
    ? numbers.length === 0 && words.length <= 2
    : (said > 0 || /mill/.test(kind.what)) && numbers.length === 0 && unused.length <= 1;
  return { wish, guessed: kind.guessed, sure, notes: [...notes, ...extras], unused };
}

const quoted = (words: string[]) => {
  const all = words.slice(0, 5).map((w) => `“${w}”`);
  const last = all.pop();
  return all.length ? `${all.join(', ')} and ${last}` : `${last}`;
};

/** Words of a kind that only repeat what it is. */
const OWN: Record<What, RegExp> = {
  watch:
    /^(watch|pocket|wrist|hand|hands|hours?|minutes?|balance|spring|mainspring|winding|wound|beats?|gears?|wear|dress|divers?|diver|size|across|it)$/,
  wall: /^(clock|wall|pendulum|weight|weights|hands?|hours?|minutes?|driven|beats?|ticks?|ticking|swings?|winding|wound|gears?|size|across|dial|it)$/,
  table:
    /^(clock|table|pendulum|spring|mainspring|hands?|hours?|minutes?|beats?|ticks?|winding|wound|gears?|size|across|dial|it)$/,
  gearbox:
    /^(hand|crank|electric|steady|gears?|gearbox|motor|engine|shafts?|rpm|turns?|input|output|ratio|reduction|reducer|speed|speeds|torque|power|load|drum|hoist|winch|lifts?|raises?|faster|slower|reduces?|reducing|slows?|teeth|direction|it|angle|across)$/,
  watermill:
    /^(mills?|overshot|water|river|stream|wheel|grinds?|grinding|grain|flour|corn|wheat|stones?|millstones?|gears?|bread|across|it)$/,
  windmill:
    /^(mills?|wind|sails?|grinds?|grinding|grain|flour|corn|wheat|stones?|millstones?|gears?|bread|dutch|across|it)$/,
};

/** What nobody has read: numbers first, because they always mean something. */
function leftOver(s: Sentence, what: What) {
  const rest = s.rest.split(/[ ,·]+/).filter(Boolean);
  const numbers = rest.flatMap((w, i) => {
    if (!/^\d/.test(w)) return [];
    const next = rest[i + 1] ?? '';
    return [/^[a-z]/.test(next) && !PLAIN.has(next) ? `${w} ${next}` : w];
  });
  const words = rest.filter(
    (w, i) =>
      /^[a-z]{3,}/.test(w) &&
      !OWN[what].test(w) &&
      w !== 'without' &&
      (!PLAIN.has(w) || (KNOWN.has(w) && w.length > 5)) &&
      !/^\d/.test(rest[i - 1] ?? ''),
  );
  return { numbers, words: [...new Set(words)] };
}

import { type Findable, search } from '../searching';

/** A technical word in plain language. */
export interface Term extends Findable {
  /** The word as it is looked up. */
  label: string;
  /** What it means, in at most three short sentences. */
  text: string;
  /** Names of lines in the panels that mean this too. A star stands for whatever follows. */
  lines?: string[];
}

const term = (label: string, text: string, lines: string[] = [], words = ''): Term => ({
  ...{ label, text, lines, words },
});

/** The words that somebody needs who builds a first gearbox or watch here, in the order of the alphabet. */
export const TERMS: Term[] = [
  term(
    'Arbor',
    'A round bar that turns, also called an axle or a shaft. Everything that sits on it turns with it.',
    ['Arbors', 'On arbor'],
    'axle shaft staff spindle',
  ),
  term(
    'Balance',
    'The small wheel in a watch that swings to and fro. It does what the pendulum does in a clock: each swing takes the same time.',
    ['Balance radius', 'Balance height'],
    'wheel oscillator hairspring',
  ),
  term(
    'Barrel',
    'The round box that holds the mainspring of a watch. It turns slowly and drives all the other wheels.',
    ['Barrel radius', 'Barrel height', 'Turns of the barrel'],
    'drum spring box',
  ),
  term(
    'Base',
    'The slab on the table that a standing machine is fixed to. One or two legs carry the machine, or a board behind it when a pendulum has to swing.',
    ['Gap to the machine', 'Slab', 'Carried by'],
    'stand foot plinth legs',
  ),
  term(
    'Bearing',
    'The place where an arbor turns: a smooth hole in a plate, often lined with a red jewel in a watch.',
    ['Turns in', 'Load on *', 'Pressure in the hole'],
    'pivot hole jewel support',
  ),
  term(
    'Beats per hour',
    'How often a watch ticks in an hour. 18,000 is five ticks a second, 28,800 is eight. More beats keep better time, but the spring runs down sooner.',
    ['Beats'],
    'bph vph tick frequency rate hertz',
  ),
  term(
    'Bending of an arbor',
    'How far the arbor gives way under the push of its gears and belts, and how far one end turns against the other. A thicker arbor does both much less.',
    ['Bends by', 'Stress in it', 'Twists by'],
    'deflection stiffness flex',
  ),
  term(
    'Bending stress',
    'How hard the metal at the foot of a tooth is strained when the tooth is pushed, shocks included. Wider or larger teeth bring it down. MPa is the unit.',
    [],
    'strength load tooth root mpa megapascal',
  ),
  term('Bob', 'The heavy disc at the lower end of a pendulum.', ['Bob radius'], 'pendulum weight'),
  term(
    'Bridge',
    'A strip that stands on the plate and holds the upper ends of some arbors.',
    ['Arm width'],
    'cock support',
  ),
  term(
    'Carrier',
    'The frame that holds the planets of a planetary gear. It goes around with them.',
    ['Stands still'],
    'planetary epicyclic cage arm',
  ),
  term(
    'Case',
    'The metal ring that a watch sits in, with a crown on its edge. One for the pocket has a loop for a chain. One for the wrist has four lugs that hold a strap.',
    ['Made for', 'Diameter outside', 'Height of the case'],
    'housing shell lugs strap bow bezel wristwatch pocket',
  ),
  term(
    'Click and ratchet',
    'A wheel with slanted teeth and a small catch. It turns one way and is held the other way, so that a wound spring stays wound.',
    ['Teeth of the ratchet'],
    'pawl catch winding',
  ),
  term(
    'Count wheel',
    'A wheel with notches further and further apart. A lever rides on its edge, and the hammer strikes until it falls into the next notch. It does not look at the hands, so it can get out of step with them.',
    ['Counts with'],
    'locking plate strike hours notch',
  ),
  term(
    'Crank pin',
    'The round pin that sits off the middle of a wheel, where a rod takes hold. The farther out it sits, the longer the way of the rod, and the harder its push turns the wheel.',
    ['Middle to the crank pin', 'Pin stands at'],
    'throw eccentric',
  ),
  term(
    'Crown',
    'The knob on the side of a watch. Pushed in, it winds the mainspring. Pulled out by a small step, it lets go of the spring and turns the hands instead.',
    ['The crown is'],
    'knob stem keyless winder pull push set',
  ),
  term(
    'Cutoff',
    'The part of its way that the piston gets fresh steam. After that, the steam in the cylinder goes on pushing as it spreads. Shorter saves steam, longer gives more push.',
    ['Steam comes in for'],
    'steam engine valve expansion',
  ),
  term(
    'Dial',
    'The face of a watch or clock, with marks for the hours. It can be a closed disc, or an open ring that shows the wheels behind it. In a watch it is usually behind the plate, and here it can also go over the wheels.',
    ['Width of the ring', 'Hours'],
    'face numerals bars roman skeleton ring',
  ),
  term(
    'Direction',
    'An angle on the drawing as seen from above. 0° points to the right, 90° up, and it grows against the clock.',
    [
      ...['Direction from *', 'Direction to *', 'Direction of *', 'Side the rod is on', 'Side it is on'],
      ...['Way the stem points', 'Angle'],
    ],
    'angle degrees side',
  ),
  term(
    'Droop',
    'The few turns a minute that an engine loses between no load and full load. The balls of a governor only open the valve further once they have come down a little, so the speed has to fall a little too.',
    ['Between full and no load', 'Speed gives way by'],
    'governor speed drop regulation',
  ),
  term(
    'Drop',
    'How far the weight can sink. A longer way makes the clock run for more days.',
    [],
    'weight fall height',
  ),
  term(
    'Eccentric',
    'A round piece that sits off the middle of its shaft. What runs on it is swung around in a small circle.',
    ['Bearing is off its middle by'],
    'offset crank cycloidal',
  ),
  term(
    'Efficiency',
    'The share of the power that reaches the end. The rest is lost as heat, because teeth and bearings rub. A pair of spur gears passes on about 98 percent, a worm can lose half of it.',
    ['Power that comes through', 'Lost as heat'],
    'loss friction heat percent',
  ),
  term(
    'Escape wheel',
    'The last and fastest wheel of a clock. The lever stops it and lets it go by one tooth at each swing.',
    ['Escape wheel teeth', 'Escape wheel radius'],
    'escapement tick hooked',
  ),
  term(
    'Force along the arbor',
    'Slanted teeth push the gear sideways, like a screw. The bearings have to hold against it.',
    ['Force along its arbor'],
    'axial thrust helical worm bevel',
  ),
  term(
    'Force on a tooth',
    'How hard one tooth pushes the next. N stands for newton: a bar of chocolate weighs about one.',
    ['Force that pushes it aside', 'Force at the block', 'Force on the rod', 'Force that it has to push'],
    'newton push load tangential radial',
  ),
  term(
    'Gain',
    'How many seconds the hands are ahead after one day. Zero is perfect. A minus sign means that they fall behind.',
    ['Hands gain'],
    'rate error fast slow accuracy seconds a day',
  ),
  term(
    'Going train',
    'The row of wheels from the mainspring to the escapement. Each pair makes the turning faster, from a few turns a day to several a minute.',
    ['Wheels to it', 'Wheels in between'],
    'wheels chain movement clock',
  ),
  term(
    'Heart cam',
    'A cam in the shape of a heart. Wherever a hammer hits it, it turns the same way home. A stopwatch goes back to zero with it.',
    [],
    'chronograph reset zero stopwatch',
  ),
  term(
    'Height',
    'How high something lies, in millimetres. Two gears only touch when they lie at the same height. The section view shows it from the side.',
    ['Height of its middle', 'Underside at', 'Lower end', 'Upper end', 'From, to'],
    'level z position',
  ),
  term(
    'Held by',
    'An arbor needs something to turn in. Two plates hold it at both ends. A fixed post stands on one plate and the gear turns around it. A sleeve is a pipe that turns around another arbor.',
    ['Held by'],
    'post sleeve pipe pivots support',
  ),
  term(
    'Hunting',
    'A governor that answers too late: the engine runs too fast, then too slow, then too fast again. Lighter balls, a heavier flywheel or a pot of oil that slows the sleeve stop it.',
    ['Damping by the oil pot'],
    'oscillation damping dashpot unstable governor surge',
  ),
  term(
    'In line',
    'Two arbors are in line when one stands exactly over the other. The second hand of a watch over its hour hand is an example.',
    ['Keep in line with', 'End in line with the start'],
    'coaxial concentric same axis',
  ),
  term(
    'Lasts',
    'How long it runs before something gives way, when it is loaded as hard as the design can. It counts the hours that it runs each day. Real parts differ: some last three times as long, some only a third.',
    ['This bearing lasts', 'Hours a day'],
    'life lifetime durability fatigue wear years service strength break',
  ),
  term(
    'Loose gear',
    'It turns freely on its arbor, as if it stood on ice. It only drives once a shifter or clutch catches it.',
    ['Runs loose on its arbor'],
    'idle free gearbox shifter',
  ),
  term(
    'Lunation',
    'The time from one full moon to the next, 29.53 days on average. The gears on the arm of the Earth come close to it, as those of old planetariums did.',
    ['Full moon to full moon', "Lean of the Moon's path"],
    'month moon synodic metonic',
  ),
  term(
    'Mesh',
    'Two gears mesh when the teeth of one reach into the gaps of the other. Their teeth must have the same size, and the distance must be right.',
    ['Distance', 'Distance to it', 'Distance of the arbors'],
    'engage contact centre distance fit',
  ),
  term(
    'Module',
    'The size of the teeth. A larger number means larger teeth. Two gears only run together when their module is the same.',
    ['Take the module of the gear it meets'],
    'tooth size pitch teeth fit',
  ),
  term(
    'Moment of inertia',
    'How hard it is to get something turning, or to stop it. It grows with the mass, and even more with how far out the mass sits.',
    ['Mass of the bar', 'Mass of the block', 'Mass of the rod'],
    'flywheel mass heavy',
  ),
  term(
    'Motion work',
    'The few wheels under the dial that make the hour hand twelve times slower than the minute hand.',
    [],
    'hands dial cannon pinion minute wheel',
  ),
  term(
    'Movement',
    'Everything that moves in a watch or clock, without the case, the dial and the hands.',
    [],
    'caliber watch clock mechanism',
  ),
  term(
    'Open frame',
    'A plate with everything taken away that it does not need: only bars from one bearing to the next. It holds the same as a solid plate and hides nothing.',
    ['Built as', 'Held by', 'Width of the bars'],
    'skeleton bars arms see through',
  ),
  term(
    'Orbital period',
    'The time in which a planet goes around the Sun once, seen against the stars. For the Earth that is one year.',
    ['Should go around in', 'Its gears give', 'Goes around here in', 'Off by'],
    'year planet orbit days sidereal',
  ),
  term(
    'Outside diameter',
    'The full width of a gear, from the tip of one tooth to the tip across from it.',
    ['Outside Ø'],
    'size tip addendum',
  ),
  term(
    'Pendulum',
    'A weight on a rod that swings to and fro. Only its length decides how long a swing takes: about one metre gives one second.',
    ['Pendulum length'],
    'swing clock bob second',
  ),
  term(
    'Pinion',
    'A small gear with few teeth, usually driven by a larger wheel. Watchmakers call its teeth leaves.',
    ['Teeth of the pinion', 'Leaves of the escape pinion', 'Teeth on the stem'],
    'leaves small gear',
  ),
  term(
    'Pitch diameter',
    'The size of a gear as it counts for its neighbours. Two gears roll on each other as if they were smooth discs of this size. It is the number of teeth times the module.',
    ['Pitch Ø'],
    'rolling circle size reference',
  ),
  term(
    'Pitch of a chain',
    'The distance from one link of the chain to the next. The teeth of its wheels are as far apart.',
    ['Pitch', 'Links', 'Slack', 'Too tight by'],
    'chain link sprocket',
  ),
  term(
    'Planets',
    'The gears in a planetary gear that run around the one in the middle, between it and the ring.',
    ['Planet teeth', 'Stepped planets, with two gears each', 'Teeth that meet the ring'],
    'planetary epicyclic',
  ),
  term(
    'Power',
    'How much work is done in a second: how hard it turns times how fast. Gears change one for the other, but they never add power. W stands for watt, kW for a thousand watts.',
    ['Can give', 'Full power'],
    'watt kilowatt energy',
  ),
  term(
    'Power reserve',
    'How long a watch or clock still runs before it has to be wound. A small hand on the dial can show it.',
    [],
    'autonomy indicator wind left',
  ),
  term(
    'Pressure between teeth',
    'How hard two teeth press on the thin line where they touch. Too much of it wears small pits into the metal.',
    [],
    'contact stress hertz wear pitting',
  ),
  term(
    'Rack and snail',
    'The snail is a cam with steps that turns with a hand. The rack is an arm that falls onto it: the lower the step, the more teeth have to be gathered up again, and each one is a blow of the hammer.',
    [],
    'strike repeater count hours hammer',
  ),
  term(
    'Ratio',
    'How many turns go in for one turn that comes out. 11 to 1 means eleven times slower, and almost eleven times stronger.',
    ['Ratio to *', 'Teeth ratio to it', 'Turns per turn of *', 'Slows down by', 'Speeds up by', 'Reduction'],
    'reduction transmission gear speed',
  ),
  term(
    'Ring',
    'The outer part of a planetary gear, with its teeth on the inside.',
    ['Ring teeth'],
    'planetary internal annulus',
  ),
  term(
    'Root diameter',
    'The width of a gear without its teeth, from the bottom of one gap to the bottom across from it.',
    [],
    'size gap dedendum',
  ),
  term(
    'Rpm',
    'Turns in one minute. The hand for the seconds makes one, an electric motor often 1,500 or 3,000.',
    [
      ...[
        'Speed',
        'Its speed',
        'Speed of *',
        '* speed under load',
        'Speed under load',
        'Speed it keeps',
        'Motor speed',
        'Output speed',
      ],
      ...['*, speed', 'Grinds best at'],
    ],
    'speed revolutions per minute turns fast',
  ),
  term(
    'Runs for',
    'How long it goes on after it has been fully wound. A watch usually runs for about two days, many clocks for a week.',
    ['Turns until empty', 'Turns to wind it fully', 'Turns of the drum'],
    'power reserve autonomy wind',
  ),
  term(
    'Safety',
    'How many times its load a part could take and still last ten years. At 1 it just does, below that it gives way sooner. This is a first check, not a proof.',
    [],
    'strength factor break strong',
  ),
  term(
    'Setting train',
    'The small wheels between the crown and the hands. The pipe that carries the minute hand is only pressed onto its arbor, so the crown can turn it while the rest of the watch keeps running.',
    ['Setting train', 'The hands show'],
    'set time hands cannon pinion slip keyless',
  ),
  term(
    'Side gears',
    'The two gears inside a differential that sit on its two shafts.',
    ['Teeth of the side gears', 'Teeth between them', 'Length of the cage', 'Torque to each shaft'],
    'differential spider',
  ),
  term(
    'Slant',
    'How far the teeth of a helical gear lean. More slant runs more quietly and pushes harder along the arbor. Its partner leans the same amount the other way.',
    [],
    'helix angle helical',
  ),
  term(
    'Slip',
    'What happens when a belt or a clutch has to carry more than it can hold: one side turns and the other stays behind. It protects the rest from breaking.',
    ['Slips above', 'Slips when it has to carry too much', 'Slips when it is too loose'],
    'belt clutch overload friction',
  ),
  term(
    'Speed without load',
    'How fast the motor turns when it has nothing to do. With work it always turns slower.',
    [],
    'motor idle free',
  ),
  term(
    'Spokes',
    'The arms between the rim and the middle of a wheel. They leave out metal, so that the wheel is lighter. Zero makes a full disc.',
    [],
    'arms crossings wheel light',
  ),
  term(
    'Starts',
    'How many threads run around a worm side by side. One start moves the gear on by one tooth in each turn, two starts by two.',
    [],
    'worm thread screw',
  ),
  term(
    'Strain wave',
    'A bend that runs around a thin steel cup, twice for each turn of the oval inside. The metal is bent to and fro each time, so a cup with few teeth, which bends more sharply, would crack.',
    ['The cup gives way by', 'Stress in the cup'],
    'harmonic drive flexspline fatigue',
  ),
  term(
    'Stroke',
    'How far something goes from one end of its way to the other.',
    ['Way of the piston', 'Travel', 'Travel for each turn', 'Lift'],
    'piston slider cam travel way',
  ),
  term('Sun', 'The gear in the middle of a planetary gear.', ['Sun teeth'], 'planetary epicyclic middle'),
  term(
    'Swing',
    'How far the balance or the pendulum turns to each side from the middle. A watch does well between 200 and 300 degrees, a pendulum between 1 and 5.',
    ['Swing of the balance', 'Swing of the pendulum'],
    'amplitude balance pendulum degrees',
  ),
  term(
    'Teeth wear evenly',
    'When the numbers of teeth have no common divisor, each tooth meets all the others in turn, and none is worn more than the rest. 17 and 60 do, 20 and 60 do not.',
    ['Let all teeth wear evenly'],
    'hunting tooth finder prime',
  ),
  term('Tension', 'How tightly a belt is stretched. A loose belt slips sooner.', [], 'belt tight pull'),
  term(
    'Thread',
    'The ridge that winds around a worm, as on a screw. A shallow thread goes slowly and holds its place, a steep one goes faster and can be pushed back.',
    ['Angle of the thread', 'Diameter in modules'],
    'worm lead screw self-locking',
  ),
  term(
    'Tooth shape',
    'Involute is the shape used in nearly all machines, and it forgives a small error in the distance. Watch teeth are rounder and rub less when a large wheel drives a tiny one.',
    [],
    'involute cycloidal profile pressure angle 20',
  ),
  term(
    'Torque',
    'How hard something turns, as speed is how fast. Think of the push on a spanner: a longer handle gives more torque. N·m stands for newton metre.',
    [
      ...['Torque on it', 'Torque it needs', 'Output torque', 'Torque at that speed', 'Torque when wound'],
      ...['Torque left at the end', 'The hand can do'],
    ],
    'moment twist newton metre strength turning force how hard strong',
  ),
  term(
    'Torque when held still',
    'The most the motor can do: how hard it pushes when something keeps it from turning.',
    [],
    'stall motor maximum',
  ),
  term(
    'Tourbillon',
    'A cage that turns the balance and escapement of a watch around once a minute, so that no position of the watch makes it gain or lose.',
    [],
    'cage turning balance',
  ),
  term(
    'Train',
    'A row of gears that drive one another, from the source of power to the last arbor.',
    ['Pairs of gears', 'Trains'],
    'gear train chain row',
  ),
  term(
    'Warmth of the oil',
    'How hot a worm and its wheel get, since their teeth rub all the time. Above about 95 °C the oil soon spoils.',
    [],
    'temperature heat worm cooling',
  ),
  term(
    'Winding train',
    'The wheels that carry each turn of the crown or the rotor to the mainspring. They make it slower, and so strong enough to roll up the spring.',
    ['Winding train'],
    'wind mainspring rotor reversing wheel automatic',
  ),
  term(
    'X and Y',
    'The place on the drawing in millimetres: X counts to the right, Y up. Both are zero in the middle.',
    [],
    'position coordinates place',
  ),
];

const plain = (s: string) => s.trim().toLowerCase();

const EXACT = new Map<string, Term>();
const OPEN: { start: string; end: string; term: Term }[] = [];
for (const t of TERMS)
  for (const line of [t.label, ...(t.lines ?? [])]) {
    const [start = '', end] = plain(line).split('*');
    if (end === undefined) EXACT.set(start, t);
    else OPEN.push({ start, end, term: t });
  }

/** The explanation behind the name of a line in a panel, if it needs one. */
export function termFor(line: string): Term | undefined {
  const name = plain(line);
  return EXACT.get(name) ?? OPEN.find((o) => name.startsWith(o.start) && name.endsWith(o.end))?.term;
}

export const findTerms = (query: string) => search(TERMS, query);

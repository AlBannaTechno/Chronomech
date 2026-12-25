/**
 * The words that the helper knows. Typing errors are put right against `KNOWN`, and `PLAIN` holds ordinary
 * words that carry no wish of their own, so that they are neither changed nor reported as not understood.
 */
const list = (text: string) => text.trim().split(/\s+/);

/** Words that say something about a machine. */
export const KNOWN = new Set(
  list(`
  watch watches wristwatch clock clocks wall table mantel desk shelf bedside carriage grandfather longcase
  regulator pocket wrist mill mills windmill watermill water wind river stream sails sail grain flour stones
  stone wheat corn gear gears gearbox gearboxes gearing reducer reduction transmission motor engine shaft
  shafts drum winch hoist lift lifts raise raises planetary epicyclic worm bevel helical spur ratio torque
  power speed rpm turns turn rotation rotations revolution revolutions output input angle right straight
  parallel perpendicular opposite direction reverse reversed self locking quiet silent compact small large
  automatic winding wound rotor tourbillon date calendar moon phase reserve second seconds hand hands beats
  beat ticks tick pendulum minute minutes hour hours day days week weeks month months year millimetres
  millimeters centimetres centimeters metres meters inches newton watts kilowatts horsepower kilograms kilos
  heavy light load twice double triple half faster slower times runs weekly daily alarm chronograph chime
  cuckoo wide across diameter size machine complicated weight spring vibrations
  one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen
  eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand
  steam turbine tower church car truck axle differential bicycle bike drill packing press stamping marine pump
  saw sawmill printer robot crane elevator stopwatch chimes chiming strikes striking bells repeater perpetual
  annual weekday weekdays quartz battery batteries electric electronic digital solar waterproof shifting
  shiftable forwards backwards clutch belt belts chain chains pulley pulleys undershot millstone millstones
  without silence noise ladies complications degrees corner grinds grinding grind
`),
);

/** Words that are written in one piece or with another ending, and mean something in the list above. */
export const SAME: Record<string, string> = {
  ...{ wallclock: 'wall clock', tableclock: 'table clock', pocketwatch: 'pocket watch' },
  ...{ wristwatch: 'wrist watch', wristwatches: 'wrist watch', watches: 'watch', clocks: 'clock' },
  ...{ gearboxes: 'gearbox', watermills: 'watermill', windmills: 'windmill', waterwheel: 'water wheel' },
  ...{ wks: 'weeks', wk: 'week', hrs: 'hours', hr: 'hour', h: 'hours', d: 'days', mins: 'minutes' },
  ...{ min: 'minute', secs: 'seconds', sec: 'second', yr: 'year', fortnight: '14 days' },
  ...{ selfwinding: 'self winding', selflocking: 'self locking', inline: 'in line', cant: 'cannot' },
  ...{ noisless: 'noiseless', moonphase: 'moon phase', moonphases: 'moon phase', rightangle: 'right angle' },
  ...{ teh: 'the', hte: 'the', adn: 'and', wiht: 'with', wich: 'which', selfwind: 'self winding' },
  ...{ halve: 'half', doubles: 'double', doubled: 'double', halves: 'half', thrice: '3 times' },
  ...{ revs: 'turns', rev: 'turn', revolutions: 'turns', revolution: 'turn', rotations: 'turns' },
  ...{ rotation: 'turn', rounds: 'turns', vibrations: 'beats', oscillations: 'beats' },
  ...{
    kilo: 'kg',
    kilos: 'kg',
    kilogram: 'kg',
    kilograms: 'kg',
    kgs: 'kg',
    kilogramme: 'kg',
    kilogrammes: 'kg',
  },
  ...{
    tonne: 'ton',
    tonnes: 'ton',
    tons: 'ton',
    pounds: 'lb',
    pound: 'lb',
    lbs: 'lb',
    gram: 'g',
    grams: 'g',
  },
  ...{ millimetre: 'mm', millimetres: 'mm', millimeter: 'mm', millimeters: 'mm', mms: 'mm' },
  ...{ centimetre: 'cm', centimetres: 'cm', centimeter: 'cm', centimeters: 'cm', cms: 'cm' },
  ...{ metre: 'm', metres: 'm', meter: 'm', meters: 'm', inches: 'inch', foot: 'feet', ft: 'feet' },
  ...{ watt: 'w', watts: 'w', kilowatt: 'kw', kilowatts: 'kw', horsepower: 'hp', newtonmetres: 'nm' },
  ...{ newtonmeters: 'nm', hertz: 'hz', bph: 'vph', rpms: 'rpm', percent: '%' },
};

/** Ordinary words. None of them is ever taken for a typing error. */
export const PLAIN = new Set(
  list(`
  a an the and or nor but with of for from to into in on at by as is are be been it its that this these those
  there here i me my mine we us our you your he she his her they them their who which what when where how why
  want wants wanted would like likes need needs needed please can could should will shall may might must do
  does did done make makes made making build builds built building create design designs designed give gives
  get gets go goes going have has had let lets show shows showing shown display displays displaying indicate
  indicates indicating tell tells telling time say says said put puts set sets if then than so very quite
  really just only also too more less most least much many few some any all every each other another same
  thing things something anything someone kind sort type piece mechanism movement device unit machine nice
  good great beautiful simple easy plain normal usual ordinary standard classic traditional old new modern
  mechanical real complete working little bit about around roughly approximately approx near nearly almost
  exactly exact precisely up down out over under between through per once while until after before long short
  run running work works drive drives driven driving turned turning spin spins spinning rotate rotates
  rotating move moves moving use uses used using able keep keeps kept hold holds held stay stays last lasts
  lasting go stop stops start starts one ones first last next no not without none never dont nothing pairs
  pair wound wind winding winds wear hang hangs hanging stand stands standing sit sits house home room
  living kitchen friend child children kid kids father mother dad mum wife husband son daughter gift birthday
  thank thanks hello hi hey maybe perhaps possible possibly sure ok okay well also even still yet again
  always sometimes often now today put place because since am im id ill ive whose via plus minus together
  both either neither least most end ends side sides front back face faces dial number numbers speed speeds
  fast slow quick quickly slowly low high higher lower big bigger biggest smaller larger wide tall deep
  thick thin round flat match matches catch weak week seek mood food soon noon worn word world work walk
  walls hall call ball well fill tablet able cable stable cloth clothes clothing block lock locks clean clear
  gate rate data late later dates fate dated power powerful powered shift shaft wrap warm form norm farm
  mull mile miles mind wing wine wide winner wife whole while white wheel wheels great hear year years near
  gears dear bear rear year hour our four tour pour yours lifted left let light right night might tight sight
  spare spun spurs sun son spring springs stock stick sick trick pick rock sock kick dock deck ship shop
  shape sheet shelf self sell seal sail tail mail rail nail main gain pain rain train trains stain chain brain
  load road toad lead read real deal heal heat beat seat meat neat eat boat coat goat most cost post lost host
  day way say may pay lay play hands sand land band stand brand wand
  reduce reduces reduced reducing increase increases increased increasing slows slowed slowing reversing doubled
  doubling lifting raising pulls pulling mixer conveyor roller bread windows window belongs steady smooth
  forward crank handle everything overshot newton pinion teeth tooth rack smoothly silently quietly tiny huge giant mini slim divers diver dress running runaway dutch
  sized style looking look looks accurate accurately precise reliable strong sturdy cheap expensive cost
  person people man woman grandma grandpa grandmother museum shop school project hobby fun learn see watching
  take takes taking bring brings help find come comes coming off own open closed close part parts
`),
);

export interface Beyond {
  /** Words in the sentence, after typing errors were put right. */
  is: RegExp;
  /** What to say about it. */
  text: string;
  /** An example in the gallery that has it. */
  example?: string;
  /** A motor may well be electric. */
  electric?: boolean;
}

/** Whole machines that the helper does not make. The gallery has some of them, ready to change. */
export const OTHERS: Beyond[] = [
  { is: /\b(tower|church|turret|station|street) clock\b/, text: 'a tower clock', example: 'tower-clock' },
  { is: /\bsteam (engine|machine)\b/, text: 'a steam engine', example: 'steam-engine' },
  { is: /\bwind ?turbine\b/, text: 'the gearbox of a wind turbine', example: 'wind-turbine' },
  {
    is: /\b(car|truck|manual) (gearbox|transmission)\b|\bgearbox (for|of) (a |my |the )?(car|truck)\b/,
    text: 'a car gearbox',
    example: 'car',
  },
  { is: /\b(rear|back|car) axle\b|\bdifferential\b/, text: 'a car axle', example: 'axle' },
  { is: /\b(bicycle|bike)\b/, text: 'the drive of a bicycle', example: 'bicycle' },
  { is: /\bdrill\b/, text: 'a pillar drill', example: 'drill' },
  { is: /\bpacking\b|\bpress\b|\bstamping\b/, text: 'a packing press', example: 'packing' },
  { is: /\b(marine|ship|railway) (chronometer|clock)\b/, text: 'a marine chronometer' },
  {
    is: /\b(pump|saw|sawmill|printer|robot|crane|elevator|music box|orrery|turbine)\b/,
    text: 'that machine',
  },
];

/** Things that belong to a watch, a clock or a gearbox, and that the helper leaves out. */
export const EXTRAS: Beyond[] = [
  { is: /\balarm\b/, text: 'An alarm' },
  { is: /\b(chronograph|stop ?watch)\b/, text: 'A chronograph' },
  { is: /\b(cuckoo)\b/, text: 'A cuckoo' },
  { is: /\b(chimes?|chiming|strikes?|striking|bells?|gong|repeater)\b/, text: 'Striking the hours' },
  {
    is: /\b(perpetual|annual|full|triple) (calendar|date)\b/,
    text: 'A calendar that knows the length of the months',
  },
  { is: /\b(day of (the )?week|weekdays?)\b/, text: 'The day of the week' },
  { is: /\b(gmt|world time|(second|two|dual|2) time ?zones?|time ?zones?)\b/, text: 'A second time zone' },
  { is: /\b24 hour (dial|hand|display|face)\b/, text: 'A dial for 24 hours' },
  {
    is: /\b(equation of time|sunrise|sunset|tides?|zodiac|planets|thermometer|barometer)\b/,
    text: 'That display',
  },
  {
    is: /\b(quartz|battery|batteries|electric|electronic|digital|solar)\b/,
    text: 'Anything electric',
    electric: true,
  },
  { is: /\b(waterproof|water resistant)\b/, text: 'A watertight case' },
  {
    is: /\b((several|multiple|two|three|four|five|six|2|3|4|5|6) speeds|(2|3|4|5|6) speed|shift(able|ing)?|change gears?)\b/,
    text: 'A choice of speeds',
  },
  { is: /\b(reverse gear|forwards? and (reverse|backwards?))\b/, text: 'A reverse gear' },
  { is: /\b(clutch)\b/, text: 'A clutch' },
  { is: /\b(belts?|chains?|pulleys?)\b/, text: 'A belt or a chain' },
  { is: /\b(undershot)\b/, text: 'A wheel that is pushed from below' },
];

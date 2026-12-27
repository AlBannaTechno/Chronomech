/** What a tool or part is, for somebody who has never heard its name. */
export interface Meaning {
  /** What it is, in one or two sentences without other technical words. */
  what: string;
  /** What it does for the machine, and when to take it. */
  does: string;
  /** Where most people have seen one. */
  seen?: string;
}

/** Explanations of all tools, by the key of the tool. A test makes sure that none is forgotten. */
export const MEANINGS: Record<string, Meaning> = {
  select: {
    what: 'The normal pointer.',
    does: 'Click something to see and change its settings. Drag it to move it. Drag over an empty spot to take several things at once.',
  },
  measure: {
    what: 'A ruler for the drawing.',
    does: 'Click two points and read the distance between them. Arbors attract the pointer, so that you measure from their exact middle.',
  },
  plate: {
    what: 'A flat, round sheet of metal or wood with holes in it.',
    does: 'It is the floor of the machine: the axles stand in its holes and turn there. A second plate on top holds their upper ends.',
    seen: 'The back of a watch movement, once the lid is off',
  },
  rect: {
    what: 'The same as a round plate, with four corners.',
    does: 'The usual base for clocks and gearboxes. It can also get walls and become a closed housing.',
    seen: 'The brass front and back of a mantel clock',
  },
  frame: {
    what: 'A plate with everything taken away that it does not need: only bars from one bearing to the next.',
    does: 'It holds the same axles as a solid plate, weighs less and hides nothing. The bars and posts follow by themselves when you move or add something. You can turn it into a solid plate and back at any time.',
    seen: 'Skeleton clocks, where you look right through the movement',
  },
  base: {
    what: 'A slab on the table with one or two legs that carry the machine. A clock with a pendulum gets a board behind it instead, as if it hung on a wall.',
    does: 'It stands a design up, so that you see it from the front. It is as large as the machine needs, until you type a size of your own.',
    seen: 'The wooden foot under a model or a trophy',
  },
  case: {
    what: 'The ring of metal that a watch sits in. One for the pocket has a loop at the top for a chain, one for the wrist has four lugs that hold a strap.',
    does: 'It holds the movement and the dial, and keeps them safe. It is always as large as the movement in it. It turns nothing, so the watch runs the same without it.',
    seen: 'What you hold in your hand when you pick up a watch',
  },
  bridge: {
    what: 'A narrow strip that stands on the plate and reaches over the wheels.',
    does: 'It holds the upper ends of a few axles, where a full plate would hide everything. Watches use several, so that one can be taken off at a time.',
    seen: 'The striped metal pieces behind the glass back of a watch',
  },
  arbor: {
    what: 'Watchmakers say arbor. Others say axle or shaft. It is the round bar that turns.',
    does: 'Gears that sit on the same arbor turn together at the same speed. That is how a movement goes on from one pair of gears to the next.',
    seen: 'The axle between two wheels of a toy car',
  },
  'gear spur': {
    what: 'The plain toothed wheel, with teeth that run straight across its edge.',
    does: 'Two of them pass the turn on. A small one that drives a large one makes it slower and stronger. The other way round it gets faster and weaker.',
    seen: 'Clocks, watches, hand mixers, printers',
  },
  'gear helical': {
    what: 'A toothed wheel whose teeth lie at a slant.',
    does: 'Its teeth come together little by little instead of all at once, so it runs quietly and carries more. In return it pushes sideways along its arbor.',
    seen: 'The gearbox of nearly every car',
  },
  'gear internal': {
    what: 'A ring with its teeth on the inside.',
    does: 'A smaller gear runs around inside it. The pair takes little room, and both turn the same way.',
    seen: 'Cordless drills and the hubs of bicycles with gears',
  },
  'gear bevel': {
    what: 'A gear shaped like a cone with its tip cut off.',
    does: 'Two of them pass the turn around a corner, from an arbor that stands to one that lies flat.',
    seen: 'Hand drills with a crank, and angle grinders',
  },
  'gear worm': {
    what: 'A screw that turns a gear.',
    does: 'Each turn of the screw moves the gear on by a single tooth, so one step makes it very slow and very strong. Most often the gear cannot turn the screw back, so it also holds a load.',
    seen: 'The tuning pegs of a guitar',
  },
  planetary: {
    what: 'A small gear in the middle, called the sun, with a few gears around it, called planets, inside a toothed ring.',
    does: 'It slows down a lot in little room, and it comes out in line with where it went in. Several gears share the work, so it is strong for its size.',
    seen: 'Cordless screwdrivers and automatic gearboxes',
  },
  belt: {
    what: 'A loop of rubber or leather around two smooth wheels, called pulleys.',
    does: 'It joins arbors that stand far apart, quietly. Two pulleys of different size change the speed. When something jams, it can slip and nothing breaks.',
    seen: 'Sewing machines, washing machines, car engines',
  },
  chain: {
    what: 'Metal links that lie over the teeth of two wheels, called sprockets.',
    does: 'It joins arbors that stand apart, like a belt, but it never slips and pulls much harder.',
    seen: 'Bicycles and motorcycles',
  },
  clutch: {
    what: 'Two discs that are pressed together, or let go.',
    does: 'Pressed together, both arbors turn as one. Let go, one of them can stand still while the other goes on.',
    seen: 'The left pedal of a car with manual gears',
  },
  shifter: {
    what: 'A sleeve that slides along an arbor and catches one of two gears beside it.',
    does: 'Both gears are always in mesh, but they run loose. Only the one that is caught drives. So the speed changes without moving a gear.',
    seen: 'What the gear stick of a car moves',
  },
  freewheel: {
    what: 'A hub that grips one way and rolls the other way.',
    does: 'It passes on a push, but it never lets the driven side push back. The wheel runs on when the driver stops.',
    seen: 'A bicycle that rolls on while the pedals stand still',
  },
  differential: {
    what: 'A small cage of gears between two half shafts.',
    does: 'It pushes both shafts equally hard, but lets one turn faster than the other. A car needs that in every bend, because its outer wheel has the longer way.',
    seen: 'Between the driven wheels of a car',
  },
  flywheel: {
    what: 'A heavy wheel.',
    does: 'It is hard to start and hard to stop. So it evens out a drive that comes in jerks, and carries it over weak moments.',
    seen: 'Old steam engines, and the inside of a toy car that runs on after a push',
  },
  rack: {
    what: 'A straight bar with teeth, and a small gear that rolls along it.',
    does: 'It makes a straight movement out of a turn, or a turn out of a straight movement.',
    seen: 'Sliding gates, and the steering of a car',
  },
  slider: {
    what: 'A turning pin, a rod and a block that slides in a straight guide.',
    does: 'It makes a push to and fro out of a steady turn.',
    seen: 'Pumps, presses and jigsaws. An engine uses it the other way round',
  },
  cam: {
    what: 'A disc that is not round.',
    does: 'A rod rides on its edge and rises and falls with it. The shape of the edge decides when and how fast.',
    seen: 'The valves of an engine, and mechanical toys with moving figures',
  },
  geneva: {
    what: 'A wheel with slots, and a pin on another wheel that enters one slot in each turn.',
    does: 'It moves on by one step, then stands locked until the pin comes round again. Good for anything that has to stop at each place.',
    seen: 'Film projectors, which hold each picture still for a moment',
  },
  motor: {
    what: 'An electric motor. It turns the arbor it sits on.',
    does: 'It turns fast but not very hard, so gears usually make it slower and stronger. The harder the work, the slower it gets.',
    seen: 'Fans, drills, toys',
  },
  crank: {
    what: 'A handle on an arbor, turned by hand.',
    does: 'It gives a slow and steady turn, about as hard as an arm can push. A good first drive for trying out gears.',
    seen: 'Coffee mills and music boxes',
  },
  spring: {
    what: 'A long steel ribbon, rolled up in a round box called the barrel.',
    does: 'Winding it up stores energy. As it opens, it turns the barrel for a day or more. It is the battery of a mechanical watch.',
    seen: 'Wind-up watches and toys',
  },
  weight: {
    what: 'A weight that hangs on a cord around a drum.',
    does: 'It sinks slowly and turns the drum with always the same force. Pulling it up again winds the clock.',
    seen: 'Grandfather clocks and cuckoo clocks',
  },
  waterwheel: {
    what: 'A large wheel with boards or buckets that running water pushes around.',
    does: 'It turns slowly and very hard. Gears make it faster for the machine that it drives.',
    seen: 'Old mills beside a river',
  },
  sails: {
    what: 'The arms of a windmill, covered with cloth.',
    does: 'The wind turns them slowly and hard. Less cloth takes less wind, which the miller uses in a storm.',
    seen: 'Dutch windmills',
  },
  turbine: {
    what: 'Three long blades shaped like the wings of a plane.',
    does: 'It takes much more out of the wind than sails do. It turns slowly, so a gearbox makes it fast enough for a generator.',
    seen: 'The white wind turbines on hills and at sea',
  },
  steam: {
    what: 'A cylinder in which steam pushes a piston to and fro, and a crank that makes a turn out of it.',
    does: 'It is strong, but the push stops twice in each turn. A flywheel carries it over those moments.',
    seen: 'Steam locomotives and old factories',
  },
  crown: {
    what: 'The small knob on the side of a watch, and the wheels that it turns.',
    does: 'Pushed in, it rolls up the mainspring when you turn it. A click, which is a small catch, keeps the spring from unrolling again. Pulled out, it moves the hands to the right time.',
    seen: 'The side of nearly every wristwatch',
  },
  rotor: {
    what: 'A half disc of heavy metal that swings freely.',
    does: 'Every movement of the arm swings it. Small wheels below it turn each swing, to either side, into a little winding of the mainspring. A watch with one never needs winding while it is worn.',
    seen: 'Behind the glass back of an automatic watch',
  },
  escapement: {
    what: 'A wheel with hooked teeth, a small lever that stops it, and a balance or pendulum that swings.',
    does: 'With each swing the lever lets one tooth go, and that is the tick you hear. Without it, the spring would run down in seconds. It is what makes a clock keep time.',
    seen: 'The part of a watch that moves to and fro all the time',
  },
  tourbillon: {
    what: 'A small cage that holds the whole escapement and turns around once a minute.',
    does: 'Gravity pulls a watch a little off, depending on how it lies. In a cage that turns, those errors cancel out. It is mostly made for its beauty now.',
    seen: 'Very expensive watches, in an opening of the dial',
  },
  hands: {
    what: 'The hour and the minute hand, the dial, and the few wheels between the hands.',
    does: 'The minute hand sits on an arbor that turns once an hour. The wheels under the dial make the hour hand twelve times slower.',
    seen: 'The face of any clock',
  },
  seconds: {
    what: 'A thin hand that goes around once a minute.',
    does: 'Put it on the arbor that turns once a minute. In a usual train that is the one before the escape wheel.',
    seen: 'The small dial on many watches',
  },
  day: {
    what: 'An hour hand that goes around once a day instead of twice.',
    does: 'It tells day from night, or shows the time somewhere else. Its arbor must turn once in 24 hours.',
    seen: 'Watches made for pilots and travellers',
  },
  date: {
    what: 'A ring with the numbers 1 to 31 under the dial. One of them shows in a small window.',
    does: 'A wheel that turns once a day pushes the ring on by one number at midnight.',
    seen: 'The little number near three o’clock on many watches',
  },
  moon: {
    what: 'A disc with two moons on it that turns behind an opening of the dial.',
    does: 'It shows how full the moon is tonight. It takes 59 days to go around, which is two moons of 29 and a half days.',
    seen: 'Grandfather clocks and dress watches',
  },
  reserve: {
    what: 'A small hand that works like the fuel gauge of a car.',
    does: 'It shows how much of the mainspring is still wound, so you know when to wind it again.',
    seen: 'Some watches, marked “up” and “down”',
  },
  chronograph: {
    what: 'A stopwatch inside a watch, with a long hand of its own and a small one that counts the minutes.',
    does: 'Start lets a toothed wheel swing in between the seconds wheel and the long hand. To go back to zero, a small hammer hits two heart-shaped cams, and these turn until they lie flat against it.',
    seen: 'Sports watches with two buttons at the side',
  },
  alarm: {
    what: 'A hand that you set to a time, and a hammer that rings when that time comes.',
    does: 'A disc with a notch turns with the alarm hand. When the pin of the hour hand comes to the notch, a lever falls in and lets the hammer go. A small spring of its own drives it.',
    seen: 'Bedside clocks with two bells on top',
  },
  strike: {
    what: 'The part of a clock that strikes the hours on a bell.',
    does: 'An arm falls onto a cam with 12 steps, which turns with the hour hand. The further it falls, the more often the hammer strikes. The quarters can sound as well.',
    seen: 'Grandfather clocks and church towers',
  },
  repeater: {
    what: 'A watch that tells you the time by sound when you ask it.',
    does: 'It strikes the hours on a low gong, the quarters on both, and the minutes on a high one. Three arms feel how far the hands have come.',
    seen: 'Old pocket watches, made for the dark before there was electric light',
  },
  perpetual: {
    what: 'A calendar that knows how long every month is, also February in a leap year.',
    does: 'A cam with 48 steps, one for each month of four years, tells a lever how far to push the date at the end of the month. It stays right until 2100.',
    seen: 'The finest dress watches',
  },
  brake: {
    what: 'It stands for the work that the machine has to do.',
    does: 'Without a load, everything turns too easily and the numbers say little. Choose a steady resistance, a fan, a hoist that lifts something, or a generator.',
    seen: 'Whatever you would connect to the last shaft',
  },
  millstone: {
    what: 'Two heavy round stones, one on top of the other.',
    does: 'The upper one turns and grinds the grain between them. It is the usual load of a water mill or windmill.',
    seen: 'Old flour mills',
  },
  planet: {
    what: 'An arm that carries a ball around an axis, as a planet goes around the Sun. The Sun is a ball without an arm.',
    does: 'Click the same axis once for each planet: every arm gets a pipe of its own around the last one, so that all turn on one line at their own speeds. The panel says how close the gears come to the true year of the planet.',
    seen: 'The brass planetariums of old observatories and museums',
  },
  harmonic: {
    what: 'An oval disc inside a thin steel cup with teeth. It bends the cup, so that its teeth meet a ring around it at two places only.',
    does: 'The ring has two teeth more than the cup, so a whole turn of the oval moves the cup by just two teeth. That makes one slow, strong turn out of many quick ones, without any play.',
    seen: 'Inside the joints of robot arms, where nobody sees it',
  },
  cycloidal: {
    what: 'Two discs with a wavy edge that roll around inside a ring of round pins.',
    does: 'Each turn of the shaft moves the discs on by one wave only. Many pins carry the load at the same time, so it takes hard knocks that would break teeth.',
    seen: 'The heavy joints of large robots, and conveyor drives',
  },
  lever: {
    what: 'A bar that swings around an arbor, with a weight at its end.',
    does: 'It is the hardest work for a joint: the weight pulls most when the bar lies level, and not at all when it hangs or stands. Stand the design up to feel it.',
    seen: 'A robot arm, a crane, or your own arm with a full bag',
  },
  railwheel: {
    what: 'A steel wheel with a raised edge on the inside, which keeps it on the rail. There is one at each end of an axle.',
    does: 'It carries the machine and rolls on the rail. Off its middle sits a pin: a rod that pushes there turns the wheel. The two sides are a quarter of a turn apart, so that one always pushes when the other cannot.',
    seen: 'Trains, trams and mine carts',
  },
  rod: {
    what: 'A straight arm from the pin of one wheel to the pin of the next.',
    does: 'It makes both turn as one, so that more wheels grip the rail. The arm itself never turns: it goes round while it stays level.',
    seen: 'Between the big wheels of a steam locomotive',
  },
  wagons: {
    what: 'A hook and two buffers at the end of the frame, with the weight of a train behind them.',
    does: 'It holds the machine back. A heavy train takes longer to get going, and uphill it pulls much harder.',
    seen: 'Between a locomotive and its wagons',
  },
  boiler: {
    what: 'A long drum full of water and hot pipes, with a chimney in front and the cab for the driver behind.',
    does: 'A fire makes the water boil, and the steam goes to the cylinders. Here it is the body of the locomotive: the pressure is set at the engine.',
    seen: 'The big round body of a steam locomotive',
  },
  governor: {
    what: 'Two balls on arms that spin around a rod. The faster it turns, the farther they fly out, and they lift a sleeve.',
    does: 'The sleeve closes the valve of the engine. When it runs too fast it gets less steam, and under a heavy load it gets more. So the engine holds its speed by itself.',
    seen: 'On top of old steam engines',
  },
};

import { arborOf, type Design, KITS, type Point } from '../design';
import { innerOf } from '../inner';
import { motionWork } from '../setting';
import { meshed, polar } from './calendar';
import { type CrownPart, crownWorks, SLIDER } from './crown';
import { type Cog, cogRadius, crossings, type InnerTrain, type Room } from './inner';

/** Teeth of the first wheel, under the stem, in the order in which they are tried. */
const FIRST = [20, 16, 24, 28];
/** How many wheels stand in between, with how many teeth, and the teeth of the wheel before them. */
const BETWEEN = [1, 2, 3]
  .flatMap((count) =>
    [16, 20, 24, 28, 32, 36, 42, 48, 56].flatMap((idle) =>
      [20, 16, 24, 28].map((second) => ({ count, idle, second })),
    ),
  )
  // Few wheels, and none that is much larger than the others.
  .sort((a, b) => a.count * 9 + a.idle - (b.count * 9 + b.idle));

const away = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The wheels that set the hands, from the sliding pinion to the wheel behind the dial that the cannon pinion
 * turns: one under the stem, another one on the same pin on the side of the dial, and one to three more that
 * reach the minute wheel.
 */
export function settingTrain(p: CrownPart, design: Design, room: Room): InnerTrain | null {
  const works = crownWorks(p);
  const home = arborOf(design, p.arborId);
  const dir = polar(1, p.direction);
  const along = (l: number) => ({ x: home.x + dir.x * l, y: home.y + dir.y * l });
  const axis = p.at - works.drop;
  // The stem lies flat, so it is counted as a row of round pieces.
  const stem = `${p.id}/stem`;
  for (let l = works.meet; l < p.length; l += works.stem) {
    const radius = l < works.rim ? works.pinion : works.stem;
    room.block(stem, { ...along(l), radius, low: axis - radius, high: axis + radius });
  }

  const minute = motionWork(design)?.minute;
  if (!minute || home.lying || arborOf(design, minute.wheel.arborId).lying) return null;
  const { module, width, teeth: goalTeeth } = minute.wheel;
  const goal = { ...arborOf(design, minute.wheel.arborId), at: minute.wheel.at };
  const thin = p.width * 0.6;
  const under = axis + (goal.at < axis ? -1 : 1) * (works.slider.radius + thin / 2 - works.fine * 0.6);
  const bore = KITS[design.kind].arbor * 0.3;
  const pitch = (teeth: number) => (teeth * module) / 2;
  const wheelAt = (q: Point, teeth: number) => ({
    ...{ x: q.x, y: q.y, radius: cogRadius({ teeth, module }) },
    ...{ low: goal.at - width / 2, high: goal.at + width / 2 },
  });

  for (const first of FIRST) {
    const start = along(works.rim + works.fine * (first / 2 + 1));
    const own = { ...start, radius: cogRadius({ teeth: first, module: works.fine }) };
    // The sliding pinion, which it has to touch, is the only thing right above it.
    if (!room.free({ ...own, low: under - thin / 2, high: under + thin / 2 }, [stem])) continue;
    const [low, high] = [Math.min(under, goal.at), Math.max(under, goal.at)];
    if (!room.inside(start, own.radius) || !room.clear({ ...start, radius: bore, low, high }, [stem]))
      continue;
    for (const { count, idle, second } of BETWEEN) {
      const apart = away(start, goal);
      if (apart > pitch(second + goalTeeth + 2 * count * idle) * 0.999) continue;
      if (apart < pitch(second + goalTeeth + 5) || !room.free(wheelAt(start, second))) continue;
      const chain = reach({ x: start.x, y: start.y }, second, count, idle);
      if (chain) return build(first, second, idle, [start, ...chain]);
    }
  }
  return null;

  /** Places for some wheels in between, so that each meshes with the one before and the last with the goal. */
  function reach(from: Point, second: number, count: number, idle: number): Point[] | null {
    const last = pitch(idle + goalTeeth);
    const fits = (q: Point, before: [Point, number][], ends: boolean) =>
      room.inside(q, pitch(idle)) &&
      before.every(([o, teeth]) => away(o, q) > pitch(teeth + idle + 5)) &&
      (ends || away(goal, q) > pitch(goalTeeth + idle + 5)) &&
      room.free(wheelAt(q, idle), [minute?.wheel.id ?? '']);
    const go = (left: number, chain: [Point, number][]): Point[] | null => {
      const [at, teeth] = chain.at(-1) as [Point, number];
      const step = pitch(teeth + idle);
      const others = chain.slice(0, -1);
      if (left === 1) {
        const found = crossings(at, step, goal, last).find((q) => fits(q, others, true));
        return found ? [found] : null;
      }
      const ahead = Math.atan2(goal.y - at.y, goal.x - at.x);
      for (let i = 0; i < 17; i++) {
        const a = ahead + ((i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 11 * Math.PI) / 180;
        const q = { x: at.x + step * Math.cos(a), y: at.y + step * Math.sin(a) };
        if (away(q, goal) > last + pitch(2 * idle) * (left - 1) || !fits(q, others, false)) continue;
        const rest = go(left - 1, [...chain, [q, idle]]);
        if (rest) return [q, ...rest];
      }
      return null;
    };
    return go(count, [[from, second]]);
  }

  function build(first: number, second: number, idle: number, places: Point[]): InnerTrain {
    const [start, ...rest] = places as [Point, ...Point[]];
    const { wheel } = minute as { wheel: { id: string; arborId: string } };
    const label = 'Setting wheel';
    const last = `idle ${rest.length}`;
    const cogs: Cog[] = [
      {
        ...{ name: 'setting', label, ...start, at: under, width: thin, teeth: first, module: works.fine },
        ...{ bore, material: 'steel', after: { name: 'second', how: 'with' } },
      },
      {
        ...{ name: 'second', label, ...start, at: goal.at, width, teeth: second, module, bore },
        ...{ material: 'steel', after: { name: 'idle 1', how: 'meshes' } },
      },
      ...rest.map((q, i): Cog => {
        const name = `idle ${i + 1}`;
        return {
          ...{
            name,
            label,
            x: q.x,
            y: q.y,
            at: goal.at,
            width,
            teeth: idle,
            module,
            bore,
            material: 'brass',
          },
          ...(name === last
            ? { mates: [wheel.id] }
            : { after: { name: `idle ${i + 2}`, how: 'meshes' as const } }),
        };
      }),
    ];
    const end = rest.at(-1) as Point;
    const way = Math.atan2(end.y - goal.y, end.x - goal.x);
    return {
      cogs,
      pins: [room.pin(cogs.slice(0, 2), bore), ...cogs.slice(2).map((c) => room.pin([c], bore))],
      // They hang on the minute wheel, so they turn slowly all the time, as in any watch.
      lead: (_, angleOf) => ({ [last]: meshed(angleOf(wheel.arborId), goalTeeth, idle, way) }),
    };
  }
}

/** Minutes that the hands move for one turn of the crown. An hour, when its wheels are not drawn. */
export function minutesPerTurn(design: Design, crownId: string): number {
  const [first, second] = innerOf(design, crownId)?.cogs ?? [];
  const cannon = motionWork(design)?.minute?.cannon;
  return first && second && cannon ? (60 * SLIDER * second.teeth) / (first.teeth * cannon.teeth) : 60;
}

/** The train in words, or why there is none. */
export function settingWords(design: Design, crownId: string): { text: string; bad: boolean } {
  const work = motionWork(design);
  if (!work) return { text: 'There are no hands to set yet', bad: false };
  const [first, ...rest] = innerOf(design, crownId)?.cogs ?? [];
  if (!first || !work.minute) return { text: 'No room for its wheels. It sets the hands anyway', bad: true };
  const { wheel, cannon } = work.minute;
  const teeth = [...rest.map((c) => c.teeth), wheel.teeth, cannon.teeth].join(', ');
  return {
    text: `${SLIDER} to ${first.teeth}, then ${teeth}. One turn moves the hands by ${Math.round(minutesPerTurn(design, crownId))} minutes`,
    bad: false,
  };
}

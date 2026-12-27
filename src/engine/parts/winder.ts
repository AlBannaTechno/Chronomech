import { arborOf, type Design, find, type Point } from '../design';
import { innerOf } from '../inner';
import { meshed } from './calendar';
import { type Cog, cogRadius, crossings, type InnerTrain, inWords, type Room, type Round } from './inner';
import type { RotorPart } from './rotor';

/**
 * Teeth from the rotor to the mainspring. The rotor pinion turns the first reversing wheel, and that one the
 * second, so one of the two always turns the right way. Each has a click inside, which takes its pinion along
 * in that way only, and both pinions turn the reduction wheel. Its pinion turns the ratchet.
 */
export const WINDER = { rotor: 10, reverser: 50, pinion: 10, reduction: 50, last: 8, ratchet: 48 };
/** Turns of the rotor for one of the reduction wheel. */
const BEFORE = (WINDER.reverser / WINDER.rotor) * (WINDER.reduction / WINDER.pinion);

const WIDTH = 0.2;
const PIN = 0.12;
/** Tooth sizes of the two pairs, small ones first. */
const MODULES = [0.06, 0.07, 0.08, 0.09, 0.1, 0.12, 0.14, 0.16]
  .flatMap((a, _, all) => all.map((b) => [a, b] as const))
  .sort((a, b) => a[0] + a[1] - (b[0] + b[1]));

/**
 * The ratchet of the crown, which the rotor turns as well. Without a crown on its side of the plate it brings its
 * own.
 */
const crownOf = (design: Design, barrelId: string) =>
  design.face === 'over' ? undefined : design.parts.find((p) => p.kind === 'crown' && p.arborId === barrelId);

export function winderTrain(p: RotorPart, design: Design, room: Room): InnerTrain | null {
  const spring = find(design, 'spring');
  const home = arborOf(design, p.arborId);
  const barrel = spring && arborOf(design, spring.arborId);
  if (!spring || !barrel || home.lying || barrel.lying) return null;
  // From the barrel to the rotor. With the dial over the wheels, the rotor is under the main plate.
  const up = p.at < spring.at ? -1 : 1;
  if (up < 0 !== (design.face === 'over')) return null;
  const crown = crownOf(design, barrel.id);
  const ratchet =
    crown?.kind === 'crown'
      ? { teeth: crown.teeth, module: (2 * crown.radius) / crown.teeth, at: crown.at, width: crown.width }
      : ownRatchet();
  const roof = p.at - up * (p.width / 2 + room.air);
  if (!ratchet || up * (roof - ratchet.at) < 0) return null;
  const mates = crown ? [crown.id] : [];
  const spot = ({ x, y }: Point) => ({ x, y });
  const [centre, end] = [spot(home), spot(barrel)];
  const away = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const far = away(centre, end);
  const lastAt = (ratchet.module * (WINDER.last + ratchet.teeth)) / 2;
  const ahead = Math.atan2(end.y - centre.y, end.x - centre.x);
  const disc = (q: Point, teeth: number, module: number, at: number, width = WIDTH): Round => ({
    ...{ ...q, radius: cogRadius({ teeth, module }), low: at - width / 2, high: at + width / 2 },
  });
  const step = WIDTH + room.air;

  for (const [fine, coarse] of MODULES) {
    // The rotor pinion has to leave room for the arbor that it runs on.
    if (fine * (WINDER.rotor / 2 - 1.75) < home.diameter / 2 + 0.03) continue;
    const first = (fine * (WINDER.rotor + WINDER.reverser)) / 2;
    const apart = fine * WINDER.reverser;
    const second = (coarse * (WINDER.pinion + WINDER.reduction)) / 2;
    if (first + second + lastAt < far * 1.001 || second < apart * 0.52) continue;
    for (let i = 0; i < 25; i++) {
      const a = ahead + ((i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 9 * Math.PI) / 180;
      const one = { x: centre.x + first * Math.cos(a), y: centre.y + first * Math.sin(a) };
      if (!room.inside(one, (fine * WINDER.reverser) / 2)) continue;
      for (const middle of crossings(one, second, end, lastAt)) {
        if (!room.inside(middle, (coarse * WINDER.reduction) / 2)) continue;
        const low = disc(middle, WINDER.last, ratchet.module, ratchet.at, ratchet.width);
        if (!room.free(low, mates)) continue;
        for (const two of crossings(one, apart, middle, second)) {
          if (away(two, centre) < first + fine * 4 || !room.inside(two, apart / 2)) continue;
          // As close below the rotor as it can be, with the slow pair above or below the fast one.
          for (let top = roof - (up * WIDTH) / 2; up * (top - ratchet.at) > step; top -= (up * step) / 2)
            for (const [fast, slow] of [
              [top, top - up * step],
              [top - up * step, top],
            ] as const) {
              // The pinions stand between the reversing wheels and are as thick as the reduction wheel.
              const reduction = disc(middle, WINDER.reduction, coarse, slow);
              if (up * (slow - ratchet.at) < (WIDTH + ratchet.width) / 2 + room.air) continue;
              const all = [
                ...[one, two].map((q) => disc(q, WINDER.reverser, fine, fast)),
                disc(centre, WINDER.rotor, fine, fast),
                reduction,
              ];
              const shaft = {
                ...{ ...middle, radius: PIN },
                ...{ low: up > 0 ? low.high : reduction.high, high: up > 0 ? reduction.low : low.low },
              };
              if (all.every((r) => room.free(r)) && room.clear(shaft, mates))
                return build(fine, coarse, { one, two, middle }, fast, slow);
            }
        }
      }
    }
  }
  return null;

  /** Next to the barrel, or beyond the bridge or the plate that holds it. */
  function ownRatchet() {
    if (!spring || !barrel) return null;
    const own = { teeth: WINDER.ratchet, module: 0.1, width: 0.3 };
    const radius = cogRadius(own);
    const half = own.width / 2;
    for (let near = spring.at + up * (spring.height / 2 + room.air); ; near += up * room.air) {
      if (up * (p.at - near) <= p.width) return null;
      const at = near + up * half;
      if (room.free({ x: barrel.x, y: barrel.y, radius, low: at - half, high: at + half }))
        return { ...own, at };
    }
  }

  function build(
    fine: number,
    coarse: number,
    { one, two, middle }: { one: Point; two: Point; middle: Point },
    fast: number,
    slow: number,
  ): InnerTrain {
    const { teeth, module, at, width } = ratchet as NonNullable<typeof ratchet>;
    const thin = { width: WIDTH, bore: PIN };
    const small = { ...thin, material: 'steel' as const };
    const reversing = 'Reversing wheel';
    const cogs: Cog[] = [
      {
        ...{ name: 'rotor pinion', label: 'Rotor pinion', ...centre, at: fast, ...small },
        ...{ teeth: WINDER.rotor, module: fine, bore: (home.diameter / 2) * 1.05 },
      },
      {
        ...{ name: 'reverser 1', label: reversing, ...one, at: fast, ...thin, teeth: WINDER.reverser },
        ...{ module: fine, spokes: 5, after: { name: 'rotor pinion', how: 'meshes' } },
      },
      {
        ...{ name: 'reverser 2', label: reversing, ...two, at: fast, ...thin, teeth: WINDER.reverser },
        ...{ module: fine, spokes: 5, after: { name: 'reverser 1', how: 'meshes' } },
      },
      ...[one, two].map(
        (q, i): Cog => ({
          ...{ name: `pinion ${i + 1}`, label: 'Reversing pinion', ...q, at: slow, ...small },
          ...{ teeth: WINDER.pinion, module: coarse, after: { name: 'reduction', how: 'meshes' } },
        }),
      ),
      {
        ...{ name: 'reduction', label: 'Reduction wheel', ...middle, at: slow, ...thin },
        ...{ teeth: WINDER.reduction, module: coarse, spokes: 4, after: { name: 'last', how: 'with' } },
      },
      {
        ...{ name: 'last', label: 'Reduction pinion', ...middle, at, width, bore: PIN, material: 'steel' },
        ...{ teeth: WINDER.last, module, mates },
      },
      ...(crown
        ? []
        : [
            {
              ...{ name: 'ratchet', label: 'Ratchet wheel', ...end, at, width, teeth, module },
              ...{ bore: (barrel?.diameter ?? 0) / 2, material: 'steel' as const },
            },
          ]),
    ];
    const pick = (...names: string[]) => cogs.filter((c) => names.includes(c.name));
    const way = Math.atan2(middle.y - end.y, middle.x - end.x);
    return {
      cogs,
      pins: [
        room.pin(pick('reverser 1', 'pinion 1'), PIN),
        room.pin(pick('reverser 2', 'pinion 2'), PIN),
        room.pin(pick('last', 'reduction'), PIN),
      ],
      lead: ({ swing, wound }) => ({
        'rotor pinion': swing,
        last: meshed(wound, teeth, WINDER.last, way),
        ...(crown ? {} : { ratchet: wound }),
      }),
    };
  }
}

/** Teeth of the ratchet that the rotor turns. */
function ratchetTeeth(design: Design): number {
  const spring = find(design, 'spring');
  const crown = spring && crownOf(design, spring.arborId);
  return crown?.kind === 'crown' ? crown.teeth : WINDER.ratchet;
}
/** Turns of the rotor for one of the mainspring, both ways round. */
export const rotorRatio = (design: Design) => (BEFORE * ratchetTeeth(design)) / WINDER.last;

/** The train in words, or why there is none. */
export function winderWords(design: Design, rotorId: string): { text: string; bad: boolean } {
  if (!find(design, 'spring')) return { text: 'There is no mainspring yet', bad: false };
  const { rotor, reverser, pinion, reduction, last } = WINDER;
  const teeth = inWords([
    [rotor, reverser],
    [pinion, reduction],
    [last, ratchetTeeth(design)],
  ]);
  return innerOf(design, rotorId)
    ? { text: `${teeth}. Two of the first wheel, one for each way round`, bad: false }
    : { text: `${teeth}, but there is no room for them below the rotor`, bad: true };
}

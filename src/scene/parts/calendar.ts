import { Group } from 'three/webgpu';
import type { DatePart, MaterialId, MoonPart, ReservePart } from '../../engine/design';
import { faceOf } from '../../engine/face';
import type { Vec2 } from '../../engine/gear';
import { circle } from '../../engine/outline';
import { DRIVE, fingerShape, fingerTeeth, innerWheel, polar } from '../../engine/parts/calendar';
import { DAYS, dateRing, dateWorks } from '../../engine/parts/date';
import { moonLevels, moonShape, moonWorks, starShape, starsOf } from '../../engine/parts/moon';
import { needleShape, SWEEP } from '../../engine/parts/reserve';
import { simulation } from '../../state/simulation';
import { dayRing } from '../dial';
import { buildGear } from '../gears';
import { rod } from '../hardware';
import type { Piece } from '../Piece';
import { extrude } from '../solids';
import type { Bench, Builder } from './bench';
import { BLUED, GOLD, STEEL } from './tones';

const ENAMEL = '#f3ece0';
const INK = '#33291f';
const NIGHT = '#34506a';
const MOON = '#ecd9a6';

/** A wheel inside of a part, in a group of its own. */
export function cog(
  piece: Piece,
  parent: Group,
  teeth: number,
  module: number,
  width: number,
  bore: number,
  spokes = 0,
  material?: MaterialId,
) {
  const group = new Group();
  parent.add(group);
  const whole = piece.group;
  Object.assign(piece, { group });
  const gear = innerWheel(teeth, module, width, spokes);
  buildGear(piece, material ? { ...gear, material } : gear, bore);
  Object.assign(piece, { group: whole });
  return group;
}

/** Something behind the dial or in front of it: a group in which x is right and z comes towards the reader. */
function faced(p: DatePart | MoonPart | ReservePart, { piece, arbor, k, model, lift }: Bench) {
  if (p.faces === 'down') piece.group.rotation.y = Math.PI;
  piece.group.position.set(arbor.x * k, arbor.y * k, 0);
  lift(piece.group, p.at);
  model.add(piece.group);
  return piece.group;
}

/** The wheel on the arbor, and the one that goes round once a day with the finger. */
function works(
  p: DatePart | MoonPart,
  bench: Bench,
  module: number,
  finger: number,
  at: { x: number; y: number },
  thick = p.width,
  level = 0,
) {
  const { piece, k, bore } = bench;
  const width = thick * k;
  const own = new Group();
  own.position.z = level * k;
  piece.group.add(own);
  const wheel = cog(piece, own, DRIVE.wheel, module * k, width, bore * 1.05);
  const stand = new Group();
  stand.position.set(at.x * k, at.y * k, 0);
  own.add(stand);
  const day = cog(piece, stand, DRIVE.day, module * k, width, module * 2 * k, 4);
  piece.add(rod(module * 2 * k, -width * 1.2, width * 0.8, 32), STEEL, 0.32, 1, stand);
  const shape = fingerShape(finger * k, module * k);
  piece.add(extrude(shape, [], -width / 2, width / 2, width * 0.1), STEEL, 0.32, 1, day);
  return { wheel, day };
}

export const date: Builder<DatePart> = (p, bench) => {
  const { piece, k, tick } = bench;
  const { inner, numbers, tooth } = dateRing(p);
  const own = faced(p, bench);
  const { module, distance, finger } = dateWorks(p);
  const { wheel, day } = works(p, bench, module, finger, polar(distance, p.direction));
  const ring = new Group();
  own.add(ring);
  const [half, r] = [(p.width / 2) * k, p.radius * k];
  const teeth = fingerTeeth(DAYS, (inner + tooth) * k, tooth * k);
  piece.add(extrude(circle(r, 160), [teeth], -half, half, half * 0.15), ENAMEL, 0.55, 0, ring);
  const face = dayRing((inner + tooth) * k * 1.01, r * 0.99, numbers * k, DAYS, 90 - p.window * 30);
  face.position.z = half + 0.05;
  ring.add(face);
  tick(() => {
    const m = simulation.motion(p);
    wheel.rotation.z = m.wheel ?? 0;
    day.rotation.z = m.day ?? 0;
    ring.rotation.z = m.ring ?? 0;
  });
};

export const moon: Builder<MoonPart> = (p, bench) => {
  const { piece, k, tick } = bench;
  const own = faced(p, bench);
  const { module, finger, day: at, disc: middle, star } = moonWorks(p);
  // Heights as they are read, so that the disc is always in front.
  const levels = moonLevels(p);
  const front = Math.abs(levels.disc);
  const { wheel, day } = works(p, bench, module, finger, at, levels.width, -front);
  const disc = new Group();
  disc.position.set(middle.x * k, middle.y * k, front * k);
  own.add(disc);
  const [half, r] = [(levels.width / 2) * k, p.radius * k];
  const edge = star
    ? faceOf(innerWheel(p.teeth, star.module * k, 1), star.module * k).teeth
    : fingerTeeth(p.teeth, r, r * 0.05);
  piece.add(extrude(edge, [], -half, half, half * 0.15), NIGHT, 0.55, 0.15, disc);
  const points = new Group();
  if (star) {
    points.position.set(star.x * k, star.y * k, -front * k);
    own.add(points);
    piece.add(extrude(starShape(star.radius * k), [], -half, half, half * 0.15), STEEL, 0.32, 1, points);
  }
  const { from, moon: size } = moonShape(r);
  for (const side of [-1, 1]) {
    const face = piece.add(
      extrude(circle(size, 96), [], 0, half * 0.25, half * 0.08),
      MOON,
      0.45,
      0.25,
      disc,
    );
    face.position.set(side * from, 0, half);
  }
  for (const s of starsOf(p.radius)) {
    const star = piece.add(rod(s.r * k, 0, half * 0.12, 12), MOON, 0.45, 0.25, disc);
    star.position.set(s.x * k, s.y * k, half);
  }
  piece.add(rod(module * 2 * k, -half * 2 - front * k, half * 1.2, 32), STEEL, 0.32, 1, disc);
  tick(() => {
    const m = simulation.motion(p);
    wheel.rotation.z = m.wheel ?? 0;
    day.rotation.z = m.day ?? 0;
    disc.rotation.z = m.disc ?? 0;
    points.rotation.z = m.star ?? 0;
  });
};

export const reserve: Builder<ReservePart> = (p, bench) => {
  const { piece, k, arbor, tick, design } = bench;
  const own = faced(p, bench);
  const l = p.length * k;
  const dial = design.plates.find((q) => q.role === 'dial');
  // The scale is printed on the dial, which is a little further back.
  const back = dial
    ? -Math.abs(p.at - (p.faces === 'down' ? dial.z : dial.z + dial.thickness)) * k + 0.12
    : 0;
  const flat = (shape: Vec2[]) => piece.add(extrude(shape, [], back, back + 0.1, 0.02), INK, 0.7, 0, own);
  const DEG = Math.PI / 180;
  const arc = (r: number, from: number, to: number): Vec2[] =>
    Array.from({ length: 49 }, (_, i) => {
      const a = (90 + from + ((to - from) * i) / 48) * DEG;
      return [r * Math.cos(a), r * Math.sin(a)];
    });
  flat([...arc(l * 1.14, -SWEEP, SWEEP), ...arc(l * 1.11, SWEEP, -SWEEP)]);
  for (let i = 0; i <= 8; i++) {
    const way = SWEEP - (2 * SWEEP * i) / 8;
    const thin = i % 4 === 0 ? 0.9 : 0.4;
    flat([
      ...arc(l * (i % 4 === 0 ? 1.32 : 1.22), way - thin, way + thin),
      ...arc(l * 1.12, way + thin, way - thin),
    ]);
  }
  const needle = new Group();
  own.add(needle);
  piece.add(extrude(needleShape(l), [], -0.4, 0.4, 0.12), BLUED, 0.34, 0.85, needle);
  piece.add(
    rod(Math.max((arbor.diameter / 2) * k * 1.3, l * 0.09), -0.6, 0.8, 40),
    BLUED,
    0.34,
    0.85,
    needle,
  );
  piece.add(rod(l * 0.035, 0.6, 1.2, 24), GOLD, 0.34, 1, needle);
  tick(() => {
    needle.rotation.z = simulation.motion(p).hand ?? 0;
  });
};

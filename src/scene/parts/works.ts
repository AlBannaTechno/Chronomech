import { BufferGeometry, Group, LatheGeometry, type Object3D, Vector2 } from 'three/webgpu';
import type { Part } from '../../engine/design';
import type { Vec2 } from '../../engine/gear';
import { specOf } from '../../engine/parts';
import type { Flat, Tone } from '../../engine/parts/works';
import { simulation } from '../../state/simulation';
import { needle, printedDisc } from '../dial';
import { shared } from '../shared';
import { extrude } from '../solids';
import type { Builder } from './bench';
import { BLUED, CAST, GARNET, GOLD, STEEL } from './tones';

/** Colour, roughness and how much of a metal it is. */
const TONES: Record<Tone, [string, number, number]> = {
  steel: [STEEL, 0.32, 1],
  brass: ['#d6b072', 0.34, 1],
  blued: [BLUED, 0.34, 0.85],
  gold: [GOLD, 0.34, 1],
  cast: [CAST, 0.6, 0.4],
  bell: ['#cfa765', 0.28, 1],
  enamel: ['#f3ece0', 0.55, 0],
  red: ['#a8503f', 0.42, 0.45],
  jewel: [GARNET, 0.2, 0.1],
};

/** A bell: a bowl with an open edge towards the back. */
const bowl = (radius: number, deep: number) =>
  shared(['bowl', radius, deep], () => {
    const wall = radius * 0.06;
    const outer = Array.from({ length: 19 }, (_, i) => {
      const a = (i / 18) * (Math.PI / 2);
      return new Vector2(Math.max(1e-3, radius * Math.sin(a) ** 0.8), deep * Math.cos(a) ** 0.9);
    });
    const inner = outer
      .map((p) => new Vector2(Math.max(1e-3, p.x - wall), Math.max(0, p.y - wall)))
      .reverse();
    const lathe = new LatheGeometry([...inner, ...outer.reverse()], 72);
    // Its axis is y, and that of everything else here is z.
    lathe.rotateX(Math.PI / 2);
    lathe.translate(0, 0, -deep / 2);
    const plain = lathe.index ? lathe.toNonIndexed() : lathe;
    const body = new BufferGeometry();
    for (const name of ['position', 'normal']) body.setAttribute(name, plain.getAttribute(name));
    return body;
  });

/** Builds a part from its flat pieces. Those in front of the dial come away with it. */
const build: Builder<Part> = (p, { design, k, arbor, piece, model, lift, tick }) => {
  const side = 'faces' in p && p.faces === 'down' ? -1 : 1;
  const layer = (group: Group, base: number, level: number) => {
    if (side < 0) group.rotation.y = Math.PI;
    group.position.set(arbor.x * k, arbor.y * k, 0);
    lift(group, base, level);
    model.add(group);
    return group;
  };
  const flats = specOf(p).flats?.(p, design) ?? [];
  const back = layer(piece.group, p.at, p.at);
  const first = Math.min(...flats.filter((f) => f.front).map((f) => f.up));
  const front = Number.isFinite(first) ? new Group() : null;
  if (front) {
    front.userData.partId = p.id;
    layer(front, p.at, p.at + side * first);
  }

  const moves: { object: Object3D; motion: string; slide?: Vec2 }[] = [];
  const nest = (into: Group, x = 0, y = 0, turn = 0) => {
    const group = new Group();
    group.position.set(x * k, y * k, 0);
    group.rotation.z = turn;
    into.add(group);
    return group;
  };
  for (const f of flats) {
    let into = f.front && front ? front : back;
    if (f.on) {
      const pivot = nest(into, f.on.x, f.on.y);
      moves.push({ object: pivot, motion: f.on.motion });
      into = nest(pivot, -f.on.x, -f.on.y);
    }
    if (f.slide && f.motion) {
      into = nest(into);
      moves.push({ object: into, motion: f.motion, slide: f.slide });
    }
    into = nest(into, f.x, f.y, f.turn);
    if (f.motion && !f.slide) {
      into = nest(into);
      moves.push({ object: into, motion: f.motion });
    }
    shape(f, into);
  }

  function shape(f: Flat, into: Group) {
    const [hex, rough, metal] = TONES[f.tone];
    const [outline = [], ...holes] = f.loops().map((loop) => loop.map(([x, y]): Vec2 => [x * k, y * k]));
    const half = (f.thick / 2) * k;
    const reach = Math.max(...outline.map(([x, y]) => Math.hypot(x, y)));
    if (f.form === 'needle') {
      const [wide, long] = [
        Math.max(...outline.map(([x]) => x)),
        [Math.min(...outline.map(([, y]) => y)), Math.max(...outline.map(([, y]) => y))] as const,
      ];
      const body = piece.add(needle(long[1], wide, -long[0], half * 2), hex, rough, metal, into);
      body.position.z = f.up * k;
      return;
    }
    if (f.form === 'bell') {
      piece.add(bowl(reach, half * 2), hex, rough, metal, into).position.z = f.up * k;
      return;
    }
    const edge = Math.min(half * 0.18, reach * 0.06);
    piece.add(extrude(outline, holes, f.up * k - half, f.up * k + half, edge), hex, rough, metal, into);
    if (!f.print) return;
    const { ticks = [], words = [] } = f.print;
    const face = printedDisc(reach * 0.985, k, ticks, words);
    face.position.z = f.up * k + half + Math.max(0.02, half * 0.04);
    into.add(face);
  }

  tick(() => {
    const now = simulation.motion(p);
    for (const { object, motion, slide } of moves) {
      const value = now[motion] ?? 0;
      if (slide) object.position.set(slide[0] * value * k, slide[1] * value * k, 0);
      else object.rotation.z = value;
    }
  });
};

const forAll = <P>() => build as unknown as Builder<P>;
export const [chronograph, alarm, strike, repeater, perpetual] = [
  forAll<Extract<Part, { kind: 'chronograph' }>>(),
  forAll<Extract<Part, { kind: 'alarm' }>>(),
  forAll<Extract<Part, { kind: 'strike' }>>(),
  forAll<Extract<Part, { kind: 'repeater' }>>(),
  forAll<Extract<Part, { kind: 'perpetual' }>>(),
];

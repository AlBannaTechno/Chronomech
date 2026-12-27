import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  type Material,
  Mesh,
  MeshStandardNodeMaterial,
  Path,
  RingGeometry,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector2,
} from 'three/webgpu';
import type { Vec2 } from '../engine/gear';
import { circle as round } from '../engine/outline';
import type { Print } from '../engine/parts/works';
import { awake } from './awake';
import { shared } from './shared';
import { extrude, merged } from './solids';

type Ticks = NonNullable<Print['ticks']>[number];
type Word = NonNullable<Print['words']>[number];

const ENAMEL = '#f3ece0';
const INK = '#33291f';
const FONT = '"Jost Variable", "Jost", sans-serif';
const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const TAU = Math.PI * 2;

type Draw = (g: CanvasRenderingContext2D, mm: number) => void;

/** A flat printed ring. The picture is drawn in millimetres around the middle of the ring. */
function printed(inner: number, outer: number, pixels: number, draw: Draw, shape?: BufferGeometry) {
  const canvas = document.createElement('canvas');
  canvas.width = pixels;
  canvas.height = pixels;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const paint = () => {
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = ENAMEL;
    g.fillRect(0, 0, pixels, pixels);
    g.translate(pixels / 2, pixels / 2);
    g.fillStyle = INK;
    g.strokeStyle = INK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    draw(g, pixels / (2 * outer));
    texture.needsUpdate = true;
    awake();
  };
  paint();
  // The numerals need the typeface, which may still be on its way.
  document.fonts.load(`500 40px ${FONT}`).then(paint, () => {});
  const material = new MeshStandardNodeMaterial({ map: texture, roughness: 0.55, metalness: 0 });
  const mesh = new Mesh(shape ?? new RingGeometry(inner, outer, 128, 1), material);
  mesh.receiveShadow = true;
  return mesh;
}

const faints = new WeakMap<Material, Material>();

/** Lets one look through what is printed, or not any more. The print stays there faintly. */
export function seeThrough(mesh: Mesh, on: boolean) {
  const own: Material = mesh.userData.print ?? mesh.material;
  mesh.userData.print = own;
  let faint = faints.get(own);
  if (on && !faint && own instanceof MeshStandardNodeMaterial) {
    faint = new MeshStandardNodeMaterial({ map: own.map, roughness: 0.55, metalness: 0 });
    Object.assign(faint, { transparent: true, opacity: 0.2, depthWrite: false });
    faints.set(own, faint);
  }
  mesh.material = on && faint ? faint : own;
}

function ticks(g: CanvasRenderingContext2D, count: number, from: number, to: number, width: number) {
  g.lineWidth = width;
  g.beginPath();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    g.moveTo(from * Math.sin(a), -from * Math.cos(a));
    g.lineTo(to * Math.sin(a), -to * Math.cos(a));
  }
  g.stroke();
}

function circle(g: CanvasRenderingContext2D, r: number, width: number) {
  g.lineWidth = width;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.stroke();
}

const rings = new Map<string, Mesh>();

/** A printed disc with openings of any shape. */
function pierced(inner: number, outer: number, windows: Vec2[][]) {
  const points = (loop: Vec2[]) => loop.map(([x, y]) => new Vector2(x, y));
  const shape = new Shape(points(round(outer, 160)));
  for (const loop of [round(inner, 48), ...windows]) shape.holes.push(new Path(points(loop)));
  const geometry = new ShapeGeometry(shape);
  const at = geometry.getAttribute('position');
  const uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    uv[2 * i] = at.getX(i) / (2 * outer) + 0.5;
    uv[2 * i + 1] = at.getY(i) / (2 * outer) + 0.5;
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}

/** The days of the month around a ring. The first one stands in the window, which is `at` degrees from x. */
export function dayRing(inner: number, outer: number, middle: number, days: number, at: number) {
  return printed(inner, outer, 2048, (g, mm) => {
    g.font = `500 ${outer * 0.125 * mm}px ${FONT}`;
    for (let i = 0; i < days; i++) {
      // The canvas counts down the page, so angles go the other way.
      const a = (at * TAU) / 360 - (i / days) * TAU;
      g.save();
      g.rotate(-a);
      g.translate(middle * mm, 0);
      g.rotate((at * TAU) / 360);
      g.fillText(String(i + 1), 0, 0);
      g.restore();
    }
  });
}

/** A disc with marks and words printed on it, given in millimetres before they are made `k` times as large. */
export function printedDisc(radius: number, k: number, marks: Ticks[], words: Word[]) {
  return printed(0, radius, words.length > 12 ? 1024 : 512, (g, mm) => {
    const px = mm * k;
    if (marks.length > 0) circle(g, radius * 0.985 * mm, 0.012 * radius * mm);
    for (const t of marks) ticks(g, t.count, t.from * px, t.to * px, (t.wide ? 0.024 : 0.012) * radius * mm);
    for (const w of words) {
      g.save();
      // The canvas counts down the page, so angles go the other way.
      g.translate(w.x * px, -w.y * px);
      g.rotate(-(w.turn ?? 0));
      g.font = `500 ${w.size * px}px ${FONT}`;
      g.fillText(w.text, 0, w.size * px * 0.06);
      g.restore();
    }
  });
}

/** A small scale around a hand that has a place of its own on the dial. */
export function smallRing(outer: number, count: number, long: number, inner = outer * 0.04) {
  return printed(inner, outer, 512, (g, mm) => {
    circle(g, outer * 0.97 * mm, 0.35 * mm);
    circle(g, outer * 0.86 * mm, 0.35 * mm);
    ticks(g, count, outer * 0.86 * mm, outer * 0.97 * mm, 0.4 * mm);
    ticks(g, count / long, outer * 0.72 * mm, outer * 0.97 * mm, 0.9 * mm);
  });
}

/** The printed face of a dial: a minute track, and Roman numerals unless it gets marks of metal. */
export function hourRing(inner: number, outer: number, plain: boolean, windows: Vec2[][] = []): Mesh {
  const key = JSON.stringify([inner, outer, plain, windows]);
  const known = rings.get(key);
  // The picture is worth keeping, because it takes longer to paint than everything else on a dial.
  if (known) return new Mesh(known.geometry, known.material);
  if (rings.size > 8) rings.clear();
  const draw: Draw = (g, mm) => {
    const band = outer - inner;
    // The dial of a skeleton clock is a ring, which has room for the numerals only when they are smaller.
    const slim = inner > outer * 0.5;
    const rail = outer - band * (slim ? 0.12 : plain ? 0.05 : 0.09);
    const low = rail - band * (slim ? 0.13 : plain ? 0.045 : 0.07);
    circle(g, low * mm, outer * 0.003 * mm);
    if (!plain) circle(g, rail * mm, outer * 0.003 * mm);
    ticks(g, 60, low * mm, rail * mm, outer * 0.0045 * mm);
    ticks(g, 12, low * mm, rail * mm, outer * 0.015 * mm);
    if (plain) return;
    const [size, middle] = slim ? [band * 0.56, inner + band * 0.37] : [outer * 0.23, outer * 0.68];
    g.font = `500 ${size * mm}px ${FONT}`;
    ROMAN.forEach((numeral, i) => {
      // An opening takes the place of what it cuts into.
      const [x, y] = [Math.sin((i / 12) * TAU) * middle, Math.cos((i / 12) * TAU) * middle];
      if (windows.some((w) => w.some(([u, v]) => Math.hypot(u - x, v - y) < outer * 0.14))) return;
      g.save();
      g.rotate((i / 12) * TAU);
      g.translate(0, -middle * mm);
      g.scale(0.8, 1);
      g.fillText(numeral, 0, 0);
      g.restore();
    });
  };
  const made = printed(
    inner,
    outer,
    2048,
    draw,
    windows.length > 0 ? pierced(inner, outer, windows) : undefined,
  );
  rings.set(key, made);
  return new Mesh(made.geometry, made.material);
}

/**
 * Marks of metal for the hours, set on the dial. The one at twelve is double. Their feet are at zero. Those
 * where something else is shown are left out.
 */
export const hourMarks = (outer: number, taken: (at: Vec2) => boolean, opening = 0) => {
  const place = (i: number, r: number): Vec2 => {
    const a = (i / 12) * TAU;
    return [r * Math.sin(a), r * Math.cos(a)];
  };
  // On a ring they are as long as it is wide, up to the track of minutes.
  const band = outer - opening;
  const [from, to] = opening > 0 ? [opening + band * 0.12, outer - band * 0.3] : [outer * 0.7, outer * 0.86];
  const free = Array.from({ length: 12 }, (_, i) => i).filter(
    (i) => ![from, (from + to) / 2, to].some((r) => taken(place(i, r))),
  );
  return shared(['hours', outer, opening, free.join()], () => {
    const [half, high] = [outer * 0.017, outer * 0.022];
    const bar = (x: number) => {
      const outline: Vec2[] = [
        [x - half, from],
        [x + half, from],
        [x + half, to],
        [x - half, to],
      ];
      return extrude(outline, [], 0, high, half * 0.45);
    };
    return merged(
      free.flatMap((i) =>
        (i === 0 ? [bar(-half * 1.5), bar(half * 1.5)] : [bar(0)]).map((b) => b.rotateZ((-i / 12) * TAU)),
      ),
    );
  });
};

/** A hand with a ridge along its middle, so that one side is always a little lighter than the other. */
export const needle = (length: number, width: number, tail: number, thick: number) =>
  shared(['needle', length, width, tail, thick], () => {
    const edge: Vec2[] = [
      [0, -tail],
      [width, length * 0.12],
      [width * 0.16, length],
      [-width * 0.16, length],
      [-width, length * 0.12],
    ];
    const spine = edge.map(([, y]): [number, number, number] => [0, y, thick]);
    const position: number[] = [];
    const face = (...points: number[][]) => position.push(...points.flat());
    edge.forEach((a, i) => {
      const j = (i + 1) % edge.length;
      const b = edge[j] as Vec2;
      const [p, q] = [
        [...a, 0],
        [...b, 0],
      ];
      face(p, q, spine[j] as number[]);
      face(p, spine[j] as number[], spine[i] as number[]);
      face(p, [...a, -thick * 0.5], [...b, -thick * 0.5]);
      face(p, [...b, -thick * 0.5], q);
      if (i > 0 && i < edge.length - 1)
        face([...(edge[0] as Vec2), -thick * 0.5], [...b, -thick * 0.5], [...a, -thick * 0.5]);
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.computeVertexNormals();
    return geometry;
  });

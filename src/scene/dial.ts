import {
  BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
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
  };
  paint();
  // The numerals need the typeface, which may still be on its way.
  document.fonts.load(`500 40px ${FONT}`).then(paint, () => {});
  const material = new MeshStandardNodeMaterial({ map: texture, roughness: 0.55, metalness: 0 });
  const mesh = new Mesh(shape ?? new RingGeometry(inner, outer, 128, 1), material);
  mesh.receiveShadow = true;
  return mesh;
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

/** A small scale around a hand that has a place of its own on the dial. */
export function smallRing(outer: number, count: number, long: number) {
  return printed(outer * 0.04, outer, 512, (g, mm) => {
    circle(g, outer * 0.97 * mm, 0.35 * mm);
    circle(g, outer * 0.86 * mm, 0.35 * mm);
    ticks(g, count, outer * 0.86 * mm, outer * 0.97 * mm, 0.4 * mm);
    ticks(g, count / long, outer * 0.72 * mm, outer * 0.97 * mm, 0.9 * mm);
  });
}

export function hourRing(inner: number, outer: number, batons: boolean, windows: Vec2[][] = []) {
  const shape = windows.length > 0 ? pierced(inner, outer, windows) : undefined;
  const draw: Draw = (g, mm) => {
    const band = outer - inner;
    const rail = outer - band * 0.12;
    circle(g, rail * mm, 0.5 * mm);
    circle(g, (rail - band * 0.13) * mm, 0.5 * mm);
    ticks(g, 60, (rail - band * 0.13) * mm, rail * mm, 0.6 * mm);
    ticks(g, 12, (rail - band * 0.13) * mm, rail * mm, 2 * mm);
    if (batons) {
      ticks(g, 12, outer * 0.52 * mm, (rail - band * 0.22) * mm, outer * 0.032 * mm);
      return;
    }
    g.font = `500 ${outer * 0.24 * mm}px ${FONT}`;
    ROMAN.forEach((numeral, i) => {
      g.save();
      g.rotate((i / 12) * TAU);
      g.translate(0, -outer * 0.6 * mm);
      g.scale(0.8, 1);
      g.fillText(numeral, 0, 0);
      g.restore();
    });
  };
  return printed(inner, outer, 2048, draw, shape);
}

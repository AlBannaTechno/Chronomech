import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Mesh,
  MeshStandardNodeMaterial,
  RingGeometry,
  SRGBColorSpace,
} from 'three/webgpu';
import type { Vec2 } from '../engine/gear';
import { awake } from './awake';
import { shared } from './shared';
import { extrude, merged } from './solids';

const ENAMEL = '#f3ece0';
const INK = '#33291f';
const FONT = '"Jost Variable", "Jost", sans-serif';
const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const TAU = Math.PI * 2;

type Draw = (g: CanvasRenderingContext2D, mm: number) => void;

/** A flat printed ring. The picture is drawn in millimetres around the middle of the ring. */
function printed(inner: number, outer: number, pixels: number, draw: Draw) {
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
  const mesh = new Mesh(new RingGeometry(inner, outer, 128, 1), material);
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

const rings = new Map<string, Mesh>();

/** The printed face of a dial: a minute track, and Roman numerals unless it gets marks of metal. */
export function hourRing(inner: number, outer: number, plain: boolean): Mesh {
  const key = [inner, outer, plain].join();
  const known = rings.get(key);
  // The picture is worth keeping, because it takes longer to paint than everything else on a dial.
  if (known) return new Mesh(known.geometry, known.material);
  if (rings.size > 8) rings.clear();
  const made = printed(inner, outer, 2048, (g, mm) => {
    const band = outer - inner;
    const rail = outer - band * (plain ? 0.05 : 0.09);
    const low = rail - band * (plain ? 0.045 : 0.07);
    circle(g, low * mm, outer * 0.003 * mm);
    if (!plain) circle(g, rail * mm, outer * 0.003 * mm);
    ticks(g, 60, low * mm, rail * mm, outer * 0.0045 * mm);
    ticks(g, 12, low * mm, rail * mm, outer * 0.015 * mm);
    if (plain) return;
    g.font = `500 ${outer * 0.23 * mm}px ${FONT}`;
    ROMAN.forEach((numeral, i) => {
      g.save();
      g.rotate((i / 12) * TAU);
      g.translate(0, -outer * 0.68 * mm);
      g.scale(0.8, 1);
      g.fillText(numeral, 0, 0);
      g.restore();
    });
  });
  rings.set(key, made);
  return new Mesh(made.geometry, made.material);
}

/** Marks of metal for the hours, set on the dial. The one at twelve is double. Their feet are at zero. */
export const hourMarks = (outer: number) =>
  shared(['hours', outer], () => {
    const [from, to, half, high] = [outer * 0.7, outer * 0.86, outer * 0.017, outer * 0.022];
    const bar = (x: number) =>
      extrude(
        [
          [x - half, from],
          [x + half, from],
          [x + half, to],
          [x - half, to],
        ],
        [],
        0,
        high,
        half * 0.45,
      );
    return merged(
      Array.from({ length: 12 }, (_, i) =>
        i === 0 ? [bar(-half * 1.5), bar(half * 1.5)] : [bar(0)],
      ).flatMap((bars, i) => bars.map((b) => b.rotateZ((-i / 12) * TAU))),
    );
  });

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

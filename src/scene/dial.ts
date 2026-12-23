import { CanvasTexture, Mesh, MeshStandardNodeMaterial, RingGeometry, SRGBColorSpace } from 'three/webgpu';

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

export function hourRing(inner: number, outer: number, batons: boolean) {
  return printed(inner, outer, 2048, (g, mm) => {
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
  });
}

/**
 * Draws the moving ink of a drawing on a canvas. While a machine runs, a browser that keeps the drawing as SVG
 * works through all of it again for each picture. Here only the outlines are drawn, with the same lines and
 * colours, which takes a small part of that time. The SVG stays what everything else is measured by, and is
 * shown again as soon as the machine stands still.
 */
type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

const STILL: Matrix = [1, 0, 0, 1, 0, 0];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Reads the `transform` of an SVG element. */
export function matrixOf(text: string | null): Matrix {
  let all = STILL;
  for (const [, name, list = ''] of (text ?? '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = list
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const [p = 0, q = 0, r = 0] = v;
    if (name === 'translate') all = times(all, [1, 0, 0, 1, p, q]);
    else if (name === 'scale') all = times(all, [p, 0, 0, v.length > 1 ? q : p, 0, 0]);
    else if (name === 'matrix') all = times(all, v as unknown as Matrix);
    else if (name === 'rotate') {
      const [c, s] = [Math.cos((p * Math.PI) / 180), Math.sin((p * Math.PI) / 180)];
      all = times(all, [c, s, -s, c, q - c * q + s * r, r - s * q - c * r]);
    }
  }
  return all;
}

/** An element with everything it hangs on: `up` is where that is in the list. */
interface Joint {
  element: Element;
  up: number;
  own: Matrix;
  now: Matrix;
}
interface Shape {
  element: Element;
  joint: number;
  path: Path2D;
  text: { words: string; size: number; font: string; align: CanvasTextAlign; x: number; y: number } | null;
  fill: string | null;
  see: number;
  rule: CanvasFillRule;
  stroke: string | null;
  width: number;
  /** Whether its lines keep their width at every size. */
  thin: boolean;
  dash: number[];
  /** How far it reaches from its own zero, before it is turned and moved. */
  reach: number;
  /** Where it was drawn, and whether its outline is another one since then. */
  drawn: Matrix | null;
  bent: boolean;
  /** Goes up whenever it moves and down while it does not. */
  heat: number;
  hot: boolean;
}
/** Neighbours that stand still are kept as one picture. */
interface Sheet {
  shapes: Shape[];
  canvas: HTMLCanvasElement | null;
  fresh: boolean;
}

/** Nobody sees a line move by less than this, in pixels of the screen. */
const UNSEEN = 0.12;
const [WARMS, HOT, HOTTEST] = [10, 20, 40];
/** Fewer than this are drawn as fast as a picture of them, and more pictures than this take too much memory. */
const [WORTH, SHEETS] = [4, 4];

/** The numbers of an outline say how far it can reach at the most. */
function reachOf(e: Element): number {
  const names = ['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2'];
  if (e.tagName !== 'path') return 2 * Math.max(...names.map((n) => Math.abs(number(e, n))));
  let most = 0;
  for (const [n] of (e.getAttribute('d') ?? '').matchAll(/-?\d*\.?\d+(?:e-?\d+)?/g))
    most = Math.max(most, Math.abs(Number(n)));
  return most * Math.SQRT2;
}

const movedBy = (m: Matrix, n: Matrix, reach: number) =>
  Math.max(Math.abs(m[0] - n[0]), Math.abs(m[1] - n[1]), Math.abs(m[2] - n[2]), Math.abs(m[3] - n[3])) *
    reach +
  Math.max(Math.abs(m[4] - n[4]), Math.abs(m[5] - n[5]));

const number = (e: Element, name: string) => Number(e.getAttribute(name) ?? 0);

function outline(e: Element): Path2D | null {
  const path = new Path2D(e.tagName === 'path' ? (e.getAttribute('d') ?? '') : undefined);
  if (e.tagName === 'path') return path;
  if (e.tagName === 'line') {
    path.moveTo(number(e, 'x1'), number(e, 'y1'));
    path.lineTo(number(e, 'x2'), number(e, 'y2'));
  } else if (e.tagName === 'circle') {
    path.arc(number(e, 'cx'), number(e, 'cy'), number(e, 'r'), 0, 2 * Math.PI);
    path.closePath();
  } else if (e.tagName === 'ellipse') {
    const [x, y, rx, ry] = ['cx', 'cy', 'rx', 'ry'].map((n) => number(e, n)) as [
      number,
      number,
      number,
      number,
    ];
    path.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    path.closePath();
  } else if (e.tagName === 'rect') {
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((n) => number(e, n)) as [
      number,
      number,
      number,
      number,
    ];
    const rx = Math.min(number(e, e.hasAttribute('rx') ? 'rx' : 'ry'), w / 2);
    const ry = Math.min(number(e, e.hasAttribute('ry') ? 'ry' : 'rx'), h / 2);
    if (rx > 0 && ry > 0) path.roundRect(x, y, w, h, { x: rx, y: ry });
    else path.rect(x, y, w, h);
  } else return null;
  return path;
}

export class Painter {
  private joints: Joint[] = [];
  private shapes: Shape[] = [];
  private byElement = new Map<Element, { joint?: Joint; shape?: Shape }>();
  /** Whether the ink has to be read again, and whether it holds something that only SVG can show. */
  private stale = true;
  private able = false;
  private sheets: Sheet[] = [];
  /** Canvases that are not in use. Each takes as much memory as the window. */
  private spare: HTMLCanvasElement[] = [];
  private readonly observer: MutationObserver;

  constructor(
    private readonly ink: SVGGElement,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.observer = new MutationObserver((list) => this.noticed(list));
    this.observer.observe(ink, { subtree: true, childList: true, attributes: true, characterData: true });
  }

  /** To move, zoom or hide the drawing changes nothing in it. */
  private noticed(list: MutationRecord[]) {
    const [first] = this.joints;
    if (first) first.own = matrixOf(this.ink.getAttribute('transform'));
    const outside = ['transform', 'style'];
    if (!list.every((m) => m.target === this.ink && outside.includes(m.attributeName ?? '')))
      this.stale = true;
  }

  /** Reads the ink as the browser would draw it. False when it holds something that is only drawn as SVG. */
  private read(): boolean {
    this.joints = [];
    this.shapes = [];
    this.byElement = new Map();
    this.spare = this.canvases();
    this.sheets = [];
    this.stale = false;
    const visit = (element: Element, up: number): boolean => {
      const transform = element.getAttribute('transform');
      let joint = up;
      const known: { joint?: Joint; shape?: Shape } = {};
      // What gets its place by the simulation has none before it is first written.
      const moves = element instanceof SVGElement && Object.keys(element.dataset).length > 0;
      if (transform || moves || up < 0) {
        known.joint = { element, up, own: matrixOf(transform), now: STILL };
        joint = this.joints.push(known.joint) - 1;
      }
      this.byElement.set(element, known);
      const style = getComputedStyle(element);
      if (style.opacity !== '1') return false;
      if (element.tagName === 'g') return [...element.children].every((e) => visit(e, joint));
      if (element.tagName === 'title') return true;
      const words = element.tagName === 'text';
      const path = words ? new Path2D() : outline(element);
      if (!path || /url\(/.test(style.fill + style.stroke)) return false;
      const size = Number.parseFloat(style.fontSize);
      known.shape = {
        ...{ element, joint, path, drawn: null, bent: false, heat: 0, hot: false },
        reach: words ? size * (element.textContent ?? '').length : reachOf(element),
        text: words
          ? {
              ...{ words: element.textContent ?? '', size, x: number(element, 'x'), y: number(element, 'y') },
              font: `${style.fontWeight} SIZE ${style.fontFamily}`,
              align: style.textAnchor === 'middle' ? 'center' : style.textAnchor === 'end' ? 'right' : 'left',
            }
          : null,
        fill: style.fill === 'none' ? null : style.fill,
        see: Number(style.fillOpacity),
        rule: style.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
        stroke: style.stroke === 'none' ? null : style.stroke,
        width: Number.parseFloat(style.strokeWidth),
        thin: style.vectorEffect === 'non-scaling-stroke',
        dash:
          style.strokeDasharray === 'none'
            ? []
            : style.strokeDasharray.split(/[\s,]+/).map(Number.parseFloat),
      };
      this.shapes.push(known.shape);
      return true;
    };
    return visit(this.ink, -1);
  }

  /** Takes a new place or outline for an element. */
  readonly put = (element: Element, name: 'transform' | 'd', value: string) => {
    const known = this.byElement.get(element);
    if (name === 'd') {
      if (known?.shape) Object.assign(known.shape, { path: new Path2D(value), bent: true });
    } else if (known?.joint) known.joint.own = matrixOf(value);
  };

  /** Draws the ink with what `pose` puts. False when it has to be shown as SVG. */
  paint(size: { width: number; height: number }, pose: (put: Painter['put']) => void): boolean {
    // What was changed just now has not been told yet.
    const news = this.observer.takeRecords();
    if (news.length > 0) this.noticed(news);
    if (this.stale) this.able = this.read();
    const g = this.able ? this.canvas.getContext('2d') : null;
    if (!g) return false;
    pose(this.put);
    const fine = window.devicePixelRatio;
    const [w, h] = [Math.round(size.width * fine), Math.round(size.height * fine)];
    // Before the window has been measured there is no place for a picture.
    if (w === 0 || h === 0) return true;
    const resized = this.canvas.width !== w || this.canvas.height !== h;
    if (resized) for (const c of [this.canvas, ...this.canvases()]) Object.assign(c, { width: w, height: h });
    for (const j of this.joints) {
      const up = this.joints[j.up];
      j.now = times(up ? up.now : [fine, 0, 0, fine, 0, 0], j.own);
    }
    if (!this.stir(resized)) return true;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    for (const sheet of this.sheets) {
      const { canvas, shapes } = sheet;
      const on = canvas?.getContext('2d');
      if (!canvas || !on) {
        for (const s of shapes) this.draw(g, s, fine);
        continue;
      }
      if (!sheet.fresh) {
        sheet.fresh = true;
        on.setTransform(1, 0, 0, 1, 0, 0);
        on.clearRect(0, 0, w, h);
        for (const s of shapes) this.draw(on, s, fine);
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.drawImage(canvas, 0, 0);
    }
    return true;
  }

  private canvases() {
    return [...this.sheets.flatMap((s) => s.canvas ?? []), ...this.spare];
  }

  /** Finds out what has moved far enough to be seen. False when nothing has. */
  private stir(all: boolean): boolean {
    let [moved, sorted] = [all, this.sheets.length > 0];
    for (const sheet of this.sheets.length > 0 ? this.sheets : [{ shapes: this.shapes, fresh: false }])
      for (const s of sheet.shapes) {
        const { now } = this.joints[s.joint] as Joint;
        s.heat = Math.max(0, s.heat - 1);
        if (all || s.bent || !s.drawn || movedBy(s.drawn, now, s.reach) > UNSEEN) {
          s.heat = Math.min(HOTTEST, s.heat + WARMS);
          Object.assign(s, { drawn: now, bent: false });
          sheet.fresh = false;
          moved = true;
        }
        const hot = s.hot ? s.heat > 0 : s.heat > HOT;
        if (hot !== s.hot) sorted = false;
        s.hot = hot;
      }
    if (!sorted) this.sort();
    return moved || !sorted;
  }

  /** Puts neighbours that stand still together. What lies above and below each other stays so. */
  private sort() {
    this.spare = this.canvases();
    this.sheets = [];
    for (const s of this.shapes) {
      const last = this.sheets.at(-1);
      if (last && last.shapes[0]?.hot === s.hot) last.shapes.push(s);
      else this.sheets.push({ shapes: [s], canvas: null, fresh: false });
    }
    const still = this.sheets.filter((s) => !s.shapes[0]?.hot && s.shapes.length >= WORTH);
    still.sort((a, b) => b.shapes.length - a.shapes.length);
    for (const sheet of still.slice(0, SHEETS)) {
      sheet.canvas = this.spare.pop() ?? document.createElement('canvas');
      const { width, height } = this.canvas;
      if (sheet.canvas.width !== width || sheet.canvas.height !== height)
        Object.assign(sheet.canvas, { width, height });
    }
    // An empty canvas takes no memory, also where the browser is slow to clear it away.
    for (const c of this.spare) Object.assign(c, { width: 0, height: 0 });
    this.spare = [];
  }

  private draw(g: CanvasRenderingContext2D, s: Shape, fine: number) {
    const m = s.drawn ?? STILL;
    g.miterLimit = 4;
    if (s.text) return this.write(g, s, m);
    g.setTransform(...m);
    if (s.fill && s.see > 0) {
      g.globalAlpha = s.see;
      g.fillStyle = s.fill;
      g.fill(s.path, s.rule);
    }
    if (!s.stroke || s.width === 0) return;
    g.globalAlpha = 1;
    g.strokeStyle = s.stroke;
    const [across, up] = [Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])];
    if (!s.thin || Math.abs(across / up - 1) < 1e-3) {
      const by = s.thin ? fine / across : 1;
      g.lineWidth = s.width * by;
      g.setLineDash(s.dash.length > 0 ? s.dash.map((d) => d * by) : s.dash);
      g.stroke(s.path);
      return;
    }
    // Squeezed along one side, only its points are, and not the line around it.
    const squeezed = new Path2D();
    squeezed.addPath(s.path, new DOMMatrix([...m]));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.lineWidth = s.width * fine;
    g.setLineDash(s.dash.map((d) => d * fine));
    g.stroke(squeezed);
  }

  private write(g: CanvasRenderingContext2D, s: Shape, m: Matrix) {
    if (!s.text || !s.fill) return;
    const { words, size, font, align, x, y } = s.text;
    // Letters of a millimetre are set at the size that they are seen at.
    const by = Math.hypot(m[0], m[1]);
    g.setTransform(...times(m, [1 / by, 0, 0, 1 / by, x, y]));
    g.font = font.replace('SIZE', `${size * by}px`);
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.globalAlpha = s.see;
    g.fillStyle = s.fill;
    const { fontBoundingBoxAscent: above, fontBoundingBoxDescent: below } = g.measureText(words);
    const central = s.element.getAttribute('dominant-baseline') === 'central';
    g.fillText(words, 0, central ? (above - below) / 2 : 0);
  }

  dispose() {
    for (const c of this.canvases()) Object.assign(c, { width: 0, height: 0 });
    this.observer.disconnect();
  }
}

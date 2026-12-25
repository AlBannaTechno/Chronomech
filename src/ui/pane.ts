import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Point } from '../engine/design';
import type { Bounds } from '../engine/frame';

/** What part of a drawing a window shows: the point in its middle, and pixels for each millimetre. */
export interface Eye {
  x: number;
  y: number;
  k: number;
}

export interface Pane {
  svg: RefObject<SVGSVGElement | null>;
  size: { width: number; height: number };
  eye: Eye;
  /** Drawing millimetres to window pixels. */
  project: (p: Point) => Point;
  /** Pointer to drawing millimetres. */
  locate: (e: { clientX: number; clientY: number }) => Point;
  fit: () => void;
  zoom: (factor: number, at?: Point) => void;
  pan: (dx: number, dy: number) => void;
  /** For the group that holds everything drawn in millimetres. */
  transform: string;
}

const RESERVE = 36;

/** Panning and zooming for a drawing. `mirror` turns left and right around, for the other side of a movement. */
export function usePane(bounds: Bounds, mirror = false, fitted = 0, margin = RESERVE): Pane {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [eye, setEye] = useState<Eye | null>(null);
  const side = mirror ? -1 : 1;
  const latest = useRef(bounds);
  latest.current = bounds;

  useLayoutEffect(() => {
    const element = svg.current;
    if (!element) return;
    const read = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(read);
    observer.observe(element);
    read();
    return () => observer.disconnect();
  }, []);

  const whole = useCallback((): Eye => {
    const b = latest.current;
    const { width, height } = size;
    // A small window keeps less free around the drawing.
    const [beside, above] = [Math.min(margin, width * 0.12), Math.min(margin, height * 0.15)];
    const k = Math.max(
      0.01,
      Math.min((width - beside * 2) / (b.right - b.left), (height - above * 2) / (b.top - b.bottom)),
    );
    return { x: (side * (b.left + b.right)) / 2, y: (b.top + b.bottom) / 2, k };
  }, [size, side, margin]);

  // Until a person zooms or pans, the whole drawing stays in its window. It does not come closer by itself,
  // so that what was just placed stays under the pointer with room beside it.
  const [asked, ask] = useState(0);
  useEffect(() => setEye(null), [fitted, mirror]);
  const kept = useRef<{ eye: Eye; key: string } | null>(null);
  const key = [fitted, mirror, asked, size.width, size.height].join();
  const seen = (e: Eye) => {
    const [w, h] = [size.width / 2 / e.k, size.height / 2 / e.k];
    const [x, y] = [side * e.x, e.y];
    return bounds.left >= x - w && bounds.right <= x + w && bounds.bottom >= y - h && bounds.top <= y + h;
  };
  if (kept.current?.key !== key || !seen(kept.current.eye)) kept.current = { eye: whole(), key };
  const now = eye ?? kept.current.eye;
  const { width, height } = size;

  const project = (p: Point): Point => ({
    x: width / 2 + (side * p.x - now.x) * now.k,
    y: height / 2 - (p.y - now.y) * now.k,
  });
  const locate = (e: { clientX: number; clientY: number }): Point => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    return {
      x: side * ((e.clientX - box.left - width / 2) / now.k + now.x),
      y: now.y - (e.clientY - box.top - height / 2) / now.k,
    };
  };
  const zoom = (factor: number, at?: Point) => {
    const k = Math.min(4000, Math.max(0.005, now.k * factor));
    const about = at ? { x: side * at.x, y: at.y } : { x: now.x, y: now.y };
    const r = now.k / k;
    setEye({ x: about.x + (now.x - about.x) * r, y: about.y + (now.y - about.y) * r, k });
  };
  const pan = (dx: number, dy: number) => setEye({ ...now, x: now.x - dx / now.k, y: now.y + dy / now.k });

  const fit = () => {
    setEye(null);
    ask((n) => n + 1);
  };

  // React listens to the wheel passively, which would let the page scroll or zoom as well.
  const act = useRef({ zoom, pan, locate });
  act.current = { zoom, pan, locate };
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Two fingers on a trackpad move the drawing. A pinch or a mouse wheel zooms.
      const fingers = !e.ctrlKey && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40) && e.deltaMode === 0;
      if (fingers) act.current.pan(-e.deltaX, -e.deltaY);
      else act.current.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), act.current.locate(e));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  return {
    ...{ svg, size, eye: now, project, locate, zoom, pan, fit },
    transform: `matrix(${side * now.k} 0 0 ${-now.k} ${width / 2 - now.x * now.k} ${height / 2 + now.y * now.k})`,
  };
}

/** A round distance between grid lines or numbers, at least `least` pixels apart. */
export function niceStep(k: number, least: number): number {
  const raw = least / k;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((s) => s * power >= raw) ?? 10;
  return step * power;
}

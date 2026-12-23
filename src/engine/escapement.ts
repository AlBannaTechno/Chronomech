import type { Vec2 } from './gear';

/**
 * Geometry of a lever or deadbeat escapement. The pallets are not drawn by hand: their impulse faces
 * are the path the tooth tip takes across the moving pallet, so tooth and pallet always touch exactly.
 *
 * One beat is one swing of the balance or pendulum through its middle. During the beat the pallet that
 * holds the wheel lets go of a tooth, is pushed by it, and the other pallet catches the next tooth.
 */
export interface EscapementSpec {
  type: 'lever' | 'deadbeat';
  teeth: number;
  /** Radius to the tooth tips, mm. */
  radius: number;
  /** Teeth between the two pallets. Always a whole number and a half. */
  span: number;
  /** Direction from the escape wheel to the pivot of the pallets, radians. */
  axis: number;
  /** Swing of the pallets from one side to the other, radians. */
  palletSwing: number;
}

/** Shares of a beat: the lock slides off, the tooth pushes, the wheel falls free. */
const UNLOCKED = 0.18;
const LET_GO = 0.88;
const CAUGHT = 0.97;
/** Part of the wheel's advance that pushes the pallet. The rest is free drop. */
const PUSH = 0.76;

const TAU = Math.PI * 2;
const polar = (r: number, a: number): Vec2 => [r * Math.cos(a), r * Math.sin(a)];

/** Angle the wheel advances with each beat. */
export const beatAngle = (e: EscapementSpec) => Math.PI / e.teeth;
const halfSpan = (e: EscapementSpec) => (e.span * Math.PI) / e.teeth;

/** Distance between escape wheel and pallet pivot: the pallets meet the teeth at a right angle. */
export const palletDistance = (e: EscapementSpec) => e.radius / Math.cos(halfSpan(e));

/** How far the wheel has moved on, as a share of the whole beat, when the beat is `s` complete. */
export function wheelAdvance(s: number): number {
  if (s <= UNLOCKED) return 0;
  if (s <= LET_GO) return (PUSH * (s - UNLOCKED)) / (LET_GO - UNLOCKED);
  if (s >= CAUGHT) return 1;
  const drop = (s - LET_GO) / (CAUGHT - LET_GO);
  return PUSH + (1 - PUSH) * drop * drop;
}

/** Rotation of the wheel when `released` beats have passed. `turning` is 1 for anticlockwise. */
export const wheelAngle = (e: EscapementSpec, released: number, turning: 1 | -1) =>
  e.axis + halfSpan(e) - turning * (PUSH / 2) * beatAngle(e) + turning * beatAngle(e) * released;

/** Closed outline of the escape wheel, with a tooth tip at angle zero. */
export function escapeWheelOutline(e: EscapementSpec, turning: 1 | -1): Vec2[] {
  const pitch = TAU / e.teeth;
  const root = e.radius * (e.type === 'lever' ? 0.76 : 0.8);
  // Only the tip may touch a pallet, so the leading side of each tooth falls away behind it.
  const tooth: Vec2[] =
    e.type === 'lever'
      ? [
          [root, -0.27],
          [e.radius * 0.9, -0.13],
          [e.radius, 0],
          [e.radius * 0.972, -0.1],
          [e.radius * 0.93, -0.215],
          [e.radius * 0.86, -0.27],
          [root, -0.42],
        ]
      : [
          [root, -0.2],
          [e.radius, 0],
          [e.radius * 0.998, -0.035],
          [root, -0.44],
        ];
  const outline: Vec2[] = [];
  for (let i = 0; i < e.teeth; i++) {
    for (const [r, share] of [...tooth].reverse()) outline.push(polar(r, (i + share) * pitch));
    for (let k = 1; k < 4; k++) {
      const share = tooth[0]?.[1] ?? 0;
      const next = 1 + (tooth.at(-1)?.[1] ?? 0);
      outline.push(polar(root, (i + share + ((next - share) * k) / 4) * pitch));
    }
  }
  return turning === 1 ? outline : outline.map(([x, y]): Vec2 => [x, -y]).reverse();
}

export interface PalletShape {
  /** Outline of each jewel or steel pallet, around the pivot, with the pallets at mid-swing. */
  entry: Vec2[];
  exit: Vec2[];
  /** Middle of the end where each pallet joins its arm. */
  entryRoot: Vec2;
  exitRoot: Vec2;
}

export function palletShapes(e: EscapementSpec, turning: 1 | -1): PalletShape {
  const distance = palletDistance(e);
  const pivot = polar(distance, e.axis);
  const swing = e.palletSwing / 2;
  const body = e.type === 'lever' ? 0.3 : 0.24;

  const pallet = (side: 1 | -1) => {
    // Tooth tip across the beat, as seen from the pallet it pushes.
    const seen = (s: number): { r: number; a: number } => {
      const advance = turning * beatAngle(e) * (wheelAdvance(s) - PUSH / 2);
      const [x, y] = polar(e.radius, e.axis + side * halfSpan(e) + advance);
      const palletAngle = side * swing * (1 - 2 * s);
      const a = Math.atan2(y - pivot[1], x - pivot[0]) - palletAngle;
      return { r: Math.hypot(x - pivot[0], y - pivot[1]), a };
    };
    const face = Array.from({ length: 13 }, (_, i) => seen(UNLOCKED + ((LET_GO - UNLOCKED) * i) / 12));
    const first = face[0] as { r: number; a: number };
    const last = face.at(-1) as { r: number; a: number };
    const end = first.a - side * body;
    const arc = (r: number, from: number, to: number) =>
      Array.from({ length: 9 }, (_, i) => polar(r, from + ((to - from) * i) / 8));
    return {
      outline: [
        ...face.map(({ r, a }) => polar(r, a)),
        ...arc(last.r, last.a, end).slice(1),
        ...arc(first.r, end, first.a).slice(0, -1),
      ],
      root: polar((first.r + last.r) / 2, end + side * body * 0.2),
    };
  };
  const entry = pallet(1);
  const exit = pallet(-1);
  return { entry: entry.outline, exit: exit.outline, entryRoot: entry.root, exitRoot: exit.root };
}

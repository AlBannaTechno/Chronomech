import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Design, isGear, KITS, nameOf, type Point } from '../engine/design';
import { type Handle, handlesOf, pulled, type Spot } from '../engine/handles';
import type { Vec3 } from '../engine/space';
import { analyse } from '../state/analysis';
import { useShown, useStore } from '../state/store';
import './hands.css';
import { niceStep } from './pane';
import { AddGear, Floating, HandleCard, QuickBar, useHand } from './Quick';

/**
 * The handles that change the size of what is selected, for the plan and the 3D view alike. A view only says
 * where a point is on the screen, and how far along a line the pointer is.
 */
export interface Sight {
  name: 'plan' | 'model';
  /** A point of the design in pixels of the view. */
  project: (p: Vec3) => Point | null;
  /** Pixels in a millimetre around a point. */
  scale: (p: Vec3) => number;
  /** How far the pointer is along a line, mm. Null when there is no telling. */
  run: (e: Pointer, spot: Spot) => number | null;
  /** The pointer in pixels of the view. */
  local: (e: Pointer) => Point;
  size: { width: number; height: number };
}
type Pointer = { clientX: number; clientY: number };

/** How large a handle is, and how far from the thing, in pixels. */
const GRIP = 13;
const OUT = { slide: 52, end: 18, rim: 18, side: 16, add: 18 };
/** Between two handles, so that a finger or a pointer cannot mean both. */
const APART = 28;
/** A way that is seen from its end is of no use. */
const SHORT = 0.25;

interface Grip {
  key: string;
  what: Handle['what'] | 'add';
  label: string;
  handle: Handle | null;
  spot: Spot;
  /** Where it is drawn, the point that it belongs to, and the way it goes on the screen. */
  at: Point;
  foot: Point;
  dir: Point;
}
interface Pull {
  handle: Handle;
  spot: Spot;
  from: number;
  start: Pointer;
  active: boolean;
}

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Finds a place on the screen for each handle, away from the others and from what is there already. */
export function layOut(
  handles: Omit<Grip, 'at' | 'foot' | 'dir' | 'spot'>[],
  spots: (key: string) => Spot[],
  sight: Pick<Sight, 'project' | 'scale'>,
  taken: Point[],
): Grip[] {
  const placed = [...taken];
  return handles.flatMap((h) => {
    for (const spot of spots(h.key)) {
      const foot = sight.project(spot.at);
      const k = sight.scale(spot.at);
      // A step of a few pixels shows where the way goes.
      const by = 10 / k;
      const next = foot && sight.project(spot.at.map((v, i) => v + (spot.way[i] ?? 0) * by) as Vec3);
      if (!foot || !next) continue;
      const long = apart(foot, next);
      if (long < 10 * SHORT) continue;
      const dir = { x: (next.x - foot.x) / (long || 1), y: (next.y - foot.y) / (long || 1) };
      let far = OUT[h.what];
      const place = () => ({ x: foot.x + dir.x * far, y: foot.y + dir.y * far });
      for (let i = 0; i < 40 && placed.some((p) => apart(p, place()) < APART); i++) far += 6;
      placed.push(place());
      return [{ ...h, spot, foot, dir, at: place() }];
    }
    return [];
  });
}

export function useGrips(sight: Sight | null, taken: Point[], middle: Point | null, busy: boolean) {
  const shown = useShown();
  const { design, draft, selection, tool, snap, follow, running, playing, view, set, edit } = useStore();
  const { at: hand } = useHand();
  const [pull, setPull] = useState<Pull | null>(null);
  /** The newest one. Pointer events can come faster than React draws. */
  const live = useRef<Pull | null>(null);
  const [near, setNear] = useState<string | null>(null);
  /** The handle whose numbers are open, or `add`. */
  const [card, setCard] = useState<string | null>(null);

  const id = tool === 'select' && !playing && selection.length === 1 ? selection[0] : undefined;
  const list = id === undefined ? [] : handlesOf(shown, id);
  const arbor = design.arbors.find((a) => a.id === id && !design.locked.includes(a.id));
  const end = list.find((h) => h.key === 'to');
  const shapes = [
    ...list.map((handle) => ({ key: handle.key, what: handle.what, label: handle.label, handle })),
    // The place for one more gear is past the far end, or past the near one.
    ...(arbor && end
      ? [{ key: 'add', what: 'add' as const, label: `Add a gear to ${arbor.name}`, handle: null }]
      : []),
  ];
  const spots = (key: string) =>
    key === 'add' ? (end?.spots ?? []) : (list.find((h) => h.key === key)?.spots ?? []);
  const grips = sight && !busy ? layOut(shapes, spots, sight, taken) : [];
  const inside = grips.filter(
    ({ at }) => sight && at.x > 0 && at.y > 0 && at.x < sight.size.width && at.y < sight.size.height,
  );

  const under = (e: Pointer, touch = false) => {
    if (!sight) return null;
    const p = sight.local(e);
    const found = inside
      .map((g) => ({ g, d: apart(g.at, p) }))
      .filter(({ d }) => d < GRIP * (touch ? 1.7 : 1.15))
      .sort((a, b) => a.d - b.d);
    return found[0]?.g ?? null;
  };
  const go = (next: Pull | null) => {
    live.current = next;
    setPull(next);
  };

  /** Takes a handle in the hand. False when there is none under the pointer. */
  const take = (e: Pointer & { pointerType?: string }, key?: string): boolean => {
    const grip = key ? grips.find((g) => g.key === key) : under(e, e.pointerType === 'touch');
    if (!grip || !sight) return false;
    if (!grip.handle) {
      setCard(card === 'add' ? null : 'add');
      return true;
    }
    const from = sight.run(e, grip.spot);
    // What is shown is the design itself here, because nothing else is being dragged.
    if (from !== null)
      go({
        ...{ handle: grip.handle, spot: grip.spot, from, active: false },
        start: { clientX: e.clientX, clientY: e.clientY },
      });
    return true;
  };

  /** Takes a handle that a drag of the thing itself turned out to mean. */
  const hold = (handle: Handle, spot: Spot, e: Pointer, start: Point): boolean => {
    const [x, y] = [start.x - spot.at[0], start.y - spot.at[1]];
    go({
      ...{ handle, spot, active: true, from: x * spot.way[0] + y * spot.way[1] },
      start: { clientX: e.clientX, clientY: e.clientY },
    });
    set({ draft: useStore.getState().design });
    return true;
  };

  const move = (e: Pointer & { altKey: boolean }) => {
    const p = live.current;
    if (!p || !sight) return;
    if (!p.active && Math.hypot(e.clientX - p.start.clientX, e.clientY - p.start.clientY) < 4) return;
    const { draft: now, design: own } = useStore.getState();
    // Escape has put everything back.
    if (p.active && now === null) return go(null);
    const run = sight.run(e, p.spot);
    if (run === null) return;
    const { step: least } = KITS[own.kind];
    const step = snap ? Math.max(least, niceStep(sight.scale(p.spot.at), 5)) : least;
    set({ draft: pulled(own, p.handle, run - p.from, step, follow && !e.altKey) });
    if (!p.active) setCard(null);
    go({ ...p, active: true });
  };

  /** Lets go. A press without a pull opens the numbers. */
  const drop = () => {
    const p = live.current;
    if (!p) return;
    go(null);
    if (!p.active) return setCard(card === p.handle.key ? null : p.handle.key);
    const { draft: now, design: own } = useStore.getState();
    if (now === own) set({ draft: null });
    else if (now) edit(now, selection);
  };
  const cancel = () => {
    if (!live.current) return;
    go(null);
    set({ draft: null });
  };

  useEffect(() => {
    if (live.current?.active && draft === null) go(null);
  }, [draft]);
  // Another selection starts afresh.
  useEffect(() => {
    if (live.current && !live.current.active) go(null);
    setCard(null);
    setNear(null);
  }, [id, tool]);
  useEffect(() => {
    if (card === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || (e.target instanceof Element && e.target.closest('input'))) return;
      setCard(null);
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [card]);

  const heldKey = pull?.handle.key;
  const hot = heldKey ?? (card === null ? near : null);
  const noted = inside.find((g) => g.key === hot);
  const visible = pull?.active ? inside.filter((g) => g.key === heldKey) : inside;
  const ink: ReactNode = (
    <>
      {visible.map((g) => (
        <GripInk key={g.key} grip={g} on={g.key === hot || g.key === card} />
      ))}
      {noted && sight && (
        <Note
          at={noted.at}
          width={sight.size.width}
          text={pull?.active ? sayPull(shown, noted, id) : sayGrip(noted)}
        />
      )}
    </>
  );

  const opened = card === 'add' ? null : grips.find((g) => g.key === card)?.handle;
  // With one view on the screen, that is the one.
  const mine = sight !== null && (view === 'plan' || view === 'model' ? view : hand) === sight.name;
  const clear = [...inside.map((g) => g.at), ...taken];
  const anchor = middle ?? inside[0]?.foot ?? null;
  const over: ReactNode =
    mine && anchor && selection.length > 0 && tool === 'select' && !busy && !pull && !draft ? (
      card !== null && (opened || (card === 'add' && arbor)) ? (
        <Floating key={card} className="handle-card" at={anchor} clear={clear} label="Numbers">
          {opened ? (
            <HandleCard handle={opened} onClose={() => setCard(null)} />
          ) : (
            arbor && <AddGear arborId={arbor.id} onDone={() => setCard(null)} />
          )}
        </Floating>
      ) : running ? null : (
        <Floating key="bar" className="quick-bar" at={anchor} clear={clear} label="Quick actions">
          <QuickBar onAdd={arbor ? () => setCard('add') : null} />
        </Floating>
      )
    ) : null;

  return {
    ...{ ink, over, take, hold, move, drop, cancel, under, live },
    /** Marks the handle under the pointer, and says whether there is one. */
    point: (e: Pointer): string | null => {
      const grip = under(e);
      if ((grip?.key ?? null) !== near) setNear(grip?.key ?? null);
      return grip ? (grip.what === 'add' ? 'pointer' : cursorFor(grip.dir)) : null;
    },
    away: () => setNear(null),
    pulling: pull?.active === true,
    any: list.length > 0,
  };
}

/** The arrow that fits a direction on the screen. */
function cursorFor({ x, y }: Point): string {
  const a = ((Math.atan2(-y, x) * 180) / Math.PI + 180) % 180;
  if (a < 22.5 || a >= 157.5) return 'ew-resize';
  return a < 67.5 ? 'nesw-resize' : a < 112.5 ? 'ns-resize' : 'nwse-resize';
}

const amount = (g: Grip) => {
  const n = g.handle?.numbers[0];
  if (!n) return '';
  const value = Number(n.value.toFixed(2));
  return n.unit ? `${n.label} ${value} ${n.unit}` : `${value} ${n.label.toLowerCase()}`;
};
const sayGrip = (g: Grip) => (g.handle ? `${g.label}: ${amount(g).toLowerCase()}` : g.label);
/** What a pull has come to, and which gears it meets there. */
function sayPull(design: Design, g: Grip, id: string | undefined): string {
  const part = design.parts.find((p) => p.id === id);
  if (!part || !isGear(part)) return amount(g);
  if (g.what === 'rim' && part.type !== 'worm')
    return `${amount(g)}, ${Number((part.teeth * part.module).toFixed(2))} mm across`;
  if (g.what !== 'slide') return amount(g);
  const mates = analyse(design).train.contacts.filter(
    (c) => !c.fault && (c.a.id === part.id || c.b.id === part.id),
  );
  const names = mates.map((c) => nameOf(design, c.a.id === part.id ? c.b.id : c.a.id));
  return names.length > 0 ? `${amount(g)}, in mesh with ${names.join(' and ')}` : amount(g);
}

function GripInk({ grip, on }: { grip: Grip; on: boolean }) {
  const { at, foot, dir, what, key } = grip;
  const turn = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  return (
    <g className="grip" data-grip={key} data-on={on}>
      <path className="stem" d={`M${foot.x} ${foot.y}L${at.x} ${at.y}`} />
      <g transform={`translate(${at.x} ${at.y}) rotate(${what === 'add' ? 0 : turn})`}>
        {what === 'slide' && (
          <>
            <path className="shape" d="M-6 -9H6A9 9 0 0 1 6 9H-6A9 9 0 0 1 -6 -9Z" />
            <path d="M-9 0H9M-5.5 -3.5L-9 0L-5.5 3.5M5.5 -3.5L9 0L5.5 3.5" />
          </>
        )}
        {what === 'end' && (
          <>
            <path className="shape" d="M-8 -8H3L11 0L3 8H-8Z" />
            <path d="M-4 -4V4M-1 0H6M3 -3L6 0L3 3" />
          </>
        )}
        {what === 'rim' && (
          <>
            <circle className="shape" r={10} />
            <path d="M-6 0H6M-3.2 -2.8L-6 0L-3.2 2.8M3.2 -2.8L6 0L3.2 2.8" />
          </>
        )}
        {what === 'side' && (
          <>
            <rect className="shape" x={-8} y={-8} width={16} height={16} rx={3} />
            <path d="M-4 -4V4M4 -4V4M-1.5 0H1.5" />
          </>
        )}
        {what === 'add' && (
          <>
            <circle className="shape" r={11} />
            <path d="M-5 0H5M0 -5V5" />
          </>
        )}
      </g>
    </g>
  );
}

/** A few words beside a handle, inside the window. */
function Note({ at, text, width }: { at: Point; text: string; width: number }) {
  const wide = text.length * 6.7 + 14;
  const x = Math.max(4, Math.min(width - wide - 4, at.x - wide / 2));
  const y = at.y < 66 ? at.y + 20 : at.y - 40;
  return (
    <g className="grip-note" pointerEvents="none">
      <rect x={x} y={y} width={wide} height={22} rx={5} />
      <text x={x + wide / 2} y={y + 15} textAnchor="middle">
        {text}
      </text>
    </g>
  );
}

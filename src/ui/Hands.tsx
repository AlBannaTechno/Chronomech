import { useEffect, useRef, useState } from 'react';
import type { GearSpot, MoveSpot } from '../engine/compose';
import { type Design, nameOf, type Point } from '../engine/design';
import { boundsOf, mainPlate, top } from '../engine/frame';
import type { Vec3 } from '../engine/space';
import type { Target } from '../engine/target';
import type { Viewport } from '../scene/Viewport';
import { analyse } from '../state/analysis';
import { type Tool, useShown, useStore } from '../state/store';
import { Dimension, millimetres } from './Dimension';
import { useGrips } from './Grips';
import './hands.css';
import { isDrawn } from '../engine/hand';
import { Icon } from './Icon';
import { rightClick } from './Menu';
import {
  canRaise,
  gripAt,
  holdOf,
  isFixed,
  leadOf,
  type Moving,
  moveTo,
  type Raising,
  raiseBy,
  sayHeight,
  sayMove,
  settleAt,
  takeHold,
  takeUp,
} from './moving';
import { Chooser, NEAR, STOP, several, tip } from './Plan';
import { type Click, type Coming, comingAt, type Found, loadOf, placeAt, seekAt } from './place';
import { places } from './places';
import { useHand } from './Quick';

type Spot = { clientX: number; clientY: number };
type Gesture =
  | (Moving & { type: 'move'; start: Spot; level: number; active: boolean; spot: MoveSpot | null })
  | (Raising & { type: 'raise'; start: Spot; from: number; hold: Vec3; active: boolean });

/** Pixels from the middle of what is held to the handle for its height, and how large a handle is. */
const STEM = 56;
const GRIP = 15;
/** Looking along the plates there is no telling how far away a point is, and from above no telling how high. */
const FLAT_FROM = 0.12;
const UP_TO = 0.965;
/** These are used in the plan. */
const IN_PLAN: Partial<Record<Tool, string>> = {
  bridge: 'Click the arbors that the bridge holds in the plan.',
  measure: 'Click two points in the plan to measure between them.',
};

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const press = (e: Spot, g: Spot) => Math.hypot(e.clientX - g.clientX, e.clientY - g.clientY);

/** What a click with the tool in hand would do at a place in the picture. */
interface Aim {
  p: Point;
  level: number;
  k: number;
  found: Found;
  coming: Coming | null;
}

/**
 * Moving and placing things in the 3D view. What is selected gets a handle in its middle, which moves it in the
 * plane of the plates, and one above that, which moves it up and down. A drag that starts anywhere else turns
 * the view, as always. Returns the drawing over the picture and the words below it.
 */
export function useHands(viewport: Viewport | null) {
  const shown = useShown();
  const store = useStore();
  const { design, draft, selection, first, flipped, snap, follow, notice, playing, view, set, edit } = store;
  // The hand of the player only works in the plan. Here one can look around meanwhile.
  const tool = playing ? 'select' : store.tool;
  const [gesture, setGesture] = useState<Gesture | null>(null);
  /** The newest gesture. Pointer events can come faster than React draws. */
  const live = useRef<Gesture | null>(null);
  const [near, setNear] = useState<'move' | 'raise' | null>(null);
  /** The pointer, while it is over the picture with a tool. */
  const [at, setAt] = useState<(Spot & { free: boolean }) | null>(null);
  const [inside, setInside] = useState(false);
  const [menu, setMenu] = useState<(Target & Spot & { level: number }) | null>(null);
  const [wish, setWish] = useState<string | null>(null);
  /** Changes with everything that moves the picture. */
  const [, setSeen] = useState('');
  /** Height of the gear that was last found in mesh, so that the next place is looked for on its level. */
  const level = useRef<number | null>(null);
  const noted = useRef<Spot | null>(null);

  const { staffs } = analyse(shown);
  const selecting = tool === 'select';
  const lead = selecting && !playing ? leadOf(design, selection) : undefined;
  const hold = lead === undefined ? null : holdOf(shown, staffs, lead, flipped);

  const box = viewport?.canvas.getBoundingClientRect();
  const local = (e: Spot): Point => ({ x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) });

  useEffect(() => {
    if (!viewport) return;
    places.model = (p) => {
      const { design } = useStore.getState();
      const base = mainPlate(design);
      const seen = viewport.project([p.x, p.y, base ? top(base) : 0]);
      const at = viewport.canvas.getBoundingClientRect();
      return seen && at.width > 0 ? { x: at.left + seen.x, y: at.top + seen.y } : null;
    };
    return () => {
      places.model = null;
    };
  }, [viewport]);

  // -------------------------------------------------------------- handles

  const handles = () => {
    const middle = viewport && hold && viewport.project(hold);
    if (!viewport || !hold || !lead || !middle || !box) return null;
    const { along } = viewport.scaleAt(hold);
    const held = takeHold(design, selection, lead, { x: 0, y: 0 }, false);
    const raised = viewport.project([hold[0], hold[1], hold[2] + 60 / viewport.scaleAt(hold).k]);
    const way = raised && { x: raised.x - middle.x, y: raised.y - middle.y };
    const long = way ? Math.hypot(way.x, way.y) : 0;
    const up = way && long > 0 ? { x: way.x / long, y: way.y / long } : null;
    // It is always on the upper side, also when one looks from below.
    const side = up && up.y > 0 ? -1 : 1;
    const alone = selection.length === 1 && design.groups.every((g) => g.id !== selection[0]);
    const can = {
      move: held !== null && !isFixed(held),
      raise: alone && canRaise(design, takeUp(design, lead)),
    };
    return {
      ...{ middle, along, can, up, fixed: held !== null && isFixed(held) },
      outside: middle.x < 0 || middle.y < 0 || middle.x > box.width || middle.y > box.height,
      move: can.move && along > FLAT_FROM,
      raise:
        can.raise && up && along < UP_TO
          ? { x: middle.x + up.x * side * STEM, y: middle.y + up.y * side * STEM }
          : null,
    };
  };
  const grips = handles();
  const gripUnder = (e: Spot, touch = false): 'move' | 'raise' | null => {
    if (!grips) return null;
    const reach = touch ? GRIP * 1.6 : GRIP;
    if (grips.raise && apart(grips.raise, local(e)) < reach) return 'raise';
    return grips.move && apart(grips.middle, local(e)) < reach ? 'move' : null;
  };

  /** Those that change its size, its length or its place on an arbor. */
  const sizes = useGrips(
    viewport && box
      ? {
          name: 'model',
          project: (p) => viewport.project(p),
          scale: (p) => viewport.scaleAt(p).k,
          run: (e, { at, way }) => viewport.onLine(e, at, way),
          local,
          size: { width: box.width, height: box.height },
        }
      : null,
    grips ? [...(grips.move ? [grips.middle] : []), ...(grips.raise ? [grips.raise] : [])] : [],
    grips && !grips.outside ? grips.middle : null,
    gesture?.active === true,
  );

  const go = (g: Gesture | null) => {
    live.current = g;
    setGesture(g);
    viewport?.hold(g !== null);
    if (!g) viewport?.point(null);
  };

  const take = (e: PointerEvent) => {
    if (!viewport || !hold || !lead || e.button !== 0 || !selecting) return;
    const grip = gripUnder(e, e.pointerType === 'touch');
    const start = { clientX: e.clientX, clientY: e.clientY };
    if (grip === 'move') {
      const from = viewport.onLevel(e, hold[2]);
      const moving = from && takeHold(design, selection, lead, from, follow && !e.altKey);
      if (moving) go({ ...moving, type: 'move', start, level: hold[2], active: false, spot: null });
    } else if (grip === 'raise') {
      const from = viewport.onUpright(e, { x: hold[0], y: hold[1] });
      if (from !== null) go({ ...takeUp(design, lead), type: 'raise', start, from, hold, active: false });
    }
    const sized = grip === null && sizes.take(e);
    if (sized) viewport.hold(true);
    if (live.current || sized) viewport.canvas.setPointerCapture(e.pointerId);
  };
  const letGo = () => {
    if (live.current) return drop(live.current);
    if (!sizes.live.current) return viewport?.hold(false);
    if (sizes.live.current.active) viewport?.keep();
    sizes.drop();
    viewport?.hold(false);
    viewport?.point(null);
  };
  const giveUp = () => {
    sizes.cancel();
    if (!live.current) return viewport?.hold(false);
    go(null);
    set({ draft: null });
  };

  const pull = (e: PointerEvent, g: Gesture) => {
    if (!viewport || (!g.active && press(e, g.start) < 4)) return;
    const { draft: now, design: own } = useStore.getState();
    // Escape has put everything back.
    if (g.active && now === null) return go(null);
    if (g.type === 'raise') {
      const z = viewport.onUpright(e, { x: g.hold[0], y: g.hold[1] });
      if (z === null) return;
      set({ draft: raiseBy(own, g, z - g.from, snap, follow && !e.altKey) });
      return go({ ...g, active: true });
    }
    const p = viewport.onLevel(e, g.level);
    if (!p) return;
    const { k } = viewport.scaleAt([p.x, p.y, g.level]);
    const grip = gripAt(own, k, snap, e.altKey);
    const settle = (q: Point) => settleAt(analyse(own).staffs, q, 9 / k, grip.grid);
    const { draft: next, spot } = moveTo(own, g, p, grip, settle);
    set({ draft: next });
    go({ ...g, active: true, spot });
  };

  const drop = (g: Gesture) => {
    const { draft: now, design: own } = useStore.getState();
    go(null);
    if (!g.active || !now) return;
    if (now === own) return set({ draft: null });
    viewport?.keep();
    edit(now, g.type === 'move' ? g.ids : [g.id]);
  };

  // -------------------------------------------------------------- a tool in hand

  /** Looks for a place under the pointer. What is placed is under it on its own level, not on what lies behind. */
  const aim = (e: Spot & { free: boolean }): Aim | null => {
    if (!viewport || selecting || IN_PLAN[tool]) return null;
    const base = mainPlate(design);
    const floor = base ? (flipped ? base.z : top(base)) : 0;
    const look = (p: Point | null, z: number, list: Target | null = null): Aim | null => {
      if (!p) return null;
      const { k, along } = viewport.scaleAt([p.x, p.y, z]);
      const click = clickAt(k, e.free, list);
      const found = seekAt(design, p, click);
      if (!found.target && along < FLAT_FROM) return null;
      return { p, level: z, k, found, coming: comingAt(design, p, click, found.spot) };
    };
    if (menu && press(e, menu) < NEAR) return look(menu.at, menu.level, menu);
    const hit = viewport.hit(e);
    const direct = hit && look({ x: hit.at[0], y: hit.at[1] }, hit.at[2]);
    if (direct?.found.target) return direct;
    const onFloor = () => look(viewport.onLevel(e, floor), floor);
    if (tool !== 'gear') {
      const here = onFloor();
      const plate = here?.coming?.design.plates[0];
      return plate && loadOf(tool) === undefined ? look(viewport.onLevel(e, plate.z), plate.z) : here;
    }
    const meshes = (a: Aim | null) => (a?.found.spot?.mates.length ?? 0) > 0;
    if (level.current !== null) {
      const again = look(viewport.onLevel(e, level.current), level.current);
      if (meshes(again) && Math.abs(heightOf(again) - level.current) < 1e-6) return again;
    }
    const rough = direct ?? onFloor();
    if (!rough) return null;
    const z = heightOf(rough);
    const better = look(viewport.onLevel(e, z), z);
    return better && !better.found.target && (meshes(better) || !meshes(rough)) ? better : rough;
  };
  const clickAt = (k: number, free: boolean, list: Target | null): Click => {
    const grip = gripAt(design, k, snap, free);
    return { grip, menu: list, wish, settle: (p) => settleAt(staffs, p, 9 / k, grip.grid) };
  };

  // In the list of arbors the pointer still means the place that the list is about.
  const pointed = at ?? (menu && wish ? { ...menu, free: false } : null);
  const aimed = pointed && !gesture ? aim(pointed) : null;
  const spot = aimed?.found.spot ?? null;
  const targetId = tool === 'gear' ? spot?.arborId : (wish ?? aimed?.found.target?.choices[0]?.id);
  const target = design.arbors.find((a) => a.id === targetId);
  const start = first ? design.arbors.find((a) => a.id === first) : undefined;

  const place = (e: Spot & { free: boolean }) => {
    const here = aim(e);
    if (!here) return;
    const before = useStore.getState().design;
    const list = menu && press(e, menu) < NEAR ? menu : null;
    placeAt(design, here.p, clickAt(here.k, e.free, list));
    if (useStore.getState().design !== before) viewport?.keep();
    noted.current = e;
    level.current = null;
    // The next one appears once the pointer moves on.
    setAt(null);
    setMenu(null);
    setWish(null);
  };

  // -------------------------------------------------------------- events

  const moved = (e: PointerEvent) => {
    const g = live.current;
    if (g) return pull(e, g);
    if (sizes.live.current) return sizes.move(e);
    if (e.buttons !== 0) return setAt(null);
    const here = { clientX: e.clientX, clientY: e.clientY, free: e.altKey };
    setInside(true);
    if (notice) noted.current ??= here;
    if (noted.current && press(noted.current, here) > 24) {
      noted.current = null;
      set({ notice: null });
    }
    if (selecting) {
      const grip = gripUnder(e);
      if (grip !== near) setNear(grip);
      const other = grip ? null : sizes.point(e);
      if (grip) sizes.away();
      if (grip || other) set({ hovered: null });
      const level = grips?.up && Math.abs(grips.up.x) > Math.abs(grips.up.y);
      viewport?.point(
        grip === 'move' ? 'move' : grip === 'raise' ? (level ? 'ew-resize' : 'ns-resize') : other,
      );
      return;
    }
    viewport?.point('crosshair');
    setAt(here);
  };
  const click = (e: PointerEvent) => {
    if (live.current?.active) return true;
    if (selecting) {
      // On a handle a click means what lies under it, if anything does.
      const grip = gripUnder(e);
      if (!grip && sizes.under(e, e.pointerType === 'touch')) return true;
      return grip === 'raise' || (grip === 'move' && !viewport?.hit(e));
    }
    const no = IN_PLAN[tool];
    const here = { clientX: e.clientX, clientY: e.clientY, free: e.altKey };
    if (no) set({ notice: no });
    else {
      // A finger does not hover, so the list opens with the first tap.
      const found = e.pointerType === 'touch' && !menu ? aim(here) : null;
      if (found?.found.target && several(found.found.target)) openMenu(found, here);
      else place(here);
    }
    return true;
  };
  const openMenu = ({ found, level: z }: Aim, e: Spot) =>
    setMenu(found.target && { ...found.target, clientX: e.clientX, clientY: e.clientY, level: z });

  const act = useRef({ take, moved, letGo, giveUp, click, go });
  act.current = { take, moved, letGo, giveUp, click, go };
  useEffect(() => {
    if (!viewport) return;
    const { canvas } = viewport;
    const stop = new AbortController();
    const { signal } = stop;
    // Before the controls of the camera get it.
    canvas.parentElement?.addEventListener(
      'pointerdown',
      (e) => {
        useHand.setState({ at: 'model' });
        act.current.take(e);
      },
      { signal, capture: true },
    );
    canvas.addEventListener('pointermove', (e) => act.current.moved(e), { signal });
    canvas.addEventListener('pointerup', () => act.current.letGo(), { signal });
    canvas.addEventListener('pointercancel', () => act.current.giveUp(), { signal });
    canvas.addEventListener(
      'pointerleave',
      (e) => {
        const to = e.relatedTarget;
        if (live.current) return;
        setInside(false);
        sizes.away();
        setAt(null);
        if (!(to instanceof Element && to.closest('.chooser'))) setMenu(null);
      },
      { signal },
    );
    viewport.click = (e) => act.current.click(e);
    viewport.menu = rightClick;
    viewport.drawn = () => {
      const ends: Vec3[] = [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ];
      // A key for the picture: where the axes of the drawing are in it.
      const at = (p: Vec3) => viewport.project(p.map((v) => v * 10) as Vec3);
      setSeen(ends.map((p) => [at(p)?.x.toFixed(1), at(p)?.y.toFixed(1)].join()).join(' '));
    };
    return () => {
      stop.abort();
      viewport.click = null;
      viewport.menu = null;
      viewport.drawn = null;
    };
  }, [viewport]);

  // Escape puts the design back, and lets go.
  useEffect(() => {
    const g = live.current;
    if (g?.active && draft === null) act.current.go(null);
  }, [draft]);
  // Another tool or selection starts afresh.
  useEffect(() => {
    if (live.current) act.current.go(null);
    level.current = null;
    setAt(null);
    setMenu(null);
    setWish(null);
    setNear(null);
    viewport?.point(null);
  }, [tool, lead, viewport]);

  // The list opens where several arbors share a place, and stays while the pointer is near.
  useEffect(() => {
    if (!at || (menu && press(at, menu) < NEAR)) return;
    if (aimed?.found.target && several(aimed.found.target)) openMenu(aimed, at);
    else if (menu) setMenu(null);
    if (wish) setWish(null);
  }, [at]);

  const coming = aimed?.coming ?? null;
  const key = coming && JSON.stringify([coming.design.arbors, coming.design.parts, coming.design.plates]);
  useEffect(() => {
    level.current = spot && spot.mates.length > 0 ? spotHeight(spot) : null;
    viewport?.propose(coming?.design ?? null, coming?.fresh, coming?.clash);
  }, [viewport, key, coming?.clash]);
  const marked = selecting || !pointed ? undefined : (targetId ?? null);
  useEffect(() => {
    if (marked !== undefined) set({ hovered: marked });
  }, [marked, set]);

  // -------------------------------------------------------------- what is seen of it

  if (!viewport) return { ink: null, words: null };
  const project = (p: Point, z: number) => viewport.project([p.x, p.y, z]);
  const words = (): string | null => {
    if (gesture?.active)
      return gesture.type === 'raise'
        ? sayHeight(shown, gesture, millimetres)
        : gesture.spot && sayMove(design, gesture.spot);
    if (notice && (inside || view === 'model')) return notice;
    if (!selecting) {
      if (!inside && !menu && view !== 'model') return null;
      if (IN_PLAN[tool]) return IN_PLAN[tool] as string;
      if (isDrawn(tool))
        return `Click to put down a ${tool === 'frame' ? 'frame' : 'plate'} of the usual size. In the plan you can draw it as large as you like.`;
      const none = { staffs: [], feet: [] };
      const does = tip(tool, design, spot, null, none, target?.name, false, start);
      return `${does.replace(/\.$/, '')}. A drag turns the view.`;
    }
    if (sizes.pulling) return 'Let go where you want it. Escape puts it back.';
    return grips && lead ? sayHandles(design, lead, grips, selection.length > 1, sizes.any) : null;
  };

  const ink = (
    <>
      <svg className="hands" aria-hidden="true">
        {gesture?.type === 'move' && gesture.active && gesture.spot && (
          <MoveMarks design={design} spot={gesture.spot} level={gesture.level} project={project} />
        )}
        {gesture?.type === 'raise' && gesture.active && (
          <RaiseMarks gesture={gesture} design={shown} viewport={viewport} />
        )}
        {spot?.from && (
          <Between
            a={project(spot.from, spotHeight(spot))}
            b={project(spot, spotHeight(spot))}
            text={sayFrom(spot.from)}
          />
        )}
        {start && at && <Link a={anchor(viewport, design, start.id, flipped)} b={local(at)} />}
        {sizes.ink}
        {grips && !grips.outside && !sizes.pulling && (
          <Grips
            {...grips}
            // While one is held the other one only would be in the way.
            move={grips.move && !(gesture?.active && gesture.type === 'raise')}
            raise={gesture?.active && gesture.type === 'move' ? null : grips.raise}
            near={gesture?.type ?? near}
          />
        )}
      </svg>
      {sizes.over}
      {menu && box && (
        <Chooser
          {...{ menu, wish, setWish }}
          {...local(menu)}
          onLeave={() => {
            setMenu(null);
            setWish(null);
          }}
          onPick={() => place({ clientX: menu.clientX, clientY: menu.clientY, free: false })}
        />
      )}
    </>
  );
  const said = words();
  return {
    ink,
    words: (
      <>
        {!selecting && view === 'model' && (
          <button type="button" className="stop" onClick={() => set({ tool: 'select' })}>
            <Icon name="close" /> Stop {STOP[tool] ?? 'placing'}
          </button>
        )}
        {said && (
          <p className="hint" role="status">
            {said}
          </p>
        )}
      </>
    ),
  };
}

const spotHeight = (s: GearSpot) => (s.lying ? s.lying.z : s.gear.at);
const heightOf = (a: Aim | null) => (a?.found.spot ? spotHeight(a.found.spot) : (a?.level ?? 0));
const sayFrom = (from: { distance: number; angle: number }) =>
  `${millimetres(from.distance)}  ·  ${(Math.round(from.angle) + 360) % 360}°`;
const anchor = (viewport: Viewport, design: Design, id: string, flipped: boolean) => {
  const p = holdOf(design, analyse(design).staffs, id, flipped);
  return p && viewport.project(p);
};

/** Says what the handles do, and why one of them is missing. */
function sayHandles(
  design: Design,
  lead: string,
  grips: { can: { move: boolean; raise: boolean }; move: boolean; raise: Point | null } & {
    fixed: boolean;
    outside: boolean;
  },
  many: boolean,
  sized: boolean,
): string {
  const { can, move, raise, fixed, outside } = grips;
  if (outside) return `${nameOf(design, lead)} is outside the picture. Press C to bring it to the middle.`;
  const rest = sized ? 'Click a handle to type its number.' : 'Anywhere else a drag turns the view.';
  if (fixed && !raise) return `${nameOf(design, lead)} is locked, so it stays where it is.`;
  const both = move && raise;
  const does = both
    ? `Drag a handle to move${sized ? ', lift or resize' : ' or lift'} it.`
    : move
      ? `Drag the handle to move ${many ? 'them' : 'it'}.`
      : raise
        ? 'Drag the handle to lift it.'
        : '';
  // One missing handle needs a word, or people look for it.
  const why =
    can.raise && !raise
      ? 'Look from the side to change its height.'
      : can.move && !move
        ? 'Look from further above to move it sideways.'
        : rest;
  return `${does} ${why}`.trim();
}

function Grips(props: { middle: Point; move: boolean; raise: Point | null; near: 'move' | 'raise' | null }) {
  const { middle: m, move, raise, near } = props;
  const turn = raise ? (Math.atan2(raise.y - m.y, raise.x - m.x) * 180) / Math.PI + 90 : 0;
  return (
    <>
      {raise && (
        <g className="grip" data-grip="raise" data-on={near === 'raise'}>
          <path className="stem" d={`M${m.x} ${m.y}L${raise.x} ${raise.y}`} />
          <g transform={`translate(${raise.x} ${raise.y}) rotate(${turn})`}>
            <rect x={-9} y={-14} width={18} height={28} rx={9} />
            <path d="M0 -8.5V8.5M-3.5 -5L0 -8.5L3.5 -5M-3.5 5L0 8.5L3.5 5" />
          </g>
        </g>
      )}
      {move && (
        <g className="grip" data-grip="move" data-on={near === 'move'} transform={`translate(${m.x} ${m.y})`}>
          <circle r={13} />
          <path d="M-8 0H8M0 -8V8M-5.5 -2.5L-8 0L-5.5 2.5M5.5 -2.5L8 0L5.5 2.5M-2.5 -5.5L0 -8L2.5 -5.5M-2.5 5.5L0 8L2.5 5.5" />
        </g>
      )}
    </>
  );
}

const Between = ({ a, b, text }: { a: Point | null; b: Point | null; text: string }) =>
  a && b ? <Dimension a={a} b={b} text={text} /> : null;

const Link = ({ a, b }: { a: Point | null; b: Point }) =>
  a && (
    <g className="linking">
      <path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} />
      <circle cx={a.x} cy={a.y} r={9} />
    </g>
  );

/** Why a dragged arbor stops where it does: the circle around its mate, or the lines that it is on. */
function MoveMarks(props: {
  design: Design;
  spot: MoveSpot;
  level: number;
  project: (p: Point, z: number) => Point | null;
}) {
  const { design, spot, level, project } = props;
  const line = (points: Point[]) => {
    const seen = points.flatMap((p) => project(p, level) ?? []);
    return seen.length === points.length ? `M${seen.map((p) => `${p.x} ${p.y}`).join('L')}` : '';
  };
  const { from, alignX, alignY } = spot;
  const size = boundsOf(design);
  const far = size ? Math.max(size.right - size.left, size.top - size.bottom) : 1;
  const ring = from
    ? Array.from({ length: 73 }, (_, i) => {
        const a = (i / 72) * Math.PI * 2;
        return { x: from.x + from.distance * Math.cos(a), y: from.y + from.distance * Math.sin(a) };
      })
    : [];
  return (
    <>
      <g className="guides">
        {alignX !== undefined && (
          <path
            d={line([
              { x: spot.x, y: spot.y - far },
              { x: spot.x, y: spot.y + far },
            ])}
          />
        )}
        {alignY !== undefined && (
          <path
            d={line([
              { x: spot.x - far, y: spot.y },
              { x: spot.x + far, y: spot.y },
            ])}
          />
        )}
        {from && <path d={line(ring)} fill="none" />}
      </g>
      {from && <Between a={project(from, level)} b={project(spot, level)} text={sayFrom(from)} />}
    </>
  );
}

/** How far something has been moved up or down, from where it was. */
function RaiseMarks(props: {
  gesture: Extract<Gesture, { type: 'raise' }>;
  design: Design;
  viewport: Viewport;
}) {
  const { gesture, design, viewport } = props;
  const { hold } = gesture;
  const by = takeUp(design, gesture.id).at - gesture.at;
  const [a, b] = [viewport.project(hold), viewport.project([hold[0], hold[1], hold[2] + by])];
  if (Math.abs(by) < 1e-9) return null;
  return <Between a={a} b={b} text={`${millimetres(Math.abs(by))} ${by > 0 ? 'higher' : 'lower'}`} />;
}

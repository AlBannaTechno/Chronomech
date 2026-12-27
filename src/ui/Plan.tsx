import {
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isOnStand, standOf, wholeBounds } from '../engine/base';
import { caseOf, hasCrown, isOnCase } from '../engine/case';
import {
  addBridge,
  arborAt,
  bridgePoints,
  type GearSpot,
  type MoveSpot,
  moveFoot,
  NEW_ARBOR,
} from '../engine/compose';
import {
  type Arbor,
  BASE,
  CASE,
  type Design,
  type GearPart,
  halfHeight,
  isGear,
  isSource,
  KITS,
  nameOf,
  type Point,
  partsOn,
  reach,
} from '../engine/design';
import { lyingSpan, mainPlate, type Staff, top } from '../engine/frame';
import { isDrawn } from '../engine/hand';
import { handlesOf } from '../engine/handles';
import { wallsOf } from '../engine/housing';
import { allDiscs, innerTrains } from '../engine/inner';
import { bodyDistance } from '../engine/openframe';
import { roundedHull } from '../engine/outline';
import type { Target } from '../engine/target';
import { analyse } from '../state/analysis';
import { usePlayer } from '../state/player';
import { press } from '../state/press';
import { simulation } from '../state/simulation';
import { type Tool, useShown, useStore } from '../state/store';
import { Advice } from './Advice';
import { Dimension, millimetres } from './Dimension';
import { useGrips } from './Grips';
import { Icon } from './Icon';
import { BaseInk, CaseInk, GearInk, LyingInk, PartInk, PlateInk, path, pose, RailInk } from './ink';
import { rightClick } from './Menu';
import {
  gridStep,
  gripAt,
  holdOf,
  isFixed,
  leadOf,
  type Moving,
  moveTo,
  sayMove,
  settleAt,
  takeHold,
} from './moving';
import { Painter } from './painter';
import { niceStep, type Pane, usePane } from './pane';
import { CogInk } from './parts/inner';
import { frontOf } from './parts/works';
import { adderOf, drawnPlate, loadOf, placeAt, seekAt } from './place';
import { places } from './places';
import { useHand } from './Quick';

type Gesture =
  | { type: 'pan'; x: number; y: number; start?: { clientX: number; clientY: number } }
  | { type: 'box'; from: Point; to: Point }
  | { type: 'plate'; from: Point; to: Point }
  | { type: 'foot'; plateId: string; index: number; active?: boolean }
  | (Moving & { type: 'move'; active: boolean; spot: MoveSpot | null });

const byHeight = (design: Design, flipped: boolean) => {
  const items = [
    ...design.plates.map((p) => ({
      id: p.id,
      z: flipped ? -p.z : top(p),
      plate: p,
      part: null,
      inner: null,
      layer: undefined,
    })),
    ...design.parts.map((p) => {
      const lying = design.arbors.find((a) => a.id === p.arborId)?.lying;
      const [low, high] = lying
        ? [lying.z - reach(p), lying.z + reach(p)]
        : [p.at - halfHeight(p), p.at + halfHeight(p)];
      return {
        id: p.id,
        z: flipped ? -low : high,
        plate: null,
        part: p,
        inner: null,
        layer: 'back' as const,
      };
    }),
    // Wheels inside of a part have levels of their own.
    ...[...innerTrains(design)].flatMap(([id, train]) =>
      train.cogs.map((cog) => {
        const z = flipped ? cog.width / 2 - cog.at : cog.at + cog.width / 2;
        return { id, z, plate: null, part: null, inner: { train, cog }, layer: undefined };
      }),
    ),
    // What a part shows in front of the dial.
    ...design.parts.flatMap((p) => {
      const z = frontOf(p, design);
      return z === null
        ? []
        : [{ id: p.id, z: flipped ? -z : z, plate: null, part: p, inner: null, layer: 'front' as const }];
    }),
  ];
  return items.sort((a, b) => a.z - b.z);
};

/** The drawing seen from above, where everything is placed and moved. */
export function Plan({ children }: { children?: ReactNode }) {
  const design = useShown();
  const store = useStore();
  const { tool, first, selection, hovered, flipped, cover, snap, follow, fitted, notice, set, edit, select } =
    store;
  const kit = KITS[design.kind];
  const half = kit.extent / 2;
  const blank = { left: -half, right: half, bottom: -half, top: half };
  /** While the steps are played the hand is not one's own, and there is room for all that will come. */
  const { playing } = store;
  const { aim, bounds, motion } = usePlayer();
  const pane = usePane(bounds ?? wholeBounds(store.design) ?? blank, flipped, fitted, 44);
  const { eye, project, locate } = pane;
  const analysis = analyse(design);
  const [pointer, setAt] = useState<Point | null>(null);
  const at = playing ? aim : pointer;
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [bridge, setBridge] = useState<{ staffs: string[]; feet: Point[] }>({ staffs: [], feet: [] });
  const [span, setSpan] = useState<Point[]>([]);
  const [space, setSpace] = useState(false);
  /** Several arbors in one place, and the one that was pointed at in the list. */
  const [menu, setMenu] = useState<Target | null>(null);
  const [wish, setWish] = useState<string | null>(null);
  /** Alt leaves out the search for gears to mesh with. */
  const [free, setFree] = useState(false);
  const noted = useRef<Point | null>(null);
  const ink = useRef<SVGGElement>(null);
  const grip = gripAt(design, eye.k, snap, free);

  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    places.plan = (p) => {
      const box = pane.svg.current?.getBoundingClientRect();
      const { x, y } = project(p);
      return box && box.width > 0 ? { x: box.left + x, y: box.top + y } : null;
    };
    return () => {
      places.plan = null;
    };
  });
  /** Shows where everything is now: painted while it runs, and in the drawing itself while it stands still. */
  const show = useRef(() => {});
  const { size } = pane;
  useLayoutEffect(() => show.current());
  // Behind another view it stands still, and is put right as soon as it is back.
  const seen = store.view === 'all' || store.view === 'plan';
  const room = useRef(size);
  room.current = size;
  useLayoutEffect(() => {
    const [drawing, paper] = [ink.current, canvas.current];
    if (!drawing || !paper) return;
    const painter = new Painter(drawing, paper);
    show.current = () => {
      const { running, draft } = useStore.getState();
      const painted =
        running && draft === null && painter.paint(room.current, (put) => pose(drawing, simulation, put));
      if (!painted) pose(drawing);
      drawing.style.display = painted ? 'none' : '';
      paper.hidden = !painted;
    };
    show.current();
    return () => {
      show.current = () => {};
      painter.dispose();
    };
  }, []);
  useEffect(() => (seen ? simulation.watch(() => show.current()) : undefined), [seen]);
  useEffect(() => {
    setBridge({ staffs: [], feet: [] });
    setSpan([]);
    setGesture(null);
    setMenu(null);
    setWish(null);
  }, [tool]);

  const finishBridge = () => {
    const made = addBridge(design, bridge.staffs, bridge.feet);
    if (made) {
      edit(made.design, [made.id]);
      set({ tool: 'select' });
    } else set({ notice: 'Click at least one arbor for the bridge to hold.' });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('input, select, button')) return;
      if (e.code === 'Space') {
        setSpace(e.type === 'keydown');
        e.preventDefault();
      }
      if (e.type === 'keydown' && e.code === 'Enter' && tool === 'bridge') finishBridge();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  });

  const items = useMemo(() => byHeight(design, flipped), [design, flipped]);
  const hidden = (id: string) => {
    const owner = design.parts.find((p) => p.id === id)?.arborId;
    return design.hidden.includes(id) || (owner !== undefined && design.hidden.includes(owner));
  };
  const base = mainPlate(design);
  const [stand, shell] = [standOf(design), caseOf(design)];

  /** What lies under a point: arbors first, then gears from the top down, then plates. */
  const under = (p: Point): string[] => {
    const near = 7 / eye.k;
    const staffs = analysis.staffs.filter((s) => Math.hypot(s.x - p.x, s.y - p.y) < near && !hidden(s.owner));
    const lying = design.arbors.filter((a) => a.lying && arborAt({ ...design, arbors: [a] }, p, near));
    const discs = allDiscs(design)
      .filter((d) => Math.hypot(d.x - p.x, d.y - p.y) < d.radius && !hidden(d.partId))
      .filter((d) => d.inner === undefined || Math.hypot(d.x - p.x, d.y - p.y) > d.inner)
      .sort((a, b) => (flipped ? a.low - b.low : b.high - a.high));
    const plates = design.plates
      .filter((q) => !hidden(q.id) && (cover !== 'hidden' || q.id === base?.id))
      .map((q) => ({ q, d: bodyDistance(design, q, p) }))
      .filter(({ d }) => d < near);
    const edges = plates.filter(({ d, q }) => q.role === 'bridge' && Math.abs(d) < near);
    const side = lyingParts(design, p, near);
    return [
      ...edges.map(({ q }) => q.id),
      ...side,
      ...staffs.map((s) => partAt(design, s)),
      ...discs.map((d) => d.partId),
      ...lying.map((a) => a.id),
      ...plates.sort((a, b) => (flipped ? a.q.z - b.q.z : b.q.z - a.q.z)).map(({ q }) => q.id),
      ...(shell && !hidden(CASE) && isOnCase(shell, p, near) ? [CASE] : []),
      ...(stand && !hidden(BASE) && isOnStand(stand, p, near) ? [BASE] : []),
    ].filter((id, i, all) => all.indexOf(id) === i);
  };

  const settle = (p: Point) => settleAt(analysis.staffs, p, 9 / eye.k, grip.grid);

  const load = loadOf(tool);
  /** What a click with the tool in hand would find at a point. */
  const seek = (p: Point, chosen = wish) => seekAt(design, p, { grip, menu, wish: chosen });
  const held = at && !gesture ? (menu && distance(menu.at, at) * eye.k < NEAR ? menu.at : at) : null;
  const sought = held || (menu && wish) ? seek(held ?? (menu?.at as Point)) : null;
  const ghost = sought?.spot ?? null;
  const targetId = tool === 'gear' ? ghost?.arborId : (wish ?? sought?.target?.choices[0]?.id);
  const target = design.arbors.find((a) => a.id === targetId);

  const only = selection.length === 1 ? design.plates.find((q) => q.id === selection[0]) : undefined;
  const bridged = tool === 'select' && only?.role === 'bridge' ? only : null;
  const feet = bridged ? bridgePoints(design, bridged).filter((f) => !f.staff) : [];

  const middle =
    tool === 'select' && !playing
      ? holdOf(design, analysis.staffs, leadOf(design, selection) ?? '', flipped)
      : null;
  /** Handles for the size and length of what is selected. What it needs to be moved is the thing itself. */
  const sizes = useGrips(
    {
      name: 'plan',
      project: ([x, y]) => project({ x, y }),
      scale: () => eye.k,
      run: (e, { at, way }) => {
        const p = locate(e);
        return (p.x - at[0]) * way[0] + (p.y - at[1]) * way[1];
      },
      local: (e) => project(locate(e)),
      size,
    },
    [],
    middle && project({ x: middle[0], y: middle[1] }),
    gesture !== null,
  );
  const [resize, setResize] = useState<string | null>(null);

  const down = (e: PointerEvent<SVGSVGElement>) => {
    const p = locate(e);
    useHand.setState({ at: 'plan' });
    if (e.button === 1 || e.button === 2 || space || playing) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const start = e.button === 2 ? { start: { clientX: e.clientX, clientY: e.clientY } } : {};
      setGesture({ type: 'pan', x: e.clientX, y: e.clientY, ...start });
      return;
    }
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (isDrawn(tool)) {
      const from = settle(p);
      setGesture({ type: 'plate', from, to: from });
      return;
    }
    if (tool !== 'select') return;
    if (sizes.take(e)) return;
    const foot = feet.find((f) => distance(f, p) * eye.k < 9);
    if (foot && bridged) return setGesture({ type: 'foot', plateId: bridged.id, index: foot.index });
    const hits = under(p);
    const [hit] = hits;
    if (!hit) {
      setGesture({ type: 'box', from: p, to: p });
      return;
    }
    const grabbed = hits.find((id) => selection.includes(id)) ?? hit;
    const ids = selection.includes(grabbed) ? selection : [grabbed];
    const moving = takeHold(design, ids, grabbed, p, follow && !e.altKey);
    if (moving) setGesture({ ...moving, type: 'move', active: false, spot: null });
  };

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const p = locate(e);
    setAt(p);
    if (playing && gesture?.type !== 'pan') return;
    if (sizes.live.current) return sizes.move(e);
    setFree(e.altKey);
    // A message goes away once the pointer has moved on.
    if (notice && !gesture) noted.current ??= p;
    if (noted.current && distance(noted.current, p) * eye.k > 24) {
      noted.current = null;
      set({ notice: null });
    }
    if (!gesture) {
      if (load && !(menu && distance(menu.at, p) * eye.k < NEAR)) {
        const { target: found } = seek(p, null);
        setMenu(found && several(found) ? found : null);
        setWish(null);
      }
      if (tool === 'select' && e.buttons === 0) {
        const grip = sizes.point(e);
        if (grip !== resize) setResize(grip);
        const [hit] = grip ? [] : under(p);
        if ((hit ?? null) !== hovered) set({ hovered: hit ?? null });
      }
      return;
    }
    // Escape has put everything back, so the pointer holds nothing any more.
    if ('active' in gesture && gesture.active && store.draft === null) return setGesture(null);
    if (gesture.type === 'pan') {
      pane.pan(e.clientX - gesture.x, e.clientY - gesture.y);
      setGesture({ ...gesture, x: e.clientX, y: e.clientY });
    } else if (gesture.type === 'box') setGesture({ ...gesture, to: p });
    else if (gesture.type === 'plate') setGesture({ ...gesture, to: settle(p) });
    else if (gesture.type === 'foot') {
      set({ draft: moveFoot(store.design, gesture.plateId, gesture.index, settle(p)) });
      if (!gesture.active) setGesture({ ...gesture, active: true });
    } else {
      if (!gesture.active && Math.hypot(p.x - gesture.from.x, p.y - gesture.from.y) * eye.k < 4) return;
      const own = store.design;
      if (isFixed(gesture)) {
        const { id } = gesture.lead;
        if (own.locked.includes(id)) set({ notice: `${nameOf(own, id)} is locked.` });
        return;
      }
      // One of several on a lying arbor slides along it. Pulled aside, it takes the arbor along.
      if (!gesture.active && slides(own, gesture, p)) {
        set({ selection: gesture.ids });
        const slide = handlesOf(own, gesture.ids[0] as string).find((h) => h.what === 'slide');
        if (slide?.spots[0] && sizes.hold(slide, slide.spots[0], e, gesture.from)) return setGesture(null);
      }
      const { draft, spot } = moveTo(own, gesture, p, grip, settle);
      set({ draft });
      setGesture({ ...gesture, active: true, spot });
    }
  };

  const up = (e: PointerEvent<SVGSVGElement>) => {
    const p = locate(e);
    const g = gesture;
    if (sizes.live.current) return sizes.drop();
    setGesture(null);
    if (g?.type === 'pan') {
      const { start } = g;
      const still = start && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < 4;
      if (still) rightClick(e, under(p)[0] ?? null);
      return;
    }
    if (e.button !== 0) return;
    if (g?.type === 'foot') {
      const { draft } = useStore.getState();
      if (draft) edit(draft, [g.plateId]);
      return;
    }
    if (g?.type === 'move') {
      const { draft } = useStore.getState();
      if (g.active) {
        if (draft) edit(draft, g.ids);
      } else {
        const hits = under(p);
        // Clicking again on the same spot goes to what lies below.
        const now = selection.length === 1 ? hits.indexOf(selection[0] as string) : -1;
        const next = e.shiftKey ? hits[0] : hits[(now + 1) % hits.length];
        if (next && (e.shiftKey || !press(hits[0] ?? null))) select(next, e.shiftKey);
      }
      return;
    }
    if (g?.type === 'box') {
      const [x0, x1] = [Math.min(g.from.x, p.x), Math.max(g.from.x, p.x)];
      const [y0, y1] = [Math.min(g.from.y, p.y), Math.max(g.from.y, p.y)];
      if ((x1 - x0) * eye.k < 4 && (y1 - y0) * eye.k < 4) {
        if (!e.shiftKey) select(null);
        return;
      }
      const inside = (q: Point) => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1;
      const found = design.arbors.filter((a) => inside(a) && !hidden(a.id)).map((a) => a.id);
      const extra = design.plates.filter((q) => q.role === 'bridge' && inside(q) && !hidden(q.id));
      set({ selection: [...(e.shiftKey ? selection : []), ...found, ...extra.map((q) => q.id)] });
      return;
    }
    if (g?.type === 'plate') {
      const made = drawnPlate(design, tool, g.from, settle(p));
      set({ tool: 'select' });
      return edit(made.design, [made.id]);
    }
    // A finger does not hover, so the list opens with the first tap.
    if (e.pointerType === 'touch' && load && !menu) {
      const { target: found } = seek(p, null);
      if (found && several(found)) return setMenu(found);
    }
    use(p);
  };

  /** A click with a tool. */
  const use = (p: Point) => {
    if (tool === 'measure') return setSpan(span.length === 2 ? [settle(p)] : [...span, settle(p)]);
    if (tool === 'bridge') {
      const staff = analysis.staffs.find((s) => Math.hypot(s.x - p.x, s.y - p.y) < 14 / eye.k);
      if (!staff) return setBridge({ ...bridge, feet: [...bridge.feet, settle(p)] });
      const has = bridge.staffs.includes(staff.id);
      return setBridge({
        ...bridge,
        staffs: has ? bridge.staffs.filter((s) => s !== staff.id) : [...bridge.staffs, staff.id],
      });
    }
    const there = menu && distance(menu.at, p) * eye.k < NEAR ? menu.at : p;
    if (!placeAt(design, there, { grip, settle, menu, wish })) return;
    noted.current = p;
    // The next one appears once the pointer moves on.
    setAt(null);
    setMenu(null);
    setWish(null);
  };

  const chosen = new Set(selection);
  /** The first of the two arbors that a tool is about to join. */
  const start = first ? design.arbors.find((a) => a.id === first) : undefined;
  const lead = selection.length === 1 ? selection[0] : undefined;
  const cursor =
    gesture?.type === 'pan' || space
      ? 'grab'
      : tool === 'select'
        ? (resize ?? (hovered ? 'move' : 'default'))
        : 'crosshair';
  const state = (id: string) =>
    [
      chosen.has(id) ? 'chosen' : hovered === id ? 'hovered' : '',
      analysis.faults.has(id) ? 'fault' : '',
    ].join(' ');
  const showPlate = (id: string) =>
    id === base?.id ? 0.55 : cover === 'solid' ? 0.42 : cover === 'clear' ? 0.08 : 0;

  const walls = useMemo(() => wallsOf(design), [design]);

  return (
    <div className="pane plan">
      <svg className="underlay" aria-hidden="true">
        <Grid pane={pane} step={kit.grid} mirror={flipped} />
      </svg>
      <canvas className="underlay" ref={canvas} style={size} hidden />
      <svg
        ref={pane.svg}
        style={{ cursor }}
        role="application"
        aria-label="Plan, seen from above"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          sizes.cancel();
          setGesture(null);
          set({ draft: null });
        }}
        onPointerLeave={(e) => {
          if (!gesture) setAt(null);
          if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest('.chooser'))) setMenu(null);
          set({ hovered: null });
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <g transform={pane.transform} className="ink" ref={ink}>
          {stand && !hidden(BASE) && (
            <g className={`plate ${state(BASE)}`} fillOpacity={0.75}>
              <BaseInk stand={stand} />
            </g>
          )}
          <g className="plate" fillOpacity={0.75}>
            <RailInk design={design} />
          </g>
          {shell && !hidden(CASE) && (
            <g className={`plate ${state(CASE)}`} fillOpacity={0.75}>
              <CaseInk shell={shell} crowned={hasCrown(design)} />
            </g>
          )}
          {items.map(({ id, plate, part, inner, layer }) => {
            if (hidden(id)) return null;
            if (inner)
              return (
                <g key={`${id} ${inner.cog.name}`} className={`part ${state(id)}`}>
                  <CogInk partId={id} {...inner} />
                </g>
              );
            if (plate) {
              // The dial would only show through from behind.
              const opacity =
                plate.role === 'dial' && plate.z < (base?.z ?? 0) !== flipped ? 0 : showPlate(id);
              if (opacity === 0) return null;
              return (
                <g key={id} className={`plate ${state(id)}`} fillOpacity={opacity}>
                  <PlateInk
                    plate={plate}
                    design={design}
                    inner={id === walls?.plate.id ? walls.inner : undefined}
                  />
                </g>
              );
            }
            return (
              <g key={`${id} ${layer}`} className={`part ${part?.kind} ${state(id)}`}>
                <PartInk design={design} part={part} bare layer={layer} />
              </g>
            );
          })}
          {design.arbors.map((a) =>
            a.lying && !hidden(a.id) ? (
              <g key={a.id} className={`part ${state(a.id)}`}>
                <LyingInk design={design} arbor={a} />
              </g>
            ) : null,
          )}
          {ghost && <Ghost design={design} spot={ghost} />}
          {tool === 'bridge' && <BridgeGhost all={analysis.staffs} {...bridge} radius={kit.bridge.radius} />}
          {gesture?.type === 'plate' && <PlateGhost tool={tool} from={gesture.from} to={gesture.to} />}
          {motion?.to === 'drag' && motion.tool && <PlateDrawn {...motion} tool={motion.tool} />}
        </g>

        {analysis.staffs.map((s) => {
          if (hidden(s.owner)) return null;
          const p = project(s);
          const r = Math.max(3.5, (s.diameter / 2) * eye.k);
          const picked = bridge.staffs.includes(s.id) || target?.id === s.id;
          return (
            <g key={s.id} className={`staff ${state(s.owner)} ${picked ? 'picked' : ''}`}>
              <circle cx={p.x} cy={p.y} r={r} />
              <path d={`M${p.x - r - 5} ${p.y}H${p.x + r + 5}M${p.x} ${p.y - r - 5}V${p.y + r + 5}`} />
            </g>
          );
        })}
        {feet.map((f) => {
          const p = project(f);
          return <circle key={f.index} className="stand" cx={p.x} cy={p.y} r={6} />;
        })}
        <Labels design={design} pane={pane} hidden={hidden} chosen={chosen} hovered={hovered} />
        {gesture?.type === 'move' && gesture.spot && <Guides pane={pane} spot={gesture.spot} />}
        {!ghost && lead && <Distances design={design} pane={pane} id={lead} />}
        {ghost?.from && (
          <Dimension
            a={project(ghost.from)}
            b={project(ghost)}
            text={`${millimetres(ghost.from.distance)}  ·  ${(Math.round(ghost.from.angle) + 360) % 360}°`}
          />
        )}
        {gesture?.type === 'box' && <Box a={project(gesture.from)} b={project(gesture.to)} />}
        {gesture?.type === 'plate' && (
          <Dimension
            a={project(gesture.from)}
            b={project(gesture.to)}
            text={
              tool === 'plate'
                ? `radius ${millimetres(distance(gesture.from, gesture.to))}`
                : `${millimetres(Math.abs(gesture.to.x - gesture.from.x))} × ${millimetres(Math.abs(gesture.to.y - gesture.from.y))}`
            }
          />
        )}
        {start && at && <Link a={project(start)} b={project(target ?? at)} />}
        {tool === 'measure' && span[0] && (span[1] ?? at) && (
          <Dimension
            a={project(span[0])}
            b={project(span[1] ?? settle(at as Point))}
            text={millimetres(distance(span[0], span[1] ?? settle(at as Point)))}
          />
        )}
        {sizes.ink}
        <Rulers pane={pane} mirror={flipped} at={at} />
      </svg>
      {sizes.over}
      {children}
      {menu && (
        <Chooser
          {...{ menu, wish, setWish }}
          {...project(menu.at)}
          onLeave={() => {
            setMenu(null);
            setWish(null);
          }}
          onPick={() => use(menu.at)}
        />
      )}
      <div className="notes">
        {tool === 'bridge' && (
          <div className="doing">
            <button
              type="button"
              className="main"
              onClick={finishBridge}
              disabled={bridge.staffs.length === 0}
            >
              Finish the bridge
            </button>
            <button type="button" onClick={() => set({ tool: 'select' })}>
              Cancel
            </button>
          </div>
        )}
        {tool !== 'select' && tool !== 'bridge' && (
          <button type="button" className="stop" onClick={() => set({ tool: 'select' })}>
            <Icon name="close" /> Stop {STOP[tool] ?? 'placing'}
          </button>
        )}
        <Advice />
        <p
          className="hint"
          role="status"
          data-idle={tool === 'select' && !notice && !gesture && !sizes.pulling && bridged === null}
        >
          {notice ?? tip(tool, design, ghost, gesture, bridge, target?.name, bridged !== null, start)}
        </p>
      </div>
      <div className="zoom">
        <button type="button" aria-label="Zoom out" onClick={() => pane.zoom(1 / 1.4)}>
          −
        </button>
        <button type="button" onClick={pane.fit} title="Fit the drawing to the window (F)">
          {scaleText(eye.k)}
        </button>
        <button type="button" aria-label="Zoom in" onClick={() => pane.zoom(1.4)}>
          +
        </button>
      </div>
      {at && (
        <output className="where">
          X {at.x.toFixed(2)} Y {at.y.toFixed(2)}
        </output>
      )}
    </div>
  );
}

/** Whether a drag of a single part goes along the lying arbor that it shares with others. */
function slides(design: Design, { ids, from }: Moving, to: Point): boolean {
  const part = ids.length === 1 ? design.parts.find((p) => p.id === ids[0]) : undefined;
  const arbor = design.arbors.find((a) => a.id === part?.arborId);
  if (!part || !arbor?.lying || partsOn(design, arbor.id).length < 2) return false;
  const t = (arbor.lying.angle * Math.PI) / 180;
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  return Math.abs(dx * Math.cos(t) + dy * Math.sin(t)) > Math.abs(dy * Math.cos(t) - dx * Math.sin(t));
}

/** How far the pointer can go from a list of arbors before it closes, in pixels. */
export const NEAR = 30;
export const several = (t: Target) =>
  t.choices[0]?.id === NEW_ARBOR || t.choices.filter((c) => c.id !== NEW_ARBOR).length > 1;

/** Arbors that share a place, to pick one by its name. */
export function Chooser(props: {
  menu: Target;
  wish: string | null;
  x: number;
  y: number;
  setWish: (id: string | null) => void;
  onLeave: () => void;
  onPick: () => void;
}) {
  const { menu, wish, x, y, setWish, onLeave, onPick } = props;
  const best = wish ?? menu.choices[0]?.id;
  const box = useRef<HTMLUListElement>(null);
  const [place, setPlace] = useState({ left: x + 20, top: y - 14 });
  useLayoutEffect(() => {
    const own = box.current;
    const pane = own?.offsetParent;
    if (!own || !pane) return;
    const { width, height } = own.getBoundingClientRect();
    const beside = x + 20 + width > pane.clientWidth ? x - 20 - width : x + 20;
    // In a narrow window there is no room beside the place, so it opens below.
    setPlace({
      left: beside < 8 ? Math.max(8, pane.clientWidth - width - 8) : beside,
      top: Math.max(24, Math.min(beside < 8 ? y + 18 : y - 14, pane.clientHeight - height - 8)),
    });
  }, [x, y]);
  return (
    <ul className="chooser" ref={box} style={place} aria-label="Which arbor" onPointerLeave={onLeave}>
      {menu.choices.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            aria-pressed={c.id === best}
            onPointerEnter={() => setWish(c.id)}
            onFocus={() => setWish(c.id)}
            onClick={onPick}
          >
            <b>{c.label}</b>
            {c.note && <small>{c.note}</small>}
          </button>
        </li>
      ))}
    </ul>
  );
}

export const STOP: Partial<Record<Tool, string>> = {
  measure: 'measuring',
  ...{ plate: 'drawing', rect: 'drawing', frame: 'drawing' },
};
/** The base and the case by their names, and the places for these. */
function aroundIt(design: Design) {
  const [stand, shell] = [standOf(design), caseOf(design)];
  return [
    ...(stand
      ? [
          {
            ...{ id: BASE, name: stand.base.name },
            ...{ x: (stand.left + stand.right) / 2, y: (stand.bottom + stand.top) / 2 },
          },
        ]
      : []),
    ...(shell
      ? [{ id: CASE, name: shell.case.name, x: shell.x, y: shell.y - (shell.inner + shell.outer) / 2 }]
      : []),
  ];
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** Pixels in a real millimetre, on an ordinary screen. */
const scaleText = (k: number) => {
  const s = k / 3.78;
  return s >= 1 ? `${Number(s.toPrecision(2))}:1` : `1:${Number((1 / s).toPrecision(2))}`;
};

/** Clicking an arbor that carries a single thing means that thing. */
function partAt(design: Design, s: Staff): string {
  if (s.owner !== s.id) return s.owner;
  return design.arbors.some((a) => a.id === s.id) ? s.id : s.owner;
}

/** Parts on arbors that lie flat, under a point. */
function lyingParts(design: Design, p: Point, near: number): string[] {
  return design.parts
    .filter((part) => {
      const a = design.arbors.find((q) => q.id === part.arborId);
      if (!a?.lying) return false;
      const t = (a.lying.angle * Math.PI) / 180;
      const [dx, dy] = [p.x - a.x, p.y - a.y];
      const along = dx * Math.cos(t) + dy * Math.sin(t) - part.at;
      const across = -dx * Math.sin(t) + dy * Math.cos(t);
      return Math.abs(along) < Math.max(near, halfHeight(part)) && Math.abs(across) < reach(part);
    })
    .map((part) => part.id);
}

export function tip(
  tool: Tool,
  design: Design,
  ghost: GearSpot | null,
  gesture: Gesture | null,
  bridge: { staffs: string[]; feet: Point[] },
  target?: string,
  bridged?: boolean,
  start?: Arbor,
): string {
  if (gesture?.type === 'foot') return 'The foot follows the pointer. On an arbor it holds that arbor.';
  if (gesture?.type === 'move' && gesture.spot) return sayMove(design, gesture.spot);
  switch (tool) {
    case 'select':
      if (bridged) return 'Drag a foot of the bridge to move it. The panel lists the arbors it holds.';
      return design.plates.length + design.arbors.length === 0
        ? 'The drawing is empty. Start with any piece you like.'
        : 'Click to select, drag to move. Drag a handle to resize, or click it to type a number.';
    case 'plate':
      return 'Press in the middle of the plate and drag to its edge. A click gives the usual size.';
    case 'rect':
      return 'Drag from one corner of the plate to the other. A click gives the usual size.';
    case 'frame':
      return 'Drag from one corner to the other, as far as the bars may reach. A click gives the usual size.';
    case 'arbor':
      return 'Click where the arbor stands. On another arbor it stands in line with that one.';
    case 'bridge':
      return bridge.staffs.length === 0
        ? 'Click the arbors that the bridge holds. Click an empty spot to add a foot.'
        : `${bridge.staffs.length} ${bridge.staffs.length === 1 ? 'arbor' : 'arbors'}, ${bridge.feet.length === 0 ? 'feet at the edge of the main plate' : `${bridge.feet.length} feet`}. Press Enter to finish.`;
    case 'gear': {
      const drive = design.parts.find(isSource);
      const first = !design.parts.some(isGear);
      if (!ghost)
        return drive && first
          ? `Click the ${drive.name.toLowerCase()}, and it turns this gear.`
          : 'Click an arbor, the edge of a gear to mesh with it, or an empty spot.';
      const own = design.arbors.find((a) => a.id === ghost.arborId);
      const mesh = ghost.mates.length > 0 ? ghost.mates.map((m) => nameOf(design, m)).join(' and ') : null;
      const { train } = analyse(design);
      if (!own && !mesh && !ghost.inLine && !ghost.clash && drive && train.conflicts.length === 0)
        return `Here nothing would turn it. Click ${first ? `the ${drive.name.toLowerCase()}` : 'the edge of a gear that turns'} instead.`;
      const where = own
        ? `Goes on ${own.id === drive?.arborId ? `the arbor of the ${drive.name.toLowerCase()}, which turns it` : own.name}${mesh ? ` and meshes with ${mesh}` : ''}`
        : ghost.inLine
          ? `Gets an arbor in line with ${nameOf(design, ghost.inLine)}${mesh ? ` and meshes with ${mesh}` : ''}`
          : mesh
            ? `Meshes with ${mesh}`
            : 'Gets an arbor of its own';
      const height = own?.lying
        ? `${millimetres(ghost.gear.at)} along it`
        : `at a height of ${millimetres(ghost.lying ? ghost.lying.z : ghost.gear.at)}`;
      return `${where}, ${height}${ghost.clash ? '. It would run into something here' : ''}`;
    }
    case 'measure':
      return 'Click two points. Arbors attract the pointer.';
    case 'hands':
      return target
        ? `${target} will carry the minute hand`
        : 'Click the arbor that turns once an hour. It gets the hands, their wheels and the dial.';
    case 'seconds':
      return target ? `${target} will carry the seconds hand` : 'Click the arbor that turns once a minute.';
    default:
      if (start)
        return target && target !== start.name
          ? `Joins ${start.name} and ${target}`
          : (adderOf(tool)?.second ?? '');
      return target ? `Goes on ${target}` : 'Click the arbor it goes on, or an empty spot for a new arbor.';
  }
}

function Grid({ pane, step, mirror }: { pane: Pane; step: number; mirror: boolean }) {
  const { eye, size } = pane;
  const fine = gridStep(eye.k, step);
  const lines = (every: number) => {
    const d: string[] = [];
    const [x0, y0] = [size.width / 2 - eye.x * eye.k, size.height / 2 + eye.y * eye.k];
    const gap = every * eye.k;
    for (let x = ((x0 % gap) + gap) % gap; x < size.width; x += gap)
      d.push(`M${x.toFixed(1)} 0V${size.height}`);
    for (let y = ((y0 % gap) + gap) % gap; y < size.height; y += gap)
      d.push(`M0 ${y.toFixed(1)}H${size.width}`);
    return d.join('');
  };
  const zero = { x: size.width / 2 - eye.x * eye.k, y: size.height / 2 + eye.y * eye.k };
  return (
    <g className="grid" data-mirror={mirror}>
      <path d={lines(fine)} />
      <path className="strong" d={lines(fine * 10)} />
      <path className="zero" d={`M${zero.x} 0V${size.height}M0 ${zero.y}H${size.width}`} />
    </g>
  );
}

/** Millimetres along the top and left edge, with a mark where the pointer is. */
function Rulers({ pane, mirror, at }: { pane: Pane; mirror: boolean; at: Point | null }) {
  const { eye, size, project } = pane;
  const step = niceStep(eye.k, 56);
  const side = mirror ? -1 : 1;
  const count = (length: number) => Math.ceil(length / (step * eye.k)) + 2;
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const fromX = Math.floor((eye.x - size.width / 2 / eye.k) / step);
  const fromY = Math.floor((eye.y - size.height / 2 / eye.k) / step);
  const mark = at && project(at);
  return (
    <g className="rulers">
      <rect width={size.width} height={20} />
      <rect y={20} width={20} height={Math.max(0, size.height - 20)} />
      {Array.from({ length: count(size.width) }, (_, i) => {
        const v = (fromX + i) * step;
        const x = size.width / 2 + (v - eye.x) * eye.k;
        return x < 24 ? null : (
          <g key={v}>
            <path d={`M${x} 14V20`} />
            <text x={x} y={12} textAnchor="middle">
              {(side * v || 0).toFixed(digits)}
            </text>
          </g>
        );
      })}
      {Array.from({ length: count(size.height) }, (_, i) => {
        const v = (fromY + i) * step;
        const y = size.height / 2 - (v - eye.y) * eye.k;
        return y < 34 ? null : (
          <g key={v}>
            <path d={`M14 ${y}H20`} />
            <text transform={`translate(12 ${y}) rotate(-90)`} textAnchor="middle">
              {(v || 0).toFixed(digits)}
            </text>
          </g>
        );
      })}
      {mark && <path className="mark" d={`M${mark.x} 0V20M0 ${mark.y}H20`} />}
    </g>
  );
}

function Ghost({ design, spot }: { design: Design; spot: GearSpot }) {
  const gear = { ...spot.gear, id: 'ghost', name: '', arborId: 'ghost' } as GearPart;
  const kit = KITS[design.kind];
  return (
    <g className={`ghost ${spot.clash ? 'fault' : ''}`}>
      {spot.lying ? (
        <LyingInk
          design={{ ...design, parts: [gear] }}
          arbor={{
            ...{ id: 'ghost', name: '', x: spot.x, y: spot.y, lying: spot.lying },
            ...{ diameter: kit.arbor, hold: 'pivots' },
          }}
          part={gear}
        />
      ) : (
        <g transform={`translate(${spot.x} ${spot.y})`}>
          <GearInk gear={gear} bore={kit.arbor / 2} />
        </g>
      )}
    </g>
  );
}

function BridgeGhost(props: { all: Staff[]; staffs: string[]; feet: Point[]; radius: number }) {
  const { all, staffs, feet, radius } = props;
  const points = [...all.filter((s) => staffs.includes(s.id)), ...feet];
  if (points.length === 0) return null;
  return (
    <g className="ghost">
      <path d={path(roundedHull(points, radius))} fill="#dedacf" fillOpacity={0.6} />
      {feet.map((f) => (
        <circle key={`${f.x} ${f.y}`} cx={f.x} cy={f.y} r={radius * 0.5} fill="none" />
      ))}
    </g>
  );
}

function PlateGhost({ tool, from, to }: { tool: Tool; from: Point; to: Point }) {
  return (
    <g className="ghost">
      {tool === 'plate' ? (
        <circle cx={from.x} cy={from.y} r={distance(from, to)} fill="#e9d3a9" fillOpacity={0.5} />
      ) : (
        <rect
          x={Math.min(from.x, to.x)}
          y={Math.min(from.y, to.y)}
          width={Math.abs(to.x - from.x)}
          height={Math.abs(to.y - from.y)}
          fill="#e9d3a9"
          fillOpacity={0.5}
        />
      )}
    </g>
  );
}

/** The plate that the hand of the player draws, for as long as it does so. */
function PlateDrawn({ tool, from, at }: { tool: Tool; from: Point; at: Point }) {
  const { pressed, takes, speed } = usePlayer();
  const [share, setShare] = useState(0);
  useEffect(() => {
    if (!pressed) return setShare(0);
    const start = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const t = Math.min(1, (now - start) / (takes / speed));
      setShare(t * t * (3 - 2 * t));
      if (t < 1) frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [pressed, takes, speed]);
  const to = { x: from.x + (at.x - from.x) * share, y: from.y + (at.y - from.y) * share };
  return share > 0 ? <PlateGhost tool={tool} from={from} to={to} /> : null;
}

/** From the first arbor to the second one, while that is still being looked for. */
const Link = ({ a, b }: { a: Point; b: Point }) => (
  <g className="linking">
    <path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} />
    <circle cx={a.x} cy={a.y} r={9} />
  </g>
);

const Box = ({ a, b }: { a: Point; b: Point }) => (
  <rect
    className="box"
    x={Math.min(a.x, b.x)}
    y={Math.min(a.y, b.y)}
    width={Math.abs(a.x - b.x)}
    height={Math.abs(a.y - b.y)}
  />
);

/** Lines that show why a dragged arbor stops where it does. */
function Guides({ pane, spot }: { pane: Pane; spot: MoveSpot }) {
  const { project, size } = pane;
  const p = project(spot);
  return (
    <g className="guides">
      {spot.alignX !== undefined && <path d={`M${p.x} 0V${size.height}`} />}
      {spot.alignY !== undefined && <path d={`M0 ${p.y}H${size.width}`} />}
      {spot.from && (
        <circle
          cx={project(spot.from).x}
          cy={project(spot.from).y}
          r={spot.from.distance * pane.eye.k}
          fill="none"
        />
      )}
    </g>
  );
}

/** Distances from the selected arbor to the arbors its gears mesh with. */
function Distances({ design, pane, id }: { design: Design; pane: Pane; id: string }) {
  const arborId = design.parts.find((p) => p.id === id)?.arborId ?? id;
  const arbor = design.arbors.find((a) => a.id === arborId);
  if (!arbor) return null;
  const { contacts } = analyse(design).train;
  return contacts
    .filter((c) => c.a.arborId === arborId || c.b.arborId === arborId)
    .filter((c) => c.needed > 0)
    .map((c) => {
      const other = design.arbors.find((a) => a.id === (c.a.arborId === arborId ? c.b : c.a).arborId);
      if (!other || other.lying || arbor.lying) return null;
      const angle = (Math.atan2(arbor.y - other.y, arbor.x - other.x) * 180) / Math.PI;
      return (
        <Dimension
          key={c.id}
          a={pane.project(other)}
          b={pane.project(arbor)}
          fault={c.fault !== null}
          text={`${millimetres(c.distance)}  ·  ${Math.round((angle + 360) % 360)}°`}
        />
      );
    });
}

/** Tooth counts on the gears, and the name of what is selected. */
function Labels(props: {
  design: Design;
  pane: Pane;
  hidden: (id: string) => boolean;
  chosen: Set<string>;
  hovered: string | null;
}) {
  const { design, pane, hidden, chosen, hovered } = props;
  const { k } = pane.eye;
  const advice = analyse(design).advice();
  const still = new Set(advice?.stuck && advice.fix ? advice.parts : []);
  return (
    <g className="labels">
      {design.parts.filter(isGear).map((g) => {
        const arbor = design.arbors.find((a) => a.id === g.arborId);
        const r = ((g.module * g.teeth) / 2) * k;
        if (!arbor || arbor.lying || hidden(g.id)) return null;
        const named = hovered === g.id && !chosen.has(g.id);
        if (!named && r < 34 && !still.has(g.id)) return null;
        const p = pane.project(arbor);
        const y = p.y + (r < 34 ? r + 14 : r * (still.has(g.id) ? 0.42 : 0.62));
        return (
          <text key={g.id} x={p.x} y={y} textAnchor="middle" className={named ? 'named' : ''}>
            {named ? `${g.name}, ${g.teeth} teeth` : g.teeth}
            {still.has(g.id) && (
              <tspan x={p.x} dy={15} className="still">
                stands still
              </tspan>
            )}
          </text>
        );
      })}
      {design.arbors.map((a) => {
        if (!(chosen.has(a.id) || hovered === a.id) || hidden(a.id)) return null;
        // One that lies flat has its name under its middle.
        const { from, to } = a.lying ? lyingSpan(design, a) : { from: 0, to: 0 };
        const t = ((a.lying?.angle ?? 0) * Math.PI) / 180;
        const mid = (from + to) / 2;
        const p = pane.project({ x: a.x + mid * Math.cos(t), y: a.y + mid * Math.sin(t) });
        return (
          <text key={a.id} x={p.x} y={p.y + 24} textAnchor="middle" className="named">
            {a.name}
          </text>
        );
      })}
      {[...design.plates, ...aroundIt(design)].map((q) => {
        if (!(chosen.has(q.id) || hovered === q.id) || hidden(q.id)) return null;
        const p = pane.project(q);
        return (
          <text key={q.id} x={p.x} y={p.y - 14} textAnchor="middle" className="named">
            {q.name}
          </text>
        );
      })}
    </g>
  );
}

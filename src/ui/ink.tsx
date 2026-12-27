import { memo, useId } from 'react';
import { boardOutline, type Stand, wholeBounds } from '../engine/base';
import { type Shell, shapesOf } from '../engine/case';
import { lyingSpan, pillarsOf } from '../engine/compose';
import { type Arbor, bodyOf, type Design, type Part, type Plate } from '../engine/design';
import type { Vec2 } from '../engine/gear';
import { armOf, hoopsOf, isOpen, outlineOf } from '../engine/openframe';
import { plateOutline, plateReach } from '../engine/outline';
import { railsOf, rollersOf, trackOf } from '../engine/parts/rails';
import { crankPose } from '../engine/parts/steam';
import { type Simulation, simulation } from '../state/simulation';
import { drawingOf, PlanOf, SideOf } from './parts';
import { sideTeeth } from './parts/gear';
import { InnerInk } from './parts/inner';
import { FILL, hairspring, path } from './parts/paint';

export { GearInk } from './parts/gear';
export { FILL, path };

export const PlateInk = memo(function PlateInk({
  plate,
  design,
  inner,
}: {
  plate: Plate;
  design?: Design;
  inner?: Vec2[];
}) {
  const r = plateReach(plate);
  const { outer, holes: windows } = design
    ? outlineOf(design, plate)
    : { outer: plateOutline(plate), holes: [] };
  const open = isOpen(plate);
  // How far the marks of a dial go in from its edge. On a ring they stay on the ring.
  const deep = design && open ? armOf(design, plate) * 0.8 : r * 0.16;
  // Marks that would run over an opening are left out.
  const cut = (x: number, y: number) =>
    windows.some((w) => {
      const [xs, ys] = [w.map((p) => p[0]), w.map((p) => p[1])];
      return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys);
    });
  return (
    <g transform={`translate(${plate.x} ${plate.y})`}>
      <path
        d={path(outer, ...windows)}
        fill={plate.role === 'dial' ? '#f4ede1' : FILL[plate.material]}
        fillRule="evenodd"
      />
      {design && open && plate.role !== 'dial' && <Posts design={design} plate={plate} />}
      {inner && <path d={path(inner)} fill="none" />}
      {plate.role === 'dial' &&
        Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI;
          const from = r - deep * (i % 5 === 0 ? 1 : 0.44);
          const [c, s] = [Math.cos(a), Math.sin(a)];
          if (cut(from * c, from * s)) return null;
          return (
            <line
              key={i}
              {...{ x1: from * c, y1: from * s, x2: (r - deep / 4) * c, y2: (r - deep / 4) * s }}
              strokeWidth={i % 5 === 0 ? 2 : 1}
            />
          );
        })}
    </g>
  );
});

/** The posts under an open frame, and the rods through its hoops, seen from their ends. */
function Posts({ design, plate }: { design: Design; plate: Plate }) {
  const ends = [
    ...pillarsOf(design).filter((p) => p.plateId === plate.id),
    ...hoopsOf(design).flatMap((h) =>
      h.plateId === plate.id ? h.rods.map((p) => ({ ...p, r: h.rod })) : [],
    ),
  ];
  return ends.map((p) => (
    <circle key={`${p.x} ${p.y}`} cx={p.x - plate.x} cy={p.y - plate.y} r={p.r} fill={FILL.steel} />
  ));
}

/** The base of a design that stands: its legs with their feet, and the slab. */
export const BaseInk = memo(function BaseInk({ stand }: { stand: Stand }) {
  const { base, left, right, bottom, top, legs, leg, foot, board } = stand;
  return (
    <>
      {board && <path d={path(boardOutline(board, top))} fill="#b89a80" />}
      {legs.map((l) => (
        <g key={l.x} fill={FILL.steel}>
          <rect x={l.x - leg} y={top + foot.height} width={leg * 2} height={l.y - top - foot.height} />
          <rect x={l.x - foot.radius} y={top} width={foot.radius * 2} height={foot.height} />
        </g>
      ))}
      <rect x={left} y={bottom} width={right - left} height={top - bottom} fill={FILL[base.material]} />
    </>
  );
});

/** The rails under a design that rolls, seen from beside the line, with the ends of the sleepers going by. */
export const RailInk = memo(function RailInk({ design }: { design: Design }) {
  const clip = useId();
  const [rails, box] = [railsOf(design), wholeBounds(design)];
  if (!rails || !box) return null;
  const { rail, sleeper, bed, high } = trackOf(rails);
  const [left, wide] = [box.left, box.right - box.left];
  const [roller] = rollersOf(design);
  const top = rails.level - rail - sleeper.high * 0.4;
  const low = rails.level - high;
  const count = Math.ceil(wide / sleeper.apart) + 1;
  return (
    <>
      <clipPath id={clip}>
        <rect x={left} y={low} width={wide} height={high} />
      </clipPath>
      <path
        d={`M${left} ${low}H${left + wide}L${left + wide - bed * 0.4} ${top}H${left + bed * 0.4}Z`}
        fill="#ddd4c7"
      />
      <g clipPath={`url(#${clip})`}>
        <g data-ground={roller && `${roller.arborId} ${roller.radius} ${sleeper.apart}`}>
          {Array.from({ length: count }, (_, i) => (
            <rect
              key={i}
              {...{ x: left + i * sleeper.apart - sleeper.wide / 2, y: rails.level - rail - sleeper.high }}
              {...{ width: sleeper.wide, height: sleeper.high }}
              fill={FILL.oak}
            />
          ))}
        </g>
      </g>
      <rect x={left} y={rails.level - rail} width={wide} height={rail} fill={FILL.steel} />
      <path className="fine" d={`M${left} ${rails.level - rail * 0.28}H${left + wide}`} />
    </>
  );
});

/** The case of a watch with all that is on it. */
export const CaseInk = memo(function CaseInk({ shell, crowned }: { shell: Shell; crowned: boolean }) {
  return shapesOf(shell, crowned).map(({ what, loops }, i) => (
    <path
      key={i}
      d={path(...loops)}
      fill={what === 'strap' ? '#a08573' : FILL[shell.case.material]}
      fillRule="evenodd"
    />
  ));
});

/** An arbor that lies flat, or something on it. */
export function LyingInk({ design, arbor, part }: { design: Design; arbor: Arbor; part?: Part }) {
  const { from, to } = lyingSpan(design, arbor);
  const r = arbor.diameter / 2;
  return (
    <g transform={`translate(${arbor.x} ${arbor.y}) rotate(${arbor.lying?.angle ?? 0})`}>
      {part ? (
        <SideOf design={design} part={part} />
      ) : (
        <>
          <rect x={from} y={-r} width={to - from} height={2 * r} fill={FILL.steel} />
          <path className="pitch" d={`M${from - r} 0H${to + r}`} />
        </>
      )}
    </g>
  );
}

/** Any part, at its arbor. The wheels inside of it lie below, unless they are drawn by themselves. */
export const PartInk = memo(function PartInk({
  design,
  part,
  bare = false,
  layer,
}: {
  design: Design;
  part: Part;
  bare?: boolean;
  /** Only what is behind the dial, or in front of it. */
  layer?: 'back' | 'front' | undefined;
}) {
  const arbor = design.arbors.find((a) => a.id === part.arborId);
  if (!arbor) return null;
  if (arbor.lying) return <LyingInk design={design} arbor={arbor} part={part} />;
  return (
    <>
      {!bare && <InnerInk design={design} part={part} />}
      <g transform={`translate(${arbor.x} ${arbor.y})`}>
        <PlanOf design={design} part={part} {...(layer ? { layer } : {})} />
      </g>
    </>
  );
});

const DEG = 180 / Math.PI;
/**
 * Moves a part of a crank and its slider, which lies along x: `data-crank` names what it is, the arbor, the
 * angle at the start, and the lengths of the crank and of the rod. `edge` is the rod seen from its edge.
 */
function slide(e: SVGElement, from: Simulation, put: Put) {
  const [what, arborId = '', ...numbers] = (e.dataset.crank ?? '').split(' ');
  const [start = 0, r = 1, rod = 1] = numbers.map(Number);
  const angle = start + from.turned(arborId);
  const { pin, cross, lean } = crankPose(r, rod, angle);
  const how = {
    crank: `rotate(${angle * DEG})`,
    rod: `translate(${pin.x} ${pin.y}) rotate(${-lean * DEG})`,
    pin: `translate(${pin.x} 0)`,
    edge: `translate(${pin.x} 0) scale(${(cross - pin.x) / rod} 1)`,
    cross: `translate(${cross} 0)`,
  }[what as 'crank' | 'rod' | 'pin' | 'edge' | 'cross'];
  put(e, 'transform', how ?? '');
}
type Put = (e: Element, name: 'transform' | 'd', value: string) => void;
/** Only what has moved. The browser draws anew whatever is written, even when it stays the same. */
const write: Put = (e, name, value) => {
  if (e.getAttribute(name) !== value) e.setAttribute(name, value);
};
/**
 * Turns everything on a drawing to where a simulation has it: the open design, unless another one is given.
 * `put` takes each new place and outline, and writes it into the drawing unless it is told otherwise.
 */
export function pose(root: Element, from: Simulation = simulation, put: Put = write) {
  // Asked for once for each part, which may have many pieces.
  const moves = new Map<string, Record<string, number>>();
  const motion = (id: string) => {
    const found = moves.get(id) ?? from.motionOf(id);
    moves.set(id, found);
    return found;
  };
  const bodies = {
    angle: (id: string) => from.position(id),
    turned: (id: string) => from.turned(id),
    motion,
    inside: <T extends object>(id: string) => from.inside<T>(id),
  };
  const turn = (e: Element, radians: number) =>
    put(e, 'transform', `rotate(${((radians * DEG) % 360).toFixed(2)})`);
  for (const e of root.querySelectorAll<SVGElement>('[data-spin]')) turn(e, from.angle(e.dataset.spin ?? ''));
  for (const e of root.querySelectorAll<SVGElement>('[data-geared]')) {
    const [start, ...bodies] = (e.dataset.geared ?? '').split(' ');
    let angle = Number(start);
    for (let i = 0; i < bodies.length; i += 2)
      angle += from.position(bodies[i] as string) * Number(bodies[i + 1]);
    turn(e, angle);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-action]')) {
    const [what, id = '', arborId = ''] = (e.dataset.action ?? '').split(' ');
    turn(e, from.action({ id, arborId })[what as 'wheel' | 'lever' | 'balance']);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-teeth]')) {
    const teeth = from.place(e.dataset.teeth ?? '', (part) =>
      part.kind === 'gear' ? sideTeeth(part, from.position(bodyOf(part))) : '',
    );
    if (teeth) put(e, 'd', teeth);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-crank]')) slide(e, from, put);
  for (const e of root.querySelectorAll<SVGElement>('[data-ground]')) {
    const [id = '', radius = 0, apart = 1] = (e.dataset.ground ?? '').split(' ');
    const gone = (from.turned(id) * Number(radius)) % Number(apart);
    put(e, 'transform', `translate(${gone < 0 ? gone + Number(apart) : gone} 0)`);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-live]')) {
    const [id, what = ''] = (e.dataset.live ?? '').split(' ');
    const place = from.place(id as string, (part, design) =>
      drawingOf(part).live?.(part, what, design, bodies),
    );
    if (place) put(e, 'transform', place);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-shape]')) {
    const [id, what = ''] = (e.dataset.shape ?? '').split(' ');
    const shape = from.place(id as string, (part, design) =>
      drawingOf(part).shape?.(part, what, design, bodies),
    );
    if (shape) put(e, 'd', shape);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-motion]')) {
    const [id = '', name = ''] = (e.dataset.motion ?? '').split(' ');
    const angle = motion(id)[name];
    if (angle !== undefined) turn(e, angle);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-slide]')) {
    const [id = '', name = '', x, y] = (e.dataset.slide ?? '').split(' ');
    const by = motion(id)[name] ?? 0;
    put(e, 'transform', `translate(${by * Number(x)} ${by * Number(y)})`);
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-hairspring]')) {
    const [id = '', arborId = '', radius] = (e.dataset.hairspring ?? '').split(' ');
    put(e, 'd', hairspring(Number(radius), from.action({ id, arborId }).balance));
  }
  for (const e of root.querySelectorAll<SVGElement>('[data-hand]')) {
    const [shows, arbor, faces] = (e.dataset.hand ?? '').split(' ') as ['hour', string, 'up' | 'down'];
    turn(e, from.hand(shows, arbor, faces) * (faces === 'up' ? -1 : 1));
  }
}

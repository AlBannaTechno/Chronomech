import { type PointerEvent, useMemo, useState } from 'react';
import { updateArbor, updatePart, updatePlate } from '../engine/compose';
import {
  type Design,
  type GearPart,
  halfHeight,
  KITS,
  type Part,
  type Plate,
  type Point,
  reach,
  wormRadius,
} from '../engine/design';
import { rangeOf, top } from '../engine/frame';
import { PINION, pitchRadius } from '../engine/gear';
import { type Beam, type Column, heightsOf, unfold, widthOf } from '../engine/unfold';
import { analyse } from '../state/analysis';
import { useShown, useStore } from '../state/store';
import { millimetres } from './Dimension';
import { FILL } from './ink';
import { niceStep, type Pane, usePane } from './pane';
import { placeOn, wantsArbor } from './place';

interface Drag {
  id: string;
  what: 'plate' | 'part' | 'lying';
  from: number;
  /** Height it had when the drag began. */
  at: number;
  active: boolean;
}

/** The drawing seen from the side, where heights are read and changed. */
export function Section() {
  const design = useShown();
  const { selection, hovered, tool, fitted, flipped, snap, follow, cover, set, edit, select } = useStore();
  const own = useStore((s) => s.design);
  const [straight, setStraight] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const kit = KITS[design.kind];
  const analysis = analyse(design);
  const sheet = useMemo(
    () => unfold(design, analysis.train, analysis.staffs, straight),
    [design, analysis, straight],
  );
  // While something is dragged the window keeps still.
  const range = rangeOf(own);
  const pane = usePane(
    { left: sheet.left, right: sheet.right, bottom: range.low - kit.gap * 2, top: range.high + kit.gap * 2 },
    false,
    fitted + (straight ? 1e6 : 0),
    40,
  );
  const { eye, project, locate } = pane;
  const chosen = new Set(selection);
  const state = (id: string) =>
    [
      chosen.has(id) ? 'chosen' : hovered === id ? 'hovered' : '',
      analysis.faults.has(id) ? 'fault' : '',
      design.hidden.includes(id) ? 'gone' : '',
    ].join(' ');

  const idAt = (e: PointerEvent) =>
    e.target instanceof Element ? (e.target.closest<SVGElement>('[data-id]')?.dataset.id ?? null) : null;

  /** With a tool in hand a click means the arbor under the pointer, or the one that carries what is there. */
  const arborUnder = (e: PointerEvent) => {
    const ids = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((el) => el.closest<SVGElement>('.section [data-id]')?.dataset.id);
    const owners = ids.map((id) => design.parts.find((p) => p.id === id)?.arborId ?? id);
    return owners.find((id) => design.arbors.some((a) => a.id === id));
  };

  const down = (e: PointerEvent<SVGSVGElement>) => {
    const id = idAt(e);
    if (e.button !== 0 || !id || wantsArbor(tool)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const plate = design.plates.find((p) => p.id === id);
    const part = design.parts.find((p) => p.id === id);
    const arbor = design.arbors.find((a) => a.id === (part?.arborId ?? id));
    // What sits on a lying arbor goes up and down with it.
    const what = plate ? 'plate' : arbor?.lying ? 'lying' : 'part';
    const at = plate?.z ?? arbor?.lying?.z ?? part?.at ?? Number.NaN;
    setDrag({ id, what, from: locate(e).y, at, active: false });
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag) {
      const id = wantsArbor(tool) ? (arborUnder(e) ?? null) : idAt(e);
      if (id !== hovered) set({ hovered: id });
      return;
    }
    const by = locate(e).y - drag.from;
    if (!drag.active && Math.abs(by) * eye.k < 4) return;
    if (Number.isNaN(drag.at) || own.locked.includes(drag.id)) return;
    const step = snap ? kit.step * 5 : kit.step;
    const to = Number((Math.round((drag.at + by) / step) * step).toFixed(3));
    set({ draft: lifted(own, drag, to, follow), selection: [drag.id] });
    setDrag({ ...drag, active: true });
  };
  const up = (e: PointerEvent<SVGSVGElement>) => {
    const { draft } = useStore.getState();
    if (drag?.active && draft) edit(draft, [drag.id]);
    else if (e.button === 0 && wantsArbor(tool)) {
      const arborId = arborUnder(e);
      if (arborId) placeOn(arborId);
    } else if (e.button === 0) select(idAt(e) ?? drag?.id ?? null, e.shiftKey);
    setDrag(null);
  };

  const x = (v: number) => project({ x: v, y: 0 }).x;
  const y = (v: number) => project({ x: 0, y: v }).y;
  const visible = (p: Plate) => !(cover === 'hidden' && p.role !== 'plate');
  const selected = selection.length === 1 ? selection[0] : undefined;

  return (
    <div className="pane section">
      <svg
        ref={pane.svg}
        role="application"
        aria-label="Section, seen from the side"
        style={{ cursor: wantsArbor(tool) ? 'crosshair' : hovered ? 'ns-resize' : 'default' }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          setDrag(null);
          set({ draft: null });
        }}
        onPointerLeave={() => set({ hovered: null })}
      >
        <defs>
          <pattern id="cut" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0V7" />
          </pattern>
        </defs>
        <Heights pane={pane} />
        {sheet.bands
          .filter((b) => visible(b.plate))
          .map((b) => {
            const [t, h] = [y(top(b.plate)), b.plate.thickness * eye.k];
            return (
              <g
                key={`${b.plate.id} ${b.from}`}
                data-id={b.plate.id}
                className={`plate ${state(b.plate.id)}`}
              >
                <rect
                  x={x(b.from)}
                  y={t}
                  width={(b.to - b.from) * eye.k}
                  height={h}
                  fill={b.plate.role === 'dial' ? '#f4ede1' : FILL[b.plate.material]}
                />
                <rect className="cut" x={x(b.from)} y={t} width={(b.to - b.from) * eye.k} height={h} />
                {b.holes.map((hole) => {
                  const w = Math.max(3, hole.staff.diameter * 0.9 * eye.k);
                  return (
                    <rect
                      key={hole.staff.id}
                      className="bearing"
                      x={x(hole.x) - w * 1.1}
                      y={t + h * 0.15}
                      width={w * 2.2}
                      height={h * 0.7}
                    />
                  );
                })}
              </g>
            );
          })}
        {sheet.columns.map((c) => (
          <ColumnInk key={c.staff.id} design={design} column={c} pane={pane} state={state} />
        ))}
        {sheet.beams.map((b) => (
          <BeamInk key={b.arbor.id} beam={b} pane={pane} state={state} />
        ))}
        {selected && <Selected design={design} pane={pane} id={selected} columns={sheet.columns} />}
        {names(sheet.columns, eye.k).map(({ column, text, row }) => {
          const p = project({ x: column.x, y: range.low });
          return (
            <text
              key={column.staff.id}
              className="foot"
              x={p.x}
              y={Math.min(p.y + 24, pane.size.height - 20) + row * 14}
              textAnchor="middle"
            >
              {text}
            </text>
          );
        })}
      </svg>
      <div className="pane-tools">
        <button type="button" aria-pressed={!straight} onClick={() => setStraight(false)}>
          Along the train
        </button>
        <button type="button" aria-pressed={straight} onClick={() => setStraight(true)}>
          From the front
        </button>
      </div>
      {sheet.columns.length === 0 && design.plates.length === 0 && (
        <p className="empty">The heights of plates and gears show here.</p>
      )}
      {flipped && <span className="sr">The section does not turn over with the plan.</span>}
    </div>
  );
}

function lifted(design: Design, { id, what }: Drag, z: number, follow: boolean): Design {
  if (what === 'plate') return updatePlate(design, id, { z });
  if (what === 'part') return updatePart(design, id, { at: z }, follow);
  const owner = design.parts.find((p) => p.id === id)?.arborId ?? id;
  const lying = design.arbors.find((a) => a.id === owner)?.lying;
  return lying ? updateArbor(design, owner, { lying: { ...lying, z } }) : design;
}

/** Names under the arbors. Arbors in line share one, and a name without room goes one row down. */
function names(columns: Column[], k: number) {
  const seen: Column[] = [];
  const ends = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  return columns.flatMap((column) => {
    if (seen.some((s) => Math.abs(s.x - column.x) < 1e-6)) return [];
    seen.push(column);
    const text = column.staff.name.replace(/(?<=\D) arbor$/i, '');
    const half = text.length * 3.2 + 4;
    const row = column.x * k - half < (ends[0] as number) ? 1 : 0;
    ends[row] = column.x * k + half;
    return [{ column, text, row }];
  });
}

function ColumnInk(props: { design: Design; column: Column; pane: Pane; state: (id: string) => string }) {
  const { column, pane, state } = props;
  const { staff } = column;
  const { k } = pane.eye;
  const at = (dx: number, z: number): Point => pane.project({ x: column.x + dx, y: z });
  const r = staff.diameter / 2;
  const [low, high] = [at(-r, staff.from), at(r, staff.to)];
  return (
    <g>
      <g data-id={staff.owner} className={`arbor ${state(staff.owner)}`}>
        <rect x={low.x - 3} y={high.y} width={high.x - low.x + 6} height={low.y - high.y} opacity={0} />
        <rect
          x={low.x}
          y={high.y}
          width={Math.max(1.5, high.x - low.x)}
          height={Math.max(0, low.y - high.y)}
          fill={FILL.steel}
        />
      </g>
      {column.parts.map((p) => (
        <g key={p.id} data-id={p.id} className={`part ${state(p.id)}`}>
          <Side part={p} column={column} pane={pane} />
        </g>
      ))}
      <path
        className="axis"
        d={`M${at(0, 0).x} ${high.y - 9}V${low.y + 9}`}
        strokeDasharray={k > 0 ? undefined : '1'}
      />
    </g>
  );
}

/** An arbor that lies flat, from the side. Turned towards the viewer, only its end is left to see. */
function BeamInk({ beam, pane, state }: { beam: Beam; pane: Pane; state: (id: string) => string }) {
  const { arbor, x, turn, from, to, parts } = beam;
  const z = arbor.lying?.z ?? 0;
  const [along, across] = [Math.cos((turn * Math.PI) / 180), Math.abs(Math.sin((turn * Math.PI) / 180))];
  const box = (low: number, high: number, r: number, fill: string) => {
    const ends = [x + low * along, x + high * along];
    const a = pane.project({ x: Math.min(...ends) - r * across, y: z + r });
    const width = (Math.abs(high - low) * Math.abs(along) + 2 * r * across) * pane.eye.k;
    return <rect x={a.x} y={a.y} width={width} height={2 * r * pane.eye.k} fill={fill} />;
  };
  const p = pane.project({ x: x + ((from + to) / 2) * along, y: z - Math.max(0, ...parts.map(reach)) });
  return (
    <g>
      <g data-id={arbor.id} className={`arbor ${state(arbor.id)}`}>
        {box(from, to, arbor.diameter / 2, FILL.steel)}
      </g>
      {parts.map((part) => (
        <g key={part.id} data-id={part.id} className={`part ${state(part.id)}`}>
          {box(
            part.at - (part.kind === 'brake' ? 3 : halfHeight(part)),
            part.at + (part.kind === 'brake' ? 3 : halfHeight(part)),
            reach(part),
            part.kind === 'gear' ? FILL[part.material] : part.kind === 'motor' ? '#c9c0b5' : FILL.steel,
          )}
        </g>
      ))}
      <text className="foot" x={p.x} y={p.y + 18} textAnchor="middle">
        {arbor.name}
      </text>
    </g>
  );
}

/** One part, cut through its middle. */
function Side({ part, column, pane }: { part: Part; column: Column; pane: Pane }) {
  const { k } = pane.eye;
  const { staff } = column;
  const box = (half: number, low: number, high: number, fill: string, key = '') => {
    const a = pane.project({ x: column.x - half, y: high });
    return (
      <rect
        key={`${key}${low}`}
        x={a.x}
        y={a.y}
        width={2 * half * k}
        height={Math.max(1.5, (high - low) * k)}
        fill={fill}
      />
    );
  };
  const { low, high } = heightsOf(part);
  switch (part.kind) {
    case 'gear':
      return <GearSide gear={part} column={column} pane={pane} />;
    case 'escapement': {
      if (staff.id.endsWith('/balance')) {
        const half = 0.08 * part.balanceRadius;
        return (
          <>
            {box(
              part.balanceRadius,
              part.balanceAt - half * 0.4,
              part.balanceAt + half * 0.4,
              FILL.brass,
              'arm',
            )}
            {[-1, 1].map((side) => {
              const a = pane.project({
                x: column.x + side * part.balanceRadius * 0.94 - part.balanceRadius * 0.06,
                y: part.balanceAt + half,
              });
              return (
                <rect
                  key={side}
                  x={a.x}
                  y={a.y}
                  width={part.balanceRadius * 0.12 * k}
                  height={2 * half * k}
                  fill={FILL.brass}
                />
              );
            })}
          </>
        );
      }
      return box(widthOf(part, staff), low, high, staff.id.endsWith('/lever') ? '#cfa39b' : FILL.steel);
    }
    case 'hand':
      return box(Math.min(part.length, pane.size.width), part.at - 0.4 / k, part.at + 0.4 / k, '#5b7285');
    case 'motor':
      return box(33, low, high, '#c9c0b5');
    case 'brake':
      return box(50, part.at - 2, part.at + 2, FILL.steel);
    case 'planetary':
      return box(widthOf(part, staff), low, high, FILL.nickel);
    default:
      return box(widthOf(part, staff), low, high, FILL.brass);
  }
}

function GearSide({ gear, column, pane }: { gear: GearPart; column: Column; pane: Pane }) {
  const { k } = pane.eye;
  const r = gear.type === 'worm' ? wormRadius(gear) : widthOf(gear, column.staff);
  const { low, high } = heightsOf(gear);
  const a = pane.project({ x: column.x - r, y: high });
  const pitch = pitchRadius(gear);
  const height = (high - low) * k;
  const teeth =
    (gear.type === 'internal' ? 4 : gear.profile === 'watch' && gear.teeth <= PINION ? 2.4 : 2.2) *
    gear.module *
    k;
  return (
    <>
      <rect x={a.x} y={a.y} width={2 * r * k} height={height} fill={FILL[gear.material]} />
      {/* The toothed rims at both ends, as they are cut in a section. */}
      <rect className="teeth" x={a.x} y={a.y} width={teeth} height={height} />
      <rect className="teeth" x={a.x + 2 * r * k - teeth} y={a.y} width={teeth} height={height} />
      {[-1, 1].map((side) => {
        const x = pane.project({ x: column.x + side * pitch, y: 0 }).x;
        return <path key={side} className="pitch" d={`M${x} ${a.y - 5}V${a.y + height + 5}`} />;
      })}
    </>
  );
}

/** Heights of the selected thing, written beside it. */
function Selected(props: { design: Design; pane: Pane; id: string; columns: Column[] }) {
  const { design, pane, id, columns } = props;
  const plate = design.plates.find((p) => p.id === id);
  const part = design.parts.find((p) => p.id === id);
  const lying = design.arbors.find((a) => a.id === (part?.arborId ?? id))?.lying;
  const span = plate
    ? { low: plate.z, high: top(plate) }
    : lying
      ? { low: lying.z - (part ? reach(part) : 0), high: lying.z + (part ? reach(part) : 0) }
      : part && part.kind !== 'hand'
        ? heightsOf(part)
        : null;
  if (!span) return null;
  const [a, b] = [pane.project({ x: 0, y: span.high }).y, pane.project({ x: 0, y: span.low }).y];
  const column = columns.find((c) => c.parts.some((p) => p.id === id));
  const from = column ? pane.project({ x: column.x, y: 0 }).x : 60;
  const right = pane.size.width - 76;
  return (
    <g className="levels">
      <path d={`M${from} ${a}H${right}M${from} ${b}H${right}`} />
      <text x={right + 6} y={a - 3}>
        {millimetres(span.high)}
      </text>
      {span.low < span.high && (
        <text x={right + 6} y={Math.max(b + 4, a + 13)}>
          {millimetres(span.low)}
        </text>
      )}
    </g>
  );
}

/** Lines and numbers for the heights. */
function Heights({ pane }: { pane: Pane }) {
  const { eye, size } = pane;
  if (size.height === 0) return null;
  const step = niceStep(eye.k, 26);
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const from = Math.ceil((eye.y - size.height / 2 / eye.k) / step);
  const count = Math.floor(size.height / (step * eye.k)) + 1;
  return (
    <g className="heights">
      {Array.from({ length: count }, (_, i) => {
        const v = (from + i) * step;
        const y = size.height / 2 - (v - eye.y) * eye.k;
        return (
          <g key={v}>
            <path className={Math.abs(v) < 1e-9 ? 'zero' : ''} d={`M34 ${y}H${size.width}`} />
            <text x={30} y={y + 4} textAnchor="end">
              {(v || 0).toFixed(digits)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

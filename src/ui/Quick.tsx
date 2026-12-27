import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { standOf, updateBase } from '../engine/base';
import { opened } from '../engine/build';
import {
  duplicate,
  group,
  layArbor,
  partnersOf,
  placeGear,
  remove,
  ungroup,
  updatePart,
  updatePlate,
} from '../engine/compose';
import { BASE, type Design, isGear, isMachine, KITS, nameOf, type Part, type Point } from '../engine/design';
import { mainPlate } from '../engine/frame';
import type { Amount, Handle } from '../engine/handles';
import { isOpen } from '../engine/openframe';
import { specOf } from '../engine/parts';
import type { Change, Field } from '../engine/parts/types';
import { useStore } from '../state/store';
import { NumberField } from './Fields';
import { Icon, type IconName } from './Icon';
import { flagOf, openMenu } from './Menu';
import './quick.css';

/** The view that a person last worked in. Only that one shows the bar, so that it is never there twice. */
export const useHand = create<{ at: 'plan' | 'model' }>()(() => ({ at: 'model' }));

const Key = (props: { icon: IconName; title: string; on?: boolean; label?: string; onClick: () => void }) => (
  <button
    type="button"
    title={props.title}
    aria-label={props.title}
    {...(props.on === undefined ? {} : { 'aria-pressed': props.on })}
    onClick={props.onClick}
  >
    <Icon name={props.icon} />
    {props.label}
  </button>
);

const tidy = (v: number) => String(Number(v.toFixed(2)) || 0);

/** A number with a button on each side. It is typed in the card of a handle or in the panel. */
function Stepper(props: {
  amount: Pick<Amount, 'label' | 'value' | 'unit' | 'min' | 'max'>;
  by: number;
  to: (v: number) => void;
}) {
  const { amount, by, to } = props;
  const { label, value, unit, min = -1e9, max = 1e9 } = amount;
  return (
    <span className="stepper">
      <small>{label}</small>
      <button
        type="button"
        aria-label={`${label}: less`}
        disabled={value <= min}
        onClick={() => to(Math.max(min, value - by))}
      >
        −
      </button>
      <output>
        {tidy(value)}
        {unit && ` ${unit}`}
      </output>
      <button
        type="button"
        aria-label={`${label}: more`}
        disabled={value >= max}
        onClick={() => to(Math.min(max, value + by))}
      >
        +
      </button>
    </span>
  );
}

/** What people change most on a part, from the first lines of its panel. */
function PartKeys({ design, part }: { design: Design; part: Part }) {
  const { edit } = useStore();
  if (isGear(part)) {
    const worm = part.type === 'worm';
    return (
      <>
        <Stepper
          amount={{
            ...{ label: worm ? 'Starts' : 'Teeth', value: part.teeth },
            ...(worm ? { min: 1, max: 8 } : { min: 6, max: 400 }),
          }}
          by={1}
          to={(teeth) => edit(updatePart(design, part.id, { teeth }), [part.id])}
        />
        {part.type === 'bevel' && (
          <Key
            icon="mirrorX"
            title="Turn the cone around"
            onClick={() => edit(updatePart(design, part.id, { facing: part.facing === -1 ? 1 : -1 }))}
          />
        )}
      </>
    );
  }
  const apply = (change: Change<Part>) =>
    edit(typeof change === 'function' ? change(design) : updatePart(design, part.id, change), [part.id]);
  const lines = (specOf(part).fields?.(part, design) ?? []).filter((f) => !f.deep && f.type !== 'fact');
  return lines.slice(0, 2).map((f) => <Line key={f.label} field={f} apply={apply} />);
}

function Line({ field: f, apply }: { field: Field<Part>; apply: (change: Change<Part>) => void }) {
  if (f.type === 'number')
    return (
      <Stepper
        amount={f}
        by={f.step ?? 1}
        to={(v) => apply(f.to(f.whole ? Math.round(v) : Number(v.toFixed(4))))}
      />
    );
  if (f.type === 'check')
    return (
      <button type="button" aria-pressed={f.value} onClick={() => apply(f.to(!f.value))}>
        {f.label}
      </button>
    );
  if (f.type === 'choice')
    return (
      <select
        aria-label={f.label}
        title={f.label}
        value={String(f.value)}
        onChange={(e) => {
          const found = f.options.find((o) => String(o.value) === e.target.value);
          if (found) apply(f.to(found.value));
        }}
      >
        {f.options.map((o) => (
          <option key={o.value} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    );
  if (f.type === 'act')
    return (
      <button type="button" onClick={() => apply(f.to())}>
        {f.label}
      </button>
    );
  return null;
}

/** The size of a base that is changed most. The others have handles. */
function BaseKeys({ design }: { design: Design }) {
  const { edit } = useStore();
  const stand = standOf(design);
  if (!stand) return null;
  const { grid } = KITS[design.kind];
  return (
    <Stepper
      amount={{ label: 'Gap to the machine', value: stand.air, unit: 'mm', min: 0 }}
      by={grid}
      to={(v) => edit(updateBase(design, { air: v }), [BASE])}
    />
  );
}

/** The actions for what is selected, the few that are used most. The panel has all the rest. */
export function QuickBar({ children, onAdd }: { children?: ReactNode; onAdd: (() => void) | null }) {
  const { design, selection, edit } = useStore();
  const [id] = selection;
  if (id === undefined) return null;
  const several = selection.length > 1;
  const part = design.parts.find((p) => p.id === id);
  const arbor = design.arbors.find((a) => a.id === id);
  const plate = design.plates.find((p) => p.id === id);
  const held = design.groups.find((g) => g.id === id);
  const lock = flagOf(design, selection, 'locked');
  const locked = lock.on;
  const own = () => {
    if (several)
      return (
        <Key
          icon="group"
          title="Group them, so that they move together"
          label="Group"
          onClick={() => {
            const made = group(design, selection);
            if (made) edit(made.design, [made.id]);
          }}
        />
      );
    if (held)
      return (
        <button type="button" onClick={() => edit(ungroup(design, id), held.members)}>
          Take apart
        </button>
      );
    if (part) return <PartKeys design={design} part={part} />;
    if (arbor)
      return (
        <>
          {onAdd && (
            <Key icon="plus" title={`Add a gear to ${arbor.name}`} label="Add a gear" onClick={onAdd} />
          )}
          <button type="button" onClick={() => edit(layArbor(design, id, !arbor.lying), [id])}>
            {arbor.lying ? 'Stand it up' : 'Lay it flat'}
          </button>
        </>
      );
    if (id === BASE) return <BaseKeys design={design} />;
    if (plate?.role !== 'plate') return null;
    const housed = isMachine(design) && mainPlate(design) === plate && !plate.open;
    return (
      <>
        <button
          type="button"
          aria-pressed={isOpen(plate)}
          title="Bars from one bearing to the next instead of a solid plate. It holds the same arbors"
          onClick={() => edit(opened(design, id, !plate.open), [id])}
        >
          Open frame
        </button>
        {housed && (
          <button
            type="button"
            aria-pressed={plate.walls === true}
            title="Walls around it, as a housing"
            onClick={() => edit(updatePlate(design, id, { walls: !plate.walls }), [id])}
          >
            Walls
          </button>
        )}
      </>
    );
  };
  const name = several ? `${selection.length} things` : nameOf(design, id);
  return (
    <>
      <b>{name}</b>
      {!locked && own()}
      {children}
      <i />
      {!part && (
        <Key
          icon={locked ? 'locked' : 'free'}
          title={locked ? 'Unlock, so that it can be changed' : 'Lock in place'}
          on={locked}
          onClick={() => edit(lock.flipped())}
        />
      )}
      {id !== BASE && (
        <Key
          icon="copy"
          title="Duplicate (Ctrl D)"
          onClick={() => {
            const made = duplicate(design, selection);
            if (made) edit(made.design, made.ids);
          }}
        />
      )}
      <Key icon="bin" title="Delete" onClick={() => edit(remove(design, selection), [])} />
      <button
        type="button"
        title="Everything else that can be done with it. A right click opens this too"
        aria-label="More actions"
        onClick={(e) => {
          const { left, bottom } = e.currentTarget.getBoundingClientRect();
          openMenu({ clientX: left, clientY: bottom + 6 }, id);
        }}
      >
        <Icon name="dots" />
      </button>
    </>
  );
}

/** Puts a gear on an arbor: one that fits a neighbour, with its teeth worked out, or any other. */
export function AddGear({ arborId, onDone }: { arborId: string; onDone?: () => void }) {
  const { design, edit, pick, set } = useStore();
  const partners = useMemo(
    () => (design.arbors.some((a) => a.id === arborId) ? partnersOf(design, arborId).slice(0, 4) : []),
    [design, arborId],
  );
  return (
    <div className="adding">
      {partners.map(({ mate, spot }) => (
        <button
          type="button"
          key={mate.id}
          onClick={() => {
            const made = placeGear(design, spot);
            edit(made.design, [made.id]);
            onDone?.();
          }}
        >
          <Icon name="plus" />
          <span>
            <b>{spot.gear.teeth} teeth</b> <small>runs with {mate.name}</small>
          </span>
        </button>
      ))}
      <button
        type="button"
        onClick={() => {
          set({ selection: [arborId] });
          pick('gear', 'spur');
          onDone?.();
        }}
      >
        <Icon name="plus" />
        <span>
          <b>{partners.length > 0 ? 'Another gear' : 'Any gear'}</b> <small>you click where it goes</small>
        </span>
      </button>
    </div>
  );
}

/** The numbers behind a handle, to be typed. */
export function HandleCard({ handle, onClose }: { handle: Handle; onClose: () => void }) {
  const { edit, selection } = useStore();
  return (
    <>
      <header>
        <b>{handle.label}</b>
        <button type="button" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {handle.numbers.map((n) => {
        const { to, ...rest } = n;
        return <NumberField key={n.label} {...rest} buttons onChange={(v) => edit(to(v), selection)} />;
      })}
    </>
  );
}

/** Something that floats beside a point and stays inside its window. `clear` is what it must not cover. */
export function Floating(props: {
  className: string;
  at: Point;
  clear: Point[];
  label: string;
  children: ReactNode;
}) {
  const { className, at, clear, label, children } = props;
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0, w: 0, h: 0 });
  // Its own size and that of the window are only asked for when they change.
  useLayoutEffect(() => {
    const own = box.current;
    const pane = own?.offsetParent;
    if (!own || !pane) return;
    const read = () =>
      setRoom({
        width: pane.clientWidth,
        height: pane.clientHeight,
        w: own.offsetWidth,
        h: own.offsetHeight,
      });
    const watch = new ResizeObserver(read);
    watch.observe(own);
    watch.observe(pane);
    read();
    return () => watch.disconnect();
  }, []);
  const { width, height, w, h } = room;
  const ys = [at, ...clear].map((p) => p.y);
  const [over, under] = [Math.min(...ys) - 24 - h, Math.max(...ys) + 24];
  // The rows of buttons at the top and at the foot of a view stay free.
  const [first, last] = [46, height - h - 8];
  const y = over >= first ? over : under <= last ? under : first;
  const x = Math.max(8, Math.min(width - w - 8, at.x - w / 2));
  return (
    <div
      ref={box}
      role="toolbar"
      aria-label={label}
      className={`floating ${className}`}
      style={{ transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`, opacity: w === 0 ? 0 : 1 }}
    >
      {children}
    </div>
  );
}

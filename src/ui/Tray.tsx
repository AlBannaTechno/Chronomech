import { type PointerEvent, type ReactNode, useRef } from 'react';
import { endOf, powerOf } from '../engine/build';
import { placePart } from '../state/build';
import { type TrayItem, useStore } from '../state/store';
import { Icon, type IconName } from './Icon';

const GEARS: TrayItem[] = [
  { id: 'gear', label: 'Small', teeth: 20 },
  { id: 'gear', label: 'Medium', teeth: 40 },
  { id: 'gear', label: 'Large', teeth: 80 },
];
const GROUPS: { title: string; items: (TrayItem & { icon: IconName })[] }[] = [
  {
    title: 'Sets',
    items: [
      { id: 'stage', label: 'Gear pair', icon: 'ratio' },
      { id: 'planetary', label: 'Planetary', icon: 'planetary' },
      { id: 'hands', label: 'Hands', icon: 'clock' },
    ],
  },
  {
    title: 'Power',
    items: [
      { id: 'motor', label: 'Motor', icon: 'motor' },
      { id: 'spring', label: 'Spring', icon: 'wind' },
      { id: 'weight', label: 'Weight', icon: 'weight' },
    ],
  },
  {
    title: 'What it drives',
    items: [
      { id: 'load', label: 'Brake', icon: 'load' },
      { id: 'balance', label: 'Balance', icon: 'balance' },
      { id: 'pendulum', label: 'Pendulum', icon: 'pendulum' },
    ],
  },
];

/** The parts to build with. Each can be dragged onto the model, or clicked to go where it fits. */
export function Tray() {
  const { machine } = useStore();
  const inUse = new Set<string>([powerOf(machine), endOf(machine), ...(machine.clock ? ['hands'] : [])]);
  return (
    <section className="tray scroll" aria-label="Parts to add">
      <p className="hint">Drag a part onto the model, or click to add it.</p>
      <h3>Gears</h3>
      <div>
        {GEARS.map((item) => (
          <Item key={item.label} item={item}>
            <GearPicture teeth={item.teeth ?? 20} />
          </Item>
        ))}
      </div>
      {GROUPS.map((g) => (
        <div key={g.title} className="group">
          <h3>{g.title}</h3>
          <div>
            {g.items.map(({ icon, ...item }) => (
              <Item key={item.id} item={item} inUse={inUse.has(item.id)}>
                <Icon name={icon} />
              </Item>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function Item({ item, inUse, children }: { item: TrayItem; inUse?: boolean; children: ReactNode }) {
  const set = useStore((s) => s.set);
  // A part that was carried around and brought back is not wanted after all.
  const carried = useRef(false);
  const pickUp = (e: PointerEvent) => {
    if (e.button !== 0) return;
    carried.current = false;
    // Touch would keep every event on this button. The model needs to see what is under the finger.
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    set({ carry: { item, x: e.clientX, y: e.clientY, moved: false, over: false, hint: '' }, notice: null });
  };
  return (
    <button
      type="button"
      data-in-use={inUse}
      aria-label={item.teeth ? `${item.label} gear, ${item.teeth} teeth` : undefined}
      onPointerDown={pickUp}
      onPointerUp={() => {
        carried.current = useStore.getState().carry?.moved ?? false;
      }}
      onClick={() => {
        if (!carried.current) placePart(item);
        carried.current = false;
      }}
    >
      {children}
      <span>{item.label}</span>
      {item.teeth && <small>{item.teeth} teeth</small>}
      {inUse && <span className="sr">, in use</span>}
    </button>
  );
}

/** Follows the pointer while a part is carried, and says what letting go would do. */
export function Carried() {
  const carry = useStore((s) => s.carry);
  if (!carry?.moved) return null;
  return (
    <p className="carried" style={{ left: carry.x, top: carry.y }} role="status">
      {!(carry.over && carry.item.teeth) && (
        <b>{carry.item.teeth ? `${carry.item.label} gear` : carry.item.label}</b>
      )}
      {carry.hint}
    </p>
  );
}

/** A small gear as it is seen from the front, sized by its teeth. */
function GearPicture({ teeth }: { teeth: number }) {
  const outer = 7 + teeth * 0.19;
  const depth = 2.2;
  // Drawn with fewer teeth than the real one, which would blur at this size.
  const count = Math.round(8 + teeth * 0.2);
  const points = Array.from({ length: count }, (_, i) =>
    [
      [-0.3, outer - depth],
      [-0.17, outer],
      [0.17, outer],
      [0.3, outer - depth],
    ].map(([shift, r]) => {
      const a = ((i + (shift as number)) / count) * 2 * Math.PI;
      return `${((r as number) * Math.sin(a)).toFixed(2)},${((r as number) * -Math.cos(a)).toFixed(2)}`;
    }),
  ).flat();
  return (
    <svg className="gear-picture" viewBox="-23 -23 46 46" aria-hidden="true" data-small={teeth <= 25}>
      <polygon points={points.join(' ')} />
      <circle r="2.6" />
    </svg>
  );
}

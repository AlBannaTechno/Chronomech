import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { updateBase } from '../engine/base';
import { BUILT, opened } from '../engine/build';
import { caseAs, updateCase } from '../engine/case';
import {
  duplicate,
  group,
  layArbor,
  remove,
  ungroup,
  updateArbor,
  updatePart,
  updatePlate,
} from '../engine/compose';
import {
  type Arbor,
  BASE,
  type Base,
  CASE,
  type Case,
  type Design,
  isGear,
  KITS,
  nameOf,
  type Part,
  type Plate,
} from '../engine/design';
import { isOpen } from '../engine/openframe';
import { specOf } from '../engine/parts';
import type { Change } from '../engine/parts/types';
import { usePanels } from '../state/panels';
import { centreOnSelection, useStore } from '../state/store';
import { Icon, type IconName } from './Icon';
import { materials, rodOf } from './materials';
import './menu.css';

/**
 * The menu of a thing: all that can be done to it at once, without a way to the panel. It opens with a right click
 * on the thing or on its name in the list, or with the dots at the end of the quick bar.
 */
interface MenuPlace {
  at: { x: number; y: number } | null;
  /** Opens it beside the pointer, for a thing or for the drawing itself. */
  open: (e: Place, id: string | null) => void;
  close: () => void;
}
export const useMenu = create<MenuPlace>()((set) => ({
  at: null,
  open: (e, id) => {
    const { selection, design, select, draft } = useStore.getState();
    if (draft) return;
    const own = design.groups.find((g) => id !== null && g.members.includes(id) && selection.includes(g.id));
    // One of several that are selected means all of them.
    if (id === null || !(selection.includes(id) || own)) select(id);
    set({ at: { x: e.clientX, y: e.clientY } });
  },
  close: () => set({ at: null }),
}));
type Place = { clientX: number; clientY: number; preventDefault?: () => void };
export const openMenu = (e: Place, id: string | null) => {
  // The browser has a menu of its own.
  e.preventDefault?.();
  useMenu.getState().open(e, id);
};
/** A right click in a drawing: it puts a tool away first, and opens the menu when none is in the hand. */
export const rightClick = (e: Place, id: string | null) => {
  const { tool, set } = useStore.getState();
  if (tool === 'select') openMenu(e, id);
  else set({ tool: 'select', first: null, notice: null });
};

type Item =
  | { label: string; icon?: IconName; keys?: string; run: () => void }
  | { label: string; on: boolean; run: () => void }
  | {
      label: string;
      value: string;
      options: { value: string; label: string }[];
      choose: (v: string) => void;
    };

/** A list of values of any kind, as the text that a list on the page holds. */
function choice<T extends string | number>(
  label: string,
  value: T,
  options: { value: T; label: string }[],
  to: (value: T) => void,
): Item {
  return {
    label,
    value: String(value),
    options: options.map((o) => ({ value: String(o.value), label: o.label })),
    choose: (v) => {
      const found = options.find((o) => String(o.value) === v);
      if (found) to(found.value);
    },
  };
}

function ofPart(design: Design, part: Part): Item[] {
  const { edit, select } = useStore.getState();
  const change = (patch: Partial<Part>) => edit(updatePart(design, part.id, patch, true), [part.id]);
  const home: Item = {
    ...{ label: `Go to ${nameOf(design, part.arborId)}`, icon: 'arbor' },
    run: () => select(part.arborId),
  };
  if (isGear(part)) {
    const { modules } = KITS[design.kind];
    const all = modules.includes(part.module) ? modules : [...modules, part.module].sort((a, b) => a - b);
    return [
      choice(
        'Module',
        part.module,
        all.map((m) => ({ value: m, label: `${m} mm` })),
        (module) => change({ module }),
      ),
      choice('Material', part.material, materials, (material) => change({ material })),
      {
        ...{ label: 'Runs loose on its arbor', on: part.loose === true },
        run: () => change({ loose: part.loose !== true }),
      },
      home,
    ];
  }
  const apply = (to: Change<Part>) =>
    edit(typeof to === 'function' ? to(design) : updatePart(design, part.id, to), [part.id]);
  const own = (specOf(part).fields?.(part, design) ?? []).flatMap((f): Item[] => {
    if (f.type === 'choice') return [choice(f.label, f.value, f.options, (v) => apply(f.to(v)))];
    if (f.type === 'check') return [{ label: f.label, on: f.value, run: () => apply(f.to(!f.value)) }];
    return f.type === 'act' ? [{ label: f.label, run: () => apply(f.to()) }] : [];
  });
  return [...own.slice(0, 6), home];
}

function ofArbor(design: Design, arbor: Arbor): Item[] {
  const { edit, set } = useStore.getState();
  const change = (patch: Partial<Arbor>) => edit(updateArbor(design, arbor.id, patch), [arbor.id]);
  const rod = rodOf(arbor, design.kind);
  const { lying } = arbor;
  const more: Item[] = lying
    ? [
        {
          ...{ label: 'Turn it by 90°', icon: 'left' },
          run: () => change({ lying: { ...lying, angle: (lying.angle + 90) % 360 } }),
        },
      ]
    : [];
  return [
    {
      ...{ label: 'Put another part on it…', icon: 'plus' },
      run: () => {
        set({ selection: [arbor.id] });
        usePanels.getState().set({ sheet: 'library' });
      },
    },
    choice('Material', rod.value, rod.options, (material) => change({ material })),
    {
      ...{ label: lying ? 'Stand it up' : 'Lay it flat', icon: 'arbor' },
      run: () => edit(layArbor(design, arbor.id, !lying), [arbor.id]),
    },
    ...more,
  ];
}

function ofPlate(design: Design, plate: Plate): Item[] {
  const { edit } = useStore.getState();
  const kinds = (['plates', 'frame'] as const).map((value) => ({ value, label: BUILT[plate.role][value] }));
  const built = choice('Built as', isOpen(plate) ? 'frame' : 'plates', kinds, (as) =>
    edit(opened(design, plate.id, as === 'frame'), [plate.id]),
  );
  return [
    built,
    choice('Material', plate.material, materials, (material) =>
      edit(updatePlate(design, plate.id, { material }), [plate.id]),
    ),
  ];
}

function ofBase(design: Design, base: Base): Item[] {
  const { edit } = useStore.getState();
  const { width: _width, depth: _depth, air: _air, ...usual } = base;
  return [
    choice('Material', base.material, materials, (material) =>
      edit(updateBase(design, { material }), [BASE]),
    ),
    {
      ...{ label: 'As large as the machine needs', icon: 'base' },
      run: () => edit({ ...design, base: usual }, [BASE]),
    },
  ];
}

function ofCase(design: Design, around: Case): Item[] {
  const { edit } = useStore.getState();
  const styles = [
    { value: 'pocket' as const, label: 'The pocket' },
    { value: 'wrist' as const, label: 'The wrist' },
  ];
  return [
    choice('Made for', around.style, styles, (style) => edit(caseAs(design, style), [CASE])),
    choice('Material', around.material, materials, (material) =>
      edit(updateCase(design, { material }), [CASE]),
    ),
  ];
}

/** Whether things are all hidden or locked, and the design where they are not, or where they are. */
export function flagOf(design: Design, ids: string[], list: 'hidden' | 'locked') {
  const members = ids.flatMap((id) => design.groups.find((g) => g.id === id)?.members ?? [id]);
  const on = members.every((m) => design[list].includes(m));
  const others = design[list].filter((m) => !members.includes(m));
  return { on, flipped: (): Design => ({ ...design, [list]: on ? others : [...others, ...members] }) };
}

/** What can be done to what is selected, or to the drawing when nothing is. In groups, the nearest first. */
export function itemsFor(): Item[][] {
  const s = useStore.getState();
  const { design, selection, edit, set, pick } = s;
  const [id] = selection;
  if (id === undefined)
    return [
      [
        { label: 'Add a gear', icon: 'spur', keys: 'G', run: () => pick('gear', 'spur') },
        { label: 'Add an arbor', icon: 'arbor', keys: 'A', run: () => pick('arbor') },
        {
          ...{ label: 'Add another part…', icon: 'plus' },
          run: () => usePanels.getState().set({ sheet: 'library' }),
        },
      ],
      [
        {
          ...{ label: 'Fit the drawing to the window', icon: 'enlarge', keys: 'F' },
          run: () => set({ fitted: s.fitted + 1 }),
        },
        ...(design.hidden.length > 0
          ? [
              {
                ...{ label: 'Show all that is hidden', icon: 'shown' as const },
                run: () => edit({ ...design, hidden: [] }),
              },
            ]
          : []),
        ...(design.locked.length > 0
          ? [
              {
                ...{ label: 'Unlock everything', icon: 'free' as const },
                run: () => edit({ ...design, locked: [] }),
              },
            ]
          : []),
      ],
      [
        { label: 'Snap', on: s.snap, run: () => set({ snap: !s.snap }) },
        { label: 'Train follows', on: s.follow, run: () => set({ follow: !s.follow }) },
      ],
    ];
  const held = design.groups.filter((g) => selection.includes(g.id));
  const [hidden, locked] = [flagOf(design, selection, 'hidden'), flagOf(design, selection, 'locked')];
  const own = (): Item[] => {
    if (selection.length > 1)
      return [
        {
          ...{ label: 'Group them', icon: 'group', keys: 'Ctrl G' },
          run: () => {
            const made = group(design, selection);
            if (made) edit(made.design, [made.id]);
          },
        },
      ];
    if (held[0])
      return [
        {
          label: 'Take the group apart',
          icon: 'group',
          run: () => edit(ungroup(design, id), held[0]?.members ?? []),
        },
      ];
    const part = design.parts.find((p) => p.id === id);
    const arbor = design.arbors.find((a) => a.id === id);
    const plate = design.plates.find((p) => p.id === id);
    if (part) return ofPart(design, part);
    if (arbor) return ofArbor(design, arbor);
    if (id === BASE && design.base) return ofBase(design, design.base);
    if (id === CASE && design.case) return ofCase(design, design.case);
    return plate ? ofPlate(design, plate) : [];
  };
  return [
    own(),
    [
      {
        ...{ label: 'Centre the view on it', icon: 'centre', keys: 'C' },
        run: () => centreOnSelection(),
      },
      {
        ...{ label: hidden.on ? 'Show' : 'Hide', icon: hidden.on ? 'shown' : 'hidden', keys: 'H' },
        run: () => edit(hidden.flipped()),
      },
      {
        ...{ label: locked.on ? 'Unlock' : 'Lock in place', icon: locked.on ? 'free' : 'locked', keys: 'L' },
        run: () => edit(locked.flipped()),
      },
    ],
    [
      ...(id === BASE || id === CASE
        ? []
        : [
            {
              ...{ label: 'Duplicate', icon: 'copy' as const, keys: 'Ctrl D' },
              run: () => {
                const made = duplicate(design, selection);
                if (made) edit(made.design, made.ids);
              },
            },
          ]),
      { label: 'Delete', icon: 'bin', keys: 'Delete', run: () => edit(remove(design, selection), []) },
    ],
  ];
}

export function Menu() {
  const { at, close } = useMenu();
  // What it says follows from the design and what is selected.
  useStore();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const own = box.current;
    if (!at || !own) return;
    setSize({ w: own.offsetWidth, h: own.offsetHeight });
    own.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    if (!at) return;
    const away = (e: Event) => {
      if (!(e.target instanceof Node && box.current?.contains(e.target))) close();
    };
    const key = (e: KeyboardEvent) => {
      const way = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
      if (e.code === 'Escape') close();
      else if (way !== 0 && !(e.target instanceof HTMLSelectElement)) {
        const all = [...(box.current?.querySelectorAll<HTMLElement>('button, select') ?? [])];
        const now = all.indexOf(document.activeElement as HTMLElement);
        all[now < 0 && way < 0 ? all.length - 1 : (now + way + all.length) % all.length]?.focus();
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', away, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', away, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', close);
    };
  }, [at, close]);
  if (!at) return null;
  const { selection, design } = useStore.getState();
  const [id] = selection;
  const x = Math.max(6, Math.min(at.x, window.innerWidth - size.w - 6));
  const y = Math.max(6, Math.min(at.y, window.innerHeight - size.h - 6));
  const title =
    id === undefined
      ? 'The drawing'
      : selection.length > 1
        ? `${selection.length} things`
        : nameOf(design, id);
  return (
    <div ref={box} role="menu" tabIndex={-1} aria-label={title} className="menu" style={{ left: x, top: y }}>
      <b>{title}</b>
      {itemsFor().map((items) => items.length > 0 && <Items key={items[0]?.label} items={items} />)}
    </div>
  );
}

function Items({ items }: { items: Item[] }) {
  const { close } = useMenu();
  return (
    <section>
      {items.map((i) =>
        'choose' in i ? (
          <label key={i.label}>
            {i.label}
            <select value={i.value} onChange={(e) => i.choose(e.target.value)}>
              {i.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <button
            key={i.label}
            type="button"
            {...('on' in i ? { role: 'menuitemcheckbox', 'aria-checked': i.on } : { role: 'menuitem' })}
            onClick={() => {
              i.run();
              close();
            }}
          >
            {'on' in i ? i.on && <Icon name="check" /> : i.icon && <Icon name={i.icon} />}
            <span>{i.label}</span>
            {'keys' in i && i.keys && <kbd>{i.keys}</kbd>}
          </button>
        ),
      )}
    </section>
  );
}

import type { ReactNode } from 'react';
import { BASE, CASE, type Design, partsOn } from '../engine/design';
import { analyse } from '../state/analysis';
import { usePanels } from '../state/panels';
import { useStore } from '../state/store';
import { History } from './History';
import { Icon } from './Icon';
import { flagOf, openMenu } from './Menu';
import { placeOn, wantsArbor } from './place';

/** What the design is made of, or how it came about. */
export function Tree() {
  const { history, set } = usePanels();
  return (
    <aside className="tree scroll" aria-label={history ? 'History' : 'Parts'}>
      <div className="segments">
        <button type="button" aria-pressed={!history} onClick={() => set({ history: false })}>
          Parts
        </button>
        <button
          type="button"
          aria-pressed={history}
          title="Every step you have made, to go back to any of them"
          onClick={() => set({ history: true })}
        >
          History
        </button>
      </div>
      {history ? <History /> : <Parts />}
    </aside>
  );
}

/** Everything on the drawing by name: the frame, the arbors with what they carry, and the groups. */
function Parts() {
  const { design } = useStore();
  const { plates, arbors, groups, base, case: around } = design;
  return (
    <>
      <Part title="Frame" empty="No plates yet">
        {plates.map((p) => (
          <Row key={p.id} design={design} id={p.id} name={p.name} note={`${p.thickness} mm`} />
        ))}
        {around && [<Row key={CASE} design={design} id={CASE} name={around.name} />]}
        {base && [<Row key={BASE} design={design} id={BASE} name={base.name} />]}
      </Part>
      <Part title="Arbors and gears" empty="No arbors yet">
        {arbors.map((a) => (
          <li key={a.id}>
            <ul>
              <Row design={design} id={a.id} name={a.name} />
              {partsOn(design, a.id)
                .filter((p) => p.arborId === a.id)
                .map((p) => (
                  <Row
                    key={p.id}
                    {...{ design, id: p.id, name: p.name, inside: true }}
                    note={p.kind === 'gear' ? `${p.teeth} t` : undefined}
                  />
                ))}
            </ul>
          </li>
        ))}
      </Part>
      {groups.length > 0 && (
        <Part title="Groups" empty="">
          {groups.map((g) => (
            <Row key={g.id} design={design} id={g.id} name={g.name} note={`${g.members.length}`} />
          ))}
        </Part>
      )}
    </>
  );
}

function Part({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section>
      <h2>{title}</h2>
      {children.length > 0 ? <ul>{children}</ul> : <p className="none">{empty}</p>}
    </section>
  );
}

function Row(props: {
  design: Design;
  id: string;
  name: string;
  note?: string | undefined;
  inside?: boolean;
}) {
  const { design, id, name, note, inside } = props;
  const { selection, hovered, tool, select, set, edit } = useStore();
  const arborId =
    design.parts.find((p) => p.id === id)?.arborId ?? design.arbors.find((a) => a.id === id)?.id;
  const { faults } = analyse(design);
  const [hidden, locked] = [flagOf(design, [id], 'hidden'), flagOf(design, [id], 'locked')];
  return (
    <li
      className={`row ${inside ? 'inside' : ''}`}
      data-id={id}
      data-chosen={selection.includes(id)}
      data-hovered={hovered === id}
      data-fault={faults.has(id)}
      data-hidden={hidden.on}
      onPointerEnter={() => set({ hovered: id })}
      onPointerLeave={() => set({ hovered: null })}
      onContextMenu={(e) => openMenu(e, id)}
    >
      <button
        type="button"
        className="name"
        onClick={(e) => {
          if (arborId && wantsArbor(tool)) placeOn(arborId);
          else select(id, e.shiftKey || e.metaKey || e.ctrlKey);
        }}
      >
        <span>{name}</span>
        {note && <small>{note}</small>}
      </button>
      {!inside && (
        <button
          type="button"
          className="flag"
          data-on={locked.on}
          title={locked.on ? 'Unlock' : 'Lock in place'}
          aria-label={`${locked.on ? 'Unlock' : 'Lock'} ${name}`}
          onClick={() => edit(locked.flipped())}
        >
          <Icon name={locked.on ? 'locked' : 'free'} />
        </button>
      )}
      <button
        type="button"
        className="flag"
        data-on={hidden.on}
        title={hidden.on ? 'Show' : 'Hide'}
        aria-label={`${hidden.on ? 'Show' : 'Hide'} ${name}`}
        onClick={() => edit(hidden.flipped())}
      >
        <Icon name={hidden.on ? 'hidden' : 'shown'} />
      </button>
    </li>
  );
}

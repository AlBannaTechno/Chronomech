import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Design, KITS, type Kind } from '../engine/design';
import { EXAMPLES } from '../engine/examples';
import {
  deleteDesign,
  freeName,
  lasting,
  loadDesigns,
  newId,
  onStorage,
  saveDesign,
  storeCurrent,
} from '../state/designs';
import { chooseFile } from '../state/files';
import { useStore } from '../state/store';
import { Icon, type IconName } from './Icon';
import { Finding } from './Search';
import { Sketch } from './Sketch';

const TEXT: Record<Kind, string> = {
  watch: 'A movement that lies flat, about 30 mm across, with a mainspring and a balance.',
  clock: 'A movement that stands, driven by a weight or a spring, with a pendulum.',
  machine: 'Gears of every type between a motor and its load, from a hand drill to a crane.',
  large: 'Mills, steam engines and tower clocks, metres across, in cast iron, steel and oak.',
};
const ICONS: Record<Kind, IconName> = {
  ...{ watch: 'hands', clock: 'pendulum', machine: 'spur', large: 'sails' },
};
const GROUPS: { kind: Kind; name: string }[] = [
  { kind: 'watch', name: 'Watches' },
  { kind: 'clock', name: 'Clocks' },
  { kind: 'machine', name: 'Gearboxes' },
  { kind: 'large', name: 'Large machines' },
];

/** The first screen: an empty drawing, one's own designs, or an example. */
export function Start() {
  const { design, opened, open, begin, set } = useStore();
  const [designs, setDesigns] = useState(loadDesigns);
  const [deleted, setDeleted] = useState<Design | null>(null);

  // Designs from an earlier visit can arrive a moment after the page.
  useEffect(() => onStorage(() => setDesigns(loadDesigns())), []);

  const discard = (d: Design) => {
    deleteDesign(d.id ?? '');
    setDesigns(loadDesigns());
    setDeleted(d);
    if (d.id !== design.id) return;
    storeCurrent(null);
    set({ opened: false });
  };
  const restore = (d: Design) => {
    saveDesign(d);
    setDesigns(loadDesigns());
    setDeleted(null);
    if (d.id !== design.id) return;
    storeCurrent(d.id ?? null);
    set({ opened: true });
  };
  const copy = (d: Design) => {
    saveDesign({ ...d, id: newId(), name: freeName(d.name) });
    setDesigns(loadDesigns());
  };

  return (
    <section className="start scroll" aria-label="Start">
      <div>
        <header>
          <h1>Chronomech</h1>
          <Finding />
          {opened && (
            <button type="button" className="plain" onClick={() => set({ start: false })}>
              <Icon name="back" /> Back to {design.name}
            </button>
          )}
          <button
            type="button"
            className="plain"
            title="Or drop it anywhere on this page"
            onClick={chooseFile}
          >
            <Icon name="file" /> Open a file
          </button>
        </header>
        <h2>New drawing</h2>
        <ul className="kinds">
          {(Object.keys(KITS) as Kind[]).map((kind) => (
            <li key={kind}>
              <button type="button" onClick={() => begin(kind)}>
                <Icon name={ICONS[kind]} />
                <b>{KITS[kind].label}</b>
                <span>{TEXT[kind]}</span>
              </button>
            </li>
          ))}
        </ul>
        {(designs.length > 0 || deleted) && <h2>Your designs</h2>}
        {designs.length > 0 && (
          <ul className="files">
            {designs.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => open(d)}>
                  <Seen>
                    <Sketch design={d} />
                  </Seen>
                  <b>{d.name}</b>
                  <small>
                    {KITS[d.kind].label}, {d.arbors.length} {d.arbors.length === 1 ? 'arbor' : 'arbors'}
                  </small>
                </button>
                <span className="file-tools">
                  <button
                    type="button"
                    title="Make a copy"
                    aria-label={`Copy ${d.name}`}
                    onClick={() => copy(d)}
                  >
                    <Icon name="copy" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    aria-label={`Delete ${d.name}`}
                    onClick={() => discard(d)}
                  >
                    <Icon name="bin" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {deleted && (
          <p role="status">
            {deleted.name} is deleted.{' '}
            <button type="button" className="link" onClick={() => restore(deleted)}>
              Bring it back
            </button>
          </p>
        )}
        {!lasting() && (
          <p className="none">
            This browser does not allow saving here. Your designs stay until you close or reload the page.
          </p>
        )}
        <h2>Examples to open and change</h2>
        <Gallery open={open} />
      </div>
    </section>
  );
}

/** The examples by kind. They are drawn a few at a time, so that the page is there at once. */
function Gallery({ open }: { open: (design: Design) => void }) {
  const [ready, setReady] = useState(drawn);
  useEffect(() => {
    if (ready >= EXAMPLES.length) return;
    const next = requestAnimationFrame(() => {
      const until = performance.now() + 12;
      let count = ready;
      do void EXAMPLES[count++]?.design;
      while (count < EXAMPLES.length && performance.now() < until);
      drawn = count;
      setReady(count);
    });
    return () => cancelAnimationFrame(next);
  }, [ready]);
  const known = EXAMPLES.slice(0, ready);
  return (
    <div className="examples" aria-busy={ready < EXAMPLES.length}>
      {GROUPS.map(({ kind, name }) => {
        const own = known.filter((e) => e.design.kind === kind);
        return own.length === 0 ? null : (
          <section key={kind} aria-label={name}>
            <h3>{name}</h3>
            <ul className="files">
              {own.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => open(e.design)}>
                    <Seen>
                      <Sketch design={e.design} />
                    </Seen>
                    <b>{e.design.name}</b>
                    <small>{e.text}</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
/** How many examples have been drawn since the page was loaded. */
let drawn = 0;

/** Keeps the place of a sketch, and draws it once it comes near the window. */
function Seen({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState(false);
  const place = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!place.current || seen) return;
    const watch = new IntersectionObserver((all) => all.some((e) => e.isIntersecting) && setSeen(true), {
      rootMargin: '300px',
    });
    watch.observe(place.current);
    return () => watch.disconnect();
  }, [seen]);
  return (
    <span className="sketch" ref={place}>
      {seen && children}
    </span>
  );
}

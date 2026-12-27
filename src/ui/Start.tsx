import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Design, KITS, type Kind } from '../engine/design';
import { EXAMPLES, type Example } from '../engine/examples';
import { prepare, shown } from '../scene/stage';
import {
  copyDesign,
  deleteDesign,
  lasting,
  loadDesigns,
  onStorage,
  restoreDesign,
  storeCurrent,
} from '../state/designs';
import { show } from '../state/files';
import { useFirst } from '../state/first';
import { openExample, playAll, playExample } from '../state/player';
import { useStore } from '../state/store';
import { Blanks } from './Blank';
import { Wishing } from './Helper';
import { Icon } from './Icon';
import { Cogs } from './Loading';
import { Finding } from './Search';
import { Sketch } from './Sketch';

const GROUPS: { kind: Kind; name: string }[] = [
  { kind: 'watch', name: 'Watches' },
  { kind: 'clock', name: 'Clocks' },
  { kind: 'machine', name: 'Gearboxes' },
  { kind: 'large', name: 'Large machines' },
];

/** The first screen: an empty drawing, one's own designs, or an example. */
export function Start() {
  const { design, opened, open: begin, set } = useStore();
  /** What was just clicked. The workspace takes a moment, so this says first that the click has arrived. */
  const [opening, setOpening] = useState<Design | null>(null);
  const start = (d: Design, how: () => void) => {
    if (opening) return;
    setOpening(d);
    void shown().then(how);
  };
  const open = (d: Design) => start(d, () => begin(d));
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
    restoreDesign(d);
    setDesigns(loadDesigns());
    setDeleted(null);
    if (d.id !== design.id) return;
    storeCurrent(d.id ?? null);
    set({ opened: true });
  };
  const copy = (d: Design) => {
    copyDesign(d);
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
              <Icon name="back" /> Go on with {design.name}
            </button>
          )}
          <button
            type="button"
            className="plain"
            title="You can also drop a file, or paste a code, anywhere on this page"
            onClick={() => show('open')}
          >
            <Icon name="file" /> Open a file or a code
          </button>
        </header>
        <section className="hero" aria-label="Start an empty design">
          <h2>Start an empty design</h2>
          <p>Pick what you want to build. You get an empty sheet and all the tools for it.</p>
          <Blanks />
          <Wishing />
        </section>
        {(designs.length > 0 || deleted) && <h2>Your designs</h2>}
        {designs.length > 0 && (
          <ul className="files">
            {designs.map((d) => (
              <li key={d.id}>
                <button type="button" aria-busy={opening === d} onClick={() => open(d)}>
                  <Seen>
                    <Sketch design={d} />
                  </Seen>
                  {opening === d && <Cogs />}
                  <b>{d.name}</b>
                  <small>
                    {KITS[d.kind].label},{' '}
                    {d.arbors.length + d.plates.length === 0
                      ? 'still empty'
                      : `${d.arbors.length} ${d.arbors.length === 1 ? 'arbor' : 'arbors'}`}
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
        <h2>Or look at the first five machines in full 3D</h2>
        <First start={start} />
        <h2>Or open a finished example and change it</h2>
        <div className="gallery-head">
          <p>
            Each one was built from an empty sheet, with the same tools that you have. Press “See it built” to
            watch every click.
          </p>
          <button type="button" className="act" onClick={playAll}>
            <Icon name="play" /> See all of them built
          </button>
        </div>
        <Gallery start={start} opening={opening} />
      </div>
    </section>
  );
}

/** Opens a design in some way, once the click has been seen to arrive. */
type Starting = (d: Design, how: () => void) => void;

const SeeBuilt = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <button type="button" className="see-built" aria-label={`See how it is built: ${name}`} onClick={onClick}>
    <Icon name="play" /> See it built
  </button>
);

/** Pictures of the first five, taken in their own 3D view. */
const PICTURES = import.meta.glob<string>('../first/pictures/*.webp', { eager: true, import: 'default' });

/** The machines that Chronomech began with. They open in the 3D view that was made for them. */
function First({ start }: { start: Starting }) {
  return (
    <ul className="files first-five">
      {EXAMPLES.flatMap((e) =>
        e.first ? (
          <li key={e.id}>
            <button type="button" onClick={() => useFirst.setState({ shown: e.first?.id ?? null })}>
              <span className="sketch">
                <img src={PICTURES[`../first/pictures/${e.first.id}.webp`]} alt="" />
              </span>
              <b>{e.first.name}</b>
              <small>{e.text}</small>
            </button>
            <SeeBuilt name={e.first.name} onClick={() => start(e.design, () => playExample(e))} />
          </li>
        ) : (
          []
        ),
      )}
    </ul>
  );
}

/** The examples by kind. They are drawn a few at a time, so that the page is there at once. */
function Gallery({ start, opening }: { start: Starting; opening: Design | null }) {
  const open = (e: Example) => start(e.design, () => openExample(e));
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
  // With the page complete, the 3D view gets ready for whatever is opened first.
  useEffect(() => {
    if (ready < EXAMPLES.length) return;
    const wait = window.setTimeout(prepare, 250);
    return () => window.clearTimeout(wait);
  }, [ready]);
  const known = EXAMPLES.slice(0, ready);
  return (
    <div className="examples" aria-busy={ready < EXAMPLES.length}>
      {GROUPS.map(({ kind, name }) => {
        const own = known.filter((e) => !e.first && e.design.kind === kind);
        return own.length === 0 ? null : (
          <section key={kind} aria-label={name}>
            <h3>{name}</h3>
            <ul className="files">
              {own.map((e) => (
                <li key={e.id}>
                  <button type="button" aria-busy={opening === e.design} onClick={() => open(e)}>
                    <Seen>
                      <Sketch design={e.design} />
                    </Seen>
                    {opening === e.design && <Cogs />}
                    <b>{e.design.name}</b>
                    <small>{e.text}</small>
                  </button>
                  <SeeBuilt name={e.design.name} onClick={() => start(e.design, () => playExample(e))} />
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

import { type CSSProperties, lazy, Suspense, useEffect, useSyncExternalStore } from 'react';
import { duplicate, group, moveBy, movedBy, remove } from '../engine/compose';
import { KITS } from '../engine/design';
import { sized, slid } from '../engine/handles';
import { wakeSound } from '../scene/sound';
import { analyse } from '../state/analysis';
import { connect, lasting, onStorage } from '../state/designs';
import { show, useFiles } from '../state/files';
import { useFirst } from '../state/first';
import { type Sizes, usePanels } from '../state/panels';
import { play } from '../state/player';
import { useReadings } from '../state/readings';
import { useShared } from '../state/share';
import { openShow, showable, useShow } from '../state/show';
import { simulation } from '../state/simulation';
import { centreOnSelection, PACES, type Tool, useStore, type ViewName } from '../state/store';
import { First, NewDesign } from './Blank';
import { VIEWS } from './commands';
import { Files } from './Export';
import { TextField } from './Fields';
import { Finder } from './Finder';
import { duration, paceName } from './format';
import { Graphs } from './Graphs';
import { useWished, Wished } from './Helper';
import { Note } from './Hint';
import { Icon } from './Icon';
import { Library } from './Library';
import { Cogs } from './Loading';
import { flagOf, Menu } from './Menu';
import { Model } from './Model';
import { goHome, stepOut, useBrowserBack } from './navigate';
import { Plan } from './Plan';
import { onPlayerKey, Player } from './Player';
import { Properties } from './Properties';
import { Ribbon } from './Ribbon';
import { Finding, Search } from './Search';
import { Section } from './Section';
import { Side, useFolded } from './Side';
import { Splitter } from './Splitter';
import { Start } from './Start';
import { Table } from './Table';
import { Tour } from './Tour';
import { Tree } from './Tree';
import { useViewer, Viewer } from './Viewer';

const KEYS: Record<string, Tool> = {
  ...{ KeyV: 'select', KeyM: 'measure', KeyP: 'plate', KeyB: 'bridge', KeyA: 'arbor', KeyG: 'gear' },
};
const NUDGE: Record<string, [number, number]> = {
  ...{ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] },
};

/** The first five machines have a view of their own, which is only loaded when one of them is opened. */
const FirstShow = lazy(() => import('../first/ui/Show'));
/** So has any design, once it is put on show. */
const Show = lazy(() => import('../show/Show'));

function onKey(e: KeyboardEvent) {
  // They have their own keys.
  if (useFirst.getState().shown || useShow.getState().on) return;
  const s = useStore.getState();
  const { design, selection, start, set, edit } = s;
  const target = e.target instanceof Element ? e.target : null;
  const command = e.metaKey || e.ctrlKey;
  const panels = usePanels.getState();
  const free = !target?.closest('select, input') && useFiles.getState().window === null;
  if ((command && e.code === 'KeyK') || (start && e.key === '/' && free && !panels.sheet)) {
    e.preventDefault();
    panels.set({ sheet: panels.sheet === 'search' ? null : 'search' });
    return;
  }
  if (start) return;
  if (s.playing) {
    if (!command && free && onPlayerKey(e)) e.preventDefault();
    return;
  }
  // What lies over the drawing takes the keys, so that nothing below it changes unseen.
  if (panels.sheet) {
    if (e.code === 'Escape') panels.set({ sheet: null });
    return;
  }
  // In a number that is not being typed, undo means the drawing.
  const settled = target?.matches('[data-typing="false"]') && command && e.code === 'KeyZ';
  if (target?.closest('select, input') && !settled) return;
  const nudge = NUDGE[e.code];
  if (e.code === 'Escape') {
    if (s.draft) set({ draft: null });
    else stepOut();
  } else if (e.key === '/' && !command) panels.set({ sheet: 'search' });
  else if (command && e.code === 'KeyZ') (e.shiftKey ? s.redo : s.undo)();
  else if (command && e.code === 'KeyA')
    set({ selection: [...design.arbors, ...design.plates].map((p) => p.id), tool: 'select' });
  else if (command && e.code === 'KeyD') {
    const made = duplicate(design, selection);
    if (made) edit(made.design, made.ids);
  } else if (command && e.code === 'KeyG') {
    const made = group(design, selection);
    if (made) edit(made.design, [made.id]);
  } else if (command) return;
  else if (e.code === 'Backspace' || e.code === 'Delete') {
    if (selection.length > 0) edit(remove(design, selection), []);
  } else if (nudge && selection.length > 0) {
    const by = KITS[design.kind].grid * (e.shiftKey ? 1 : 0.1);
    const side = s.flipped ? -1 : 1;
    const step: [number, number] = [nudge[0] * by * side, nudge[1] * by];
    const along = selection.length === 1 ? slid(design, selection[0] as string, step, s.follow) : null;
    edit(along ?? moveBy(design, movedBy(design, selection, s.follow), ...step), selection);
  } else if (e.code === 'KeyF') set({ fitted: s.fitted + 1 });
  else if (e.code === 'KeyC' && selection.length > 0) centreOnSelection();
  else if ((e.code === 'KeyH' || e.code === 'KeyL') && selection.length > 0)
    edit(flagOf(design, selection, e.code === 'KeyH' ? 'hidden' : 'locked').flipped());
  else if (['+', '=', '-', '_'].includes(e.key) && selection.length === 1) {
    const by = '-_'.includes(e.key) ? -1 : 1;
    edit(sized(design, selection[0] as string, by), selection);
  } else if (KEYS[e.code]) s.pick(KEYS[e.code] as Tool);
  else return;
  e.preventDefault();
}

export function App() {
  useBrowserBack();
  const { start, view, set } = useStore();
  const { sheet, finder, graphs, sizes } = usePanels();
  const wished = useWished();
  const away = useFolded();
  // What was just made is told beside it.
  useEffect(() => {
    if (wished) usePanels.getState().fold('properties', false);
  }, [wished]);
  useEffect(() => {
    void connect();
    return simulation.start();
  }, []);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const covered = useFiles((s) => s.window !== null || s.shown !== null);
  const viewer = useViewer();
  const first = useFirst((s) => s.shown !== null);
  const show = useShow((s) => s.on);

  if (first || show)
    return (
      <Suspense
        fallback={
          <div className="loading whole" role="status">
            <Cogs />
            <p>Setting up the model…</p>
          </div>
        }
      >
        {first ? <FirstShow /> : <Show />}
      </Suspense>
    );
  if (start)
    return (
      <>
        <Start />
        {sheet === 'search' && <Search />}
        <Files />
      </>
    );
  if (viewer)
    return (
      <>
        <Viewer covered={covered} />
        <Player />
        <Files />
      </>
    );
  const enlarge = (to: ViewName) => (
    <button
      type="button"
      className="enlarge"
      title={view === 'all' ? 'Fill the window with this view' : 'Back to all views'}
      onClick={() => set({ view: view === 'all' ? to : 'all' })}
    >
      {view === 'all' ? <Icon name="enlarge" /> : <Icon name="back" />}
      <span>{view === 'all' ? '' : 'All views'}</span>
    </button>
  );
  return (
    <>
      <main
        data-graphs={graphs}
        data-tree={away.tree ? 'away' : undefined}
        data-properties={away.properties ? 'away' : undefined}
        inert={covered}
        style={shares(sizes)}
      >
        <Header />
        <Ribbon />
        <Side name="tree" away={away.tree}>
          <Tree />
        </Side>
        <div className="views" data-view={view} style={shares(sizes)}>
          <div className="plan-place">
            <Plan>{<Sheet />}</Plan>
            <First />
            {enlarge('plan')}
          </div>
          <div className="model-place">
            <Model />
            {enlarge('model')}
          </div>
          <div className="section-place">
            <Section />
            {enlarge('section')}
          </div>
          {view === 'all' && <Splitter edge="plan" label="Width of the plan" />}
          {view === 'all' && <Splitter edge="section" label="Height of the section" />}
          {view === 'table' && <Table />}
        </div>
        {graphs && <Graphs />}
        {graphs && <Splitter edge="graphs" label="Height of the graphs" />}
        <Side name="properties" away={away.properties}>
          {finder ? <Finder /> : wished ? <Wished /> : <Properties />}
        </Side>
        {sheet === 'library' && <Library />}
        {sheet === 'search' && <Search />}
        {sheet === 'new' && <NewDesign />}
        <Tour />
        <Note />
        <Menu />
      </main>
      <Player />
      <Files />
    </>
  );
}

/** How the drawings share the window, for the style sheet. What nobody has set follows from the window. */
const shares = (sizes: Sizes) =>
  Object.fromEntries(Object.entries(sizes).map(([edge, share]) => [`--${edge}`, share])) as CSSProperties;

function Header() {
  const { design, past, future, playing, view, set, edit, undo, redo } = useStore();
  const saved = useSyncExternalStore(onStorage, lasting);
  const shared = useShared((s) => s.design === design);
  const untouched = past.length + future.length + design.plates.length + design.arbors.length === 0;
  return (
    <header className="bar">
      <button type="button" className="plain" onClick={goHome}>
        <Icon name="back" /> Home
      </button>
      <button
        type="button"
        className="plain"
        title="Start an empty design"
        aria-label="New"
        onClick={() => usePanels.getState().set({ sheet: 'new' })}
      >
        <Icon name="plus" /> New
      </button>
      <button type="button" className="plain" title="Save, open, print, export" onClick={() => show('files')}>
        <Icon name="file" /> File
      </button>
      <TextField
        label="Name of the design"
        value={design.name}
        onChange={(name) => edit({ ...design, name })}
      />
      <small className="saved">
        {!design.id
          ? shared
            ? 'From a link'
            : 'Example'
          : !saved
            ? 'Not saved: this page cannot keep it'
            : untouched
              ? ''
              : 'Saved'}
      </small>
      <button
        type="button"
        className="round"
        disabled={past.length === 0}
        title="Undo (Ctrl or Cmd Z)"
        aria-label="Undo"
        onClick={undo}
      >
        <Icon name="undo" />
      </button>
      <button
        type="button"
        className="round"
        disabled={future.length === 0}
        title="Redo (Shift Ctrl or Cmd Z)"
        aria-label="Redo"
        onClick={redo}
      >
        <Icon name="redo" />
      </button>
      <button
        type="button"
        className="round"
        disabled={playing || past.length + future.length === 0}
        title="Play how it was built, from the empty sheet on"
        aria-label="Play how it was built"
        onClick={() => play()}
      >
        <Icon name="film" />
      </button>
      <Finding />
      <div className="segments views-tabs">
        {VIEWS.map((v) => (
          <button type="button" key={v.id} aria-pressed={view === v.id} onClick={() => set({ view: v.id })}>
            {v.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="main full"
        disabled={playing || !showable(design)}
        title="See this design in the whole window, and run it there"
        onClick={openShow}
      >
        <Icon name="cube" /> Full 3D
      </button>
      <Run />
    </header>
  );
}

function Run() {
  const { design, running, pace, sound, set } = useStore();
  const { train } = analyse(design);
  const motor = design.parts.some((p) => p.kind === 'motor');
  const paces = motor ? PACES.motor : PACES.clock;
  const clock = useReadings((r) => r.clock);
  const { graphs, set: open } = usePanels();
  return (
    <div className="run">
      <button
        type="button"
        className="round"
        aria-pressed={graphs}
        title="Graphs of speed and torque"
        aria-label="Graphs"
        onClick={() => open({ graphs: !graphs })}
      >
        <Icon name="graph" />
      </button>
      {clock && (
        <button
          type="button"
          className="plain"
          aria-label="Wind"
          title={`Wind it up. It runs for another ${duration(clock.remaining)}`}
          onClick={() => simulation.wind()}
        >
          <Icon name="wind" /> <span>Wind</span>
        </button>
      )}
      {clock && (
        <button
          type="button"
          className="round"
          aria-pressed={sound}
          title="Sound"
          aria-label="Sound"
          onClick={() => {
            // A browser only allows sound that begins with a click.
            if (!sound) wakeSound();
            set({ sound: !sound });
          }}
        >
          <Icon name="sound" />
        </button>
      )}
      <select aria-label="Speed" value={pace} onChange={(e) => set({ pace: Number(e.target.value) })}>
        {paces.map((p) => (
          <option key={p} value={p}>
            {paceName(p)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="main"
        data-tour="run"
        disabled={!running && (!train.root || train.conflicts.length > 0)}
        title={
          train.conflicts.length > 0
            ? 'The train locks. See the check on the right.'
            : !train.root && train.adrift.size > 0
              ? 'Nothing holds the parts yet. See the note on the drawing.'
              : undefined
        }
        onClick={() => set({ running: !running })}
      >
        <Icon name={running ? 'pause' : 'play'} /> {running ? 'Stop' : 'Run'}
      </button>
    </div>
  );
}

/** Settings of the plan itself. */
function Sheet() {
  const { design, flipped, cover, set } = useStore();
  const sides = {
    watch: ['Bridge side', 'Dial side'],
    clock: ['Front', 'Back'],
    machine: ['From above', 'From below'],
    large: ['From above', 'From below'],
  }[design.kind];
  return (
    <div className="pane-tools">
      <button type="button" aria-pressed={!flipped} onClick={() => set({ flipped: false })}>
        {sides[0]}
      </button>
      <button type="button" aria-pressed={flipped} onClick={() => set({ flipped: true })}>
        {sides[1]}
      </button>
      <label>
        <span>Frame</span>
        <select value={cover} onChange={(e) => set({ cover: e.target.value as typeof cover })}>
          <option value="solid">Solid</option>
          <option value="clear">See-through</option>
          <option value="hidden">Hidden</option>
        </select>
      </label>
    </div>
  );
}

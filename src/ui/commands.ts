import { buildAs, heldBy, noFace, opened, seatAs, seatOf } from '../engine/build';
import { duplicate, faceAs, group, remove, updatePlate } from '../engine/compose';
import { isMachine } from '../engine/design';
import { mainPlate } from '../engine/frame';
import { sized } from '../engine/handles';
import { isOpen } from '../engine/openframe';
import { analyse } from '../state/analysis';
import { show } from '../state/files';
import { usePanels } from '../state/panels';
import { play } from '../state/player';
import { copyLink, base as homeLink } from '../state/share';
import { centreOnSelection, useStore, type ViewName } from '../state/store';
import type { IconName } from './Icon';
import { flagOf } from './Menu';
import { goHome } from './navigate';
import type { Findable } from './searching';

export const VIEWS: { id: ViewName; label: string }[] = [
  { id: 'all', label: 'All views' },
  { id: 'plan', label: 'Plan' },
  { id: 'section', label: 'Section' },
  { id: 'model', label: '3D' },
  { id: 'table', label: 'Table' },
];

/** Something the app can do, by name. The search finds everything in this list. */
export interface Command extends Findable {
  icon: IconName;
  /** What it is good for. Commands that have this stand in the list of all tools. */
  text?: string;
  /** Keys that do the same. */
  keys?: string;
  run: () => void;
}

export function commands(): Command[] {
  const s = useStore.getState();
  const panels = usePanels.getState();
  const { design, selection, running, flipped, view, set, edit } = s;
  const base = mainPlate(design);
  const { train } = analyse(design);
  const list: (Command | false)[] = [
    train.root !== null &&
      train.conflicts.length === 0 && {
        ...{ label: running ? 'Stop' : 'Run', icon: running ? 'pause' : 'play' },
        text: 'Sets everything in motion, in the drawings and in 3D',
        ...{ words: 'start play turn go simulate pause', run: () => set({ running: !running }) },
      },
    s.past.length > 0 && {
      ...{ label: 'Undo', icon: 'undo', keys: 'Ctrl Z', words: 'back revert', run: s.undo },
    },
    s.future.length > 0 && { label: 'Redo', icon: 'redo', keys: 'Shift Ctrl Z', run: s.redo },
    {
      ...{ label: 'History', icon: 'undo', words: 'versions steps back earlier undo list changes log' },
      text: 'Every step you have made in this design, to go back to any of them',
      run: () => panels.set({ history: true }),
    },
    s.past.length + s.future.length > 0 && {
      ...{
        label: 'Play how it was built',
        icon: 'play',
        words: 'replay history steps film watch show learn',
      },
      text: 'Every step of this design from the empty sheet on, with a hand that shows each click',
      run: () => play(),
    },
    {
      ...{ label: 'Drawing sheet', icon: 'file', keys: 'Ctrl P', words: 'pdf print paper a4 a3 engineering' },
      text: 'A page with all views, sizes and the parts list, to print or to keep as a PDF',
      run: () => show('sheet'),
    },
    {
      ...{ label: homeLink() === null ? 'Share: copy a code' : 'Share: copy a link', icon: 'copy' },
      words: 'send friend url address link code publish post',
      text: 'The whole design in one line. Whoever opens it can look at it, run it and change a copy',
      run: () => void copyLink(design),
    },
    {
      ...{ label: 'Make a video', icon: 'play', words: 'share film movie record mp4 clip animation gif' },
      text: 'Films the 3D model while it runs, for a chat, a post or a talk',
      run: () => show('video'),
    },
    {
      ...{ label: 'Files: open, save, export', icon: 'file', keys: 'Ctrl E' },
      ...{ words: 'dxf stl svg png json download import', run: () => show('files') },
      text: 'Keep a design as a file, or give it to a laser cutter, a 3D printer or another program',
    },
    {
      ...{ label: 'Parts list', icon: 'file', words: 'bom csv spreadsheet table mass' },
      text: 'Everything that has to be made or bought, with its size, material and mass',
      run: () => show('parts'),
    },
    {
      ...{ label: 'Find gears for a ratio', icon: 'finder', words: 'calculate teeth speed reduction train' },
      text: 'Say how fast it goes in and how fast it should come out. It works out the gears and draws them',
      run: () => panels.set({ finder: true }),
    },
    {
      ...{ label: panels.graphs ? 'Close the graphs' : 'Graphs', icon: 'graph' },
      text: 'Speed and torque as curves, while it runs',
      ...{ words: 'chart curve speed torque plot', run: () => panels.set({ graphs: !panels.graphs }) },
    },
    {
      ...{
        label: 'More room for the drawings',
        icon: 'fold',
        words: 'hide close minimize collapse panels side',
      },
      text: 'Puts the panels on the left and right away. The strips that stay bring them back',
      run: () => {
        for (const side of ['tree', 'properties'] as const) panels.fold(side, true);
      },
    },
    ...VIEWS.map(
      (v): Command => ({
        ...{ label: v.id === 'all' ? v.label : `${v.label} view`, icon: 'enlarge', words: 'show window' },
        run: () => set({ view: v.id }),
      }),
    ),
    {
      ...{ label: 'Fit the drawing to the window', icon: 'enlarge', keys: 'F', words: 'zoom whole all' },
      run: () => set({ fitted: s.fitted + 1 }),
    },
    selection.length > 0 && {
      ...{
        label: 'Centre the 3D view on the selection',
        icon: 'centre',
        keys: 'C',
        words: 'middle focus look',
      },
      run: () => {
        if (view !== 'all') set({ view: 'model' });
        centreOnSelection();
      },
    },
    {
      ...{ label: 'Turn the plan over', icon: 'mirrorX', words: 'flip dial side back below other side' },
      run: () => set({ flipped: !flipped }),
    },
    {
      ...{ label: 'Select everything', icon: 'group', keys: 'Ctrl A' },
      run: () => set({ selection: [...design.arbors, ...design.plates].map((p) => p.id), tool: 'select' }),
    },
    {
      ...{ label: s.cut !== null ? 'Close the 3D view again' : 'Cut the 3D view open', icon: 'cut' },
      text: 'Slices the model, so that you see what is inside',
      ...{
        words: 'section inside slice half clip',
        run: () => set({ cut: s.cut === null ? 0.5 : null, view: view === 'all' ? view : 'model' }),
      },
    },
    ...(['frame', 'plates'] as const).map(
      (held) =>
        base !== undefined &&
        heldBy(design) !== held && {
          ...{ label: held === 'frame' ? 'Build it with an open frame' : 'Build it with plates' },
          ...{ icon: held === 'frame' ? ('frame' as const) : ('rect' as const) },
          text:
            held === 'frame'
              ? 'Turns every plate into bars, so that all wheels are seen. Nothing moves'
              : 'Turns every open frame into a solid plate. Nothing moves',
          words: 'skeleton bars open plate frame switch change see through view',
          run: () => edit(buildAs(design, held), []),
        },
    ),
    ...(['behind', 'over'] as const).map(
      (face) =>
        base !== undefined &&
        design.kind === 'watch' &&
        (design.face ?? 'behind') !== face && {
          ...{ label: face === 'over' ? 'Put the dial over the wheels' : 'Put the dial behind the plate' },
          ...{ icon: 'hands' as const, words: 'face hands side front back turn over skeleton swap' },
          text:
            face === 'over'
              ? 'The wheels are then seen through or beside the dial'
              : 'The usual place, with the wheels on the back',
          run: () => {
            const why = noFace(design);
            if (why) set({ notice: why });
            else edit(faceAs(design, face), []);
          },
        },
    ),
    ...design.plates.flatMap((p) =>
      p.role === 'dial'
        ? [
            {
              ...{ label: isOpen(p) ? 'Close the dial' : 'Open the dial to a ring' },
              ...{ icon: 'hands' as const, words: 'face skeleton see through ring open closed disc' },
              run: () => edit(opened(design, p.id, !isOpen(p)), [p.id]),
            },
          ]
        : [],
    ),
    ...(['flat', 'upright', 'base'] as const).map(
      (seat) =>
        base !== undefined &&
        seatOf(design) !== seat && {
          ...{ label: { flat: 'Lay it flat', upright: 'Stand it up', base: 'Stand it on a base' }[seat] },
          ...{ icon: 'base' as const, words: 'pose upright standing lying flat stand foot legs display' },
          run: () => edit(seatAs(design, seat), []),
        },
    ),
    base !== undefined &&
      isMachine(design) &&
      !base.open && {
        ...{ label: base.walls ? 'Take the housing off' : 'Put a housing around it', icon: 'plate' },
        text: 'Walls around the main plate, as a gearbox has them',
        words: 'walls box case gearbox cover frame',
        run: () => edit(updatePlate(design, base.id, { walls: !base.walls }), [base.id]),
      },
    selection.length > 0 && {
      ...{ label: 'Hide or show what is selected', icon: 'hidden', keys: 'H', words: 'invisible see away' },
      run: () => edit(flagOf(design, selection, 'hidden').flipped()),
    },
    selection.length > 0 && {
      ...{ label: 'Lock or unlock what is selected', icon: 'locked', keys: 'L', words: 'fix pin hold still' },
      run: () => edit(flagOf(design, selection, 'locked').flipped()),
    },
    selection.length === 1 && {
      ...{ label: 'One tooth more, or one size larger', icon: 'plus', keys: '+', words: 'bigger grow scale' },
      run: () => edit(sized(design, selection[0] as string, 1), selection),
    },
    selection.length === 1 && {
      ...{ label: 'One tooth less, or one size smaller', icon: 'spur', keys: '−', words: 'shrink scale' },
      run: () => edit(sized(design, selection[0] as string, -1), selection),
    },
    design.hidden.length > 0 && {
      ...{ label: 'Show all that is hidden', icon: 'shown', words: 'visible unhide' },
      run: () => edit({ ...design, hidden: [] }),
    },
    selection.length > 0 && {
      ...{ label: 'Duplicate what is selected', icon: 'copy', keys: 'Ctrl D', words: 'copy' },
      run: () => {
        const made = duplicate(design, selection);
        if (made) edit(made.design, made.ids);
      },
    },
    selection.length > 1 && {
      ...{ label: 'Group what is selected', icon: 'group', keys: 'Ctrl G' },
      run: () => {
        const made = group(design, selection);
        if (made) edit(made.design, [made.id]);
      },
    },
    selection.length > 0 && {
      ...{ label: 'Delete what is selected', icon: 'bin', keys: 'Delete', words: 'remove erase' },
      run: () => edit(remove(design, selection), []),
    },
    {
      ...{ label: 'Show me how', icon: 'play', words: 'help tour guide first steps learn tutorial' },
      text: 'Builds a first pair of gears with you, step by step',
      run: () => panels.set({ tour: 0 }),
    },
    {
      ...{ label: 'New empty design', icon: 'plus', words: 'blank start begin create watch clock gearbox' },
      text: 'An empty sheet for a watch, a clock, a gearbox or a large machine',
      run: () => panels.set({ sheet: 'new' }),
    },
    { label: 'Home', icon: 'back', words: 'start new drawing examples open close exit', run: goHome },
  ];
  return list.filter((c) => c !== false);
}

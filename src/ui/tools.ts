import { type Design, GEAR_TYPES, type GearType, type Kind, partsOn, sourceOf } from '../engine/design';
import { mainPlate, solidPlates } from '../engine/frame';
import { analyse } from '../state/analysis';
import type { Tool } from '../state/store';
import type { IconName } from './Icon';

/** Shelves of the parts library, in the order in which a machine is usually designed. */
export const SHELVES = [
  'Edit',
  'Frame',
  'Arbors and gears',
  'Links and couplings',
  'Special motions',
  'Power',
  'Timekeeping',
  'Dial and displays',
  'Output',
] as const;
export type Shelf = (typeof SHELVES)[number];

export interface ToolEntry {
  tool: Tool;
  type?: GearType;
  label: string;
  icon: IconName;
  shelf: Shelf;
  /** What it is for, in one line. */
  text: string;
  /** Other words that people use for it, for the search. */
  words?: string;
  /** Drawings it can be used on. Left out, all of them. */
  kinds?: readonly Kind[];
  /** Drawings where it stands on the toolbar from the start. The others find it in the library. */
  usual?: readonly Kind[];
}

const ALL: readonly Kind[] = ['watch', 'clock', 'machine', 'large'];
const TIMED: readonly Kind[] = ['watch', 'clock'];
const MACHINES: readonly Kind[] = ['machine', 'large'];

const GEARS: Record<GearType, { words: string; usual?: readonly Kind[] }> = {
  spur: { words: 'cog wheel pinion straight teeth cogwheel sprocket', usual: ALL },
  helical: { words: 'cog slanted teeth quiet diagonal', usual: ['machine'] },
  internal: { words: 'ring gear inside annulus internal', usual: ['machine'] },
  bevel: { words: 'cone corner angle right angle mitre crown', usual: MACHINES },
  worm: { words: 'screw spiral snail reduction', usual: ['machine'] },
};

/** Every part there is. The toolbar, the library and the search are all made from this list. */
export const TOOLS: ToolEntry[] = [
  {
    ...{ tool: 'select', label: 'Select', icon: 'select', shelf: 'Edit', usual: ALL },
    ...{ text: 'Select and move (V)', words: 'move drag pointer arrow pick' },
  },
  {
    ...{ tool: 'measure', label: 'Measure', icon: 'measure', shelf: 'Edit', usual: ALL },
    ...{ text: 'Distance between two points (M)', words: 'ruler length distance size' },
  },
  {
    ...{ tool: 'plate', label: 'Round plate', icon: 'plate', shelf: 'Frame', usual: ALL },
    ...{ text: 'The base that everything stands on (P)', words: 'frame base housing disc mainplate' },
  },
  {
    ...{ tool: 'rect', label: 'Square plate', icon: 'rect', shelf: 'Frame' },
    ...{ usual: ['clock', 'machine', 'large'] },
    ...{ text: 'A base with corners', words: 'frame base housing rectangle case cover' },
  },
  {
    ...{ tool: 'bridge', label: 'Bridge', icon: 'bridge', shelf: 'Frame', usual: TIMED },
    ...{ text: 'Holds the upper ends of arbors (B)', words: 'cock support bearing holder arm' },
  },
  {
    ...{ tool: 'arbor', label: 'Arbor', icon: 'arbor', shelf: 'Arbors and gears', usual: ALL },
    ...{ text: 'An axle without anything on it yet (A)', words: 'shaft axle spindle staff rod axis' },
  },
  ...(Object.keys(GEAR_TYPES) as GearType[]).map(
    (type): ToolEntry => ({
      ...{ tool: 'gear', type, label: GEAR_TYPES[type].name, icon: type, shelf: 'Arbors and gears' },
      ...{ text: `${GEAR_TYPES[type].text}. ${GEAR_TYPES[type].use}`, ...GEARS[type] },
    }),
  ),
  {
    ...{ tool: 'planetary', label: 'Planetary', icon: 'planetary', shelf: 'Arbors and gears' },
    ...{ kinds: MACHINES, words: 'epicyclic sun planet carrier reduction' },
    text: 'A large reduction in line with the arbor',
  },
  {
    ...{ tool: 'spring', label: 'Mainspring', icon: 'wind', shelf: 'Power', kinds: TIMED },
    ...{ usual: ['watch'], words: 'barrel coil energy power reserve' },
    text: 'Stores the power, in a barrel that turns with its arbor',
  },
  {
    ...{ tool: 'weight', label: 'Weight', icon: 'weight', shelf: 'Power', kinds: ['clock'] },
    ...{ usual: ['clock'], words: 'drum cord rope gravity power' },
    text: 'Pulls on a cord around a drum',
  },
  {
    ...{ tool: 'motor', label: 'Motor', icon: 'motor', shelf: 'Power', kinds: MACHINES, usual: MACHINES },
    ...{ text: 'Drives the arbor', words: 'electric engine drive power source' },
  },
  {
    ...{ tool: 'escapement', label: 'Escapement', icon: 'balance', shelf: 'Timekeeping' },
    ...{ kinds: TIMED, usual: TIMED, words: 'balance wheel lever pendulum anchor pallet regulator tick' },
    text: 'Lets the train go one tooth at a time, in step with the balance or pendulum',
  },
  {
    ...{ tool: 'hands', label: 'Hands', icon: 'hands', shelf: 'Dial and displays' },
    ...{ kinds: TIMED, usual: TIMED, words: 'dial hour minute face motion work cannon pinion' },
    text: 'Hour and minute hand with the wheels between them, and the dial',
  },
  {
    ...{ tool: 'seconds', label: 'Seconds', icon: 'seconds', shelf: 'Dial and displays' },
    ...{ kinds: TIMED, usual: TIMED, words: 'second hand sweep' },
    text: 'A hand on the arbor that turns once a minute',
  },
  {
    ...{ tool: 'brake', label: 'Load', icon: 'load', shelf: 'Output', kinds: MACHINES, usual: MACHINES },
    ...{ text: 'What the gearbox has to turn', words: 'brake resistance output work torque' },
  },
];

/** What makes one entry different from the others. */
export const keyOf = (t: Pick<ToolEntry, 'tool' | 'type'>) => (t.type ? `${t.tool} ${t.type}` : t.tool);

export const toolsFor = (kind: Kind) => TOOLS.filter((t) => !t.kinds || t.kinds.includes(kind));

/** The tools for a drawing by shelf, without the empty shelves. */
export const shelvesOf = (tools: ToolEntry[]) =>
  SHELVES.map((name) => ({ name, tools: tools.filter((t) => t.shelf === name) })).filter(
    (s) => s.tools.length > 0,
  );

export interface Step {
  name: string;
  text: string;
  done: boolean;
  tool: Tool;
  type?: GearType;
}

/** The order in which a movement comes together, and how far this one is. */
export function stepsOf(design: Design): Step[] {
  const { train, issues, staffs } = analyse(design);
  const has = (kind: string) => design.parts.some((p) => p.kind === kind);
  const source = sourceOf(design);
  const gears = design.parts.filter((p) => p.kind === 'gear').length;
  const reaches = (kind: string) =>
    design.parts.some(
      (p) => p.kind === kind && train.ratio(p.arborId) !== 0 && train.root?.arbor.id !== p.arborId,
    );
  const used = staffs.filter((s) => s.owner !== s.id || partsOn(design, s.id).length > 0);
  const held =
    used.length > 0 && solidPlates(design).length > 1 && !issues.some((i) => i.text.includes('held'));
  const plate: Step = {
    ...{ name: 'Main plate', done: mainPlate(design) !== undefined, tool: 'plate' },
    text:
      design.kind === 'watch'
        ? 'It sets the size of the movement, often 20 to 34 mm across.'
        : 'The base that holds the lower ends of the arbors.',
  };
  const bridges: Step = {
    ...{ name: 'Bridges', done: held, tool: 'bridge' },
    text: 'They hold the upper ends of the arbors. Click the arbors that one bridge should hold.',
  };
  if (design.kind === 'machine' || design.kind === 'large')
    return [
      plate,
      { name: 'Motor', text: 'Click where it stands.', done: has('motor'), tool: 'motor' },
      {
        ...{ name: 'Gears', done: gears > 1 || has('planetary'), tool: 'gear', type: 'spur' },
        text: 'Put a small gear on the motor arbor, then click its edge to add a larger one that meshes.',
      },
      { name: 'Load', text: 'What the last arbor has to turn.', done: reaches('brake'), tool: 'brake' },
      bridges,
    ];
  const watch = design.kind === 'watch';
  return [
    plate,
    {
      ...{
        name: watch ? 'Mainspring' : 'Weight or mainspring',
        done: source !== undefined,
        tool: watch ? 'spring' : 'weight',
      },
      text: 'The power. It turns slowly, a few times a day.',
    },
    {
      ...{ name: 'Going train', done: gears > 3, tool: 'gear', type: 'spur' },
      text: 'A large wheel drives a small pinion, and the next wheel sits on the arbor of that pinion. Three or four such steps are usual.',
    },
    {
      ...{ name: 'Escapement', done: reaches('escapement'), tool: 'escapement' },
      text: `Goes on the last pinion. ${watch ? 'The balance' : 'The pendulum'} then sets the pace of everything.`,
    },
    {
      ...{ name: 'Hands and dial', done: reaches('hand'), tool: 'hands' },
      text: 'They go on the arbor that turns once an hour.',
    },
    bridges,
  ];
}

import { type Design, GEAR_TYPES, type GearType, type Kind, partsOn, sourceOf } from '../engine/design';
import { mainPlate, solidPlates } from '../engine/frame';
import { analyse } from '../state/analysis';
import type { Tool } from '../state/store';
import type { IconName } from './Icon';

export interface ToolButton {
  tool: Tool;
  type?: GearType;
  label: string;
  icon: IconName;
  /** What it is for, in one line. */
  text: string;
  kinds?: Kind[];
}

const TIMED: Kind[] = ['watch', 'clock'];

/** The toolbar, in the order in which a movement is usually designed. */
export const TOOLS: { name: string; tools: ToolButton[] }[] = [
  {
    name: 'Edit',
    tools: [
      { tool: 'select', label: 'Select', icon: 'select', text: 'Select and move (V)' },
      { tool: 'measure', label: 'Measure', icon: 'measure', text: 'Distance between two points (M)' },
    ],
  },
  {
    name: 'Frame',
    tools: [
      {
        tool: 'plate',
        label: 'Round plate',
        icon: 'plate',
        text: 'The base that everything stands on. The next one goes on top, as a cover (P)',
      },
      { tool: 'rect', label: 'Square plate', icon: 'rect', text: 'The same, with corners' },
      { tool: 'bridge', label: 'Bridge', icon: 'bridge', text: 'Holds the upper ends of arbors (B)' },
    ],
  },
  {
    name: 'Arbors and gears',
    tools: [
      {
        tool: 'arbor',
        label: 'Arbor',
        icon: 'arbor',
        text: 'An axle without anything on it yet. On another arbor it stands in line with it (A)',
      },
      ...(Object.keys(GEAR_TYPES) as GearType[]).map(
        (type): ToolButton => ({
          ...{ tool: 'gear', type, label: GEAR_TYPES[type].name, icon: type },
          text: `${GEAR_TYPES[type].text}. ${GEAR_TYPES[type].use}`,
        }),
      ),
      {
        ...{ tool: 'planetary', label: 'Planetary', icon: 'planetary', kinds: ['machine'] },
        text: 'A large reduction in line with the arbor',
      },
    ],
  },
  {
    name: 'Power and output',
    tools: [
      {
        ...{ tool: 'spring', label: 'Mainspring', icon: 'wind', kinds: TIMED },
        text: 'Stores the power, in a barrel that turns with its arbor',
      },
      {
        ...{ tool: 'weight', label: 'Weight', icon: 'weight', kinds: ['clock'] },
        text: 'Pulls on a cord around a drum',
      },
      { tool: 'motor', label: 'Motor', icon: 'motor', kinds: ['machine'], text: 'Drives the arbor' },
      {
        ...{ tool: 'escapement', label: 'Escapement', icon: 'balance', kinds: TIMED },
        text: 'Lets the train go one tooth at a time, in step with the balance or pendulum',
      },
      {
        ...{ tool: 'hands', label: 'Hands', icon: 'hands', kinds: TIMED },
        text: 'Hour and minute hand with the wheels between them, and the dial',
      },
      {
        ...{ tool: 'seconds', label: 'Seconds', icon: 'seconds', kinds: TIMED },
        text: 'A hand on the arbor that turns once a minute',
      },
      {
        tool: 'brake',
        label: 'Load',
        icon: 'load',
        kinds: ['machine'],
        text: 'What the gearbox has to turn',
      },
    ],
  },
];

export const toolsFor = (kind: Kind) =>
  TOOLS.map((g) => ({ ...g, tools: g.tools.filter((t) => !t.kinds || t.kinds.includes(kind)) }));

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
  const bridges: Step =
    design.kind === 'watch'
      ? {
          ...{ name: 'Bridges', done: held, tool: 'bridge' },
          text: 'They hold the upper ends of the arbors. Click the arbors that one bridge should hold.',
        }
      : {
          name: design.kind === 'clock' ? 'Front plate or bridges' : 'Cover or bridges',
          ...{ done: held, tool: 'plate' },
          text: 'A second plate goes over everything and holds the upper ends. A bridge does that for a few arbors.',
        };
  if (design.kind === 'machine')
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

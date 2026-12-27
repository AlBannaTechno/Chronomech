import type { Made } from '../compose';
import type { Arbor, Design, Kind, Part, Point } from '../design';
import type { Disc } from '../frame';
import type { Vec2 } from '../gear';
import type { Advice } from '../join';
import type { Effort, Joint } from '../joint';
import type { Issue } from '../review';
import type { Solid } from '../solids';
import type { Train } from '../train';
import type { InnerTrain, Room } from './inner';
import type { Flat } from './works';

export interface OnArbor {
  id: string;
  name: string;
  arborId: string;
  /** Middle of the part along its arbor. For a standing arbor that is its height. */
  at: number;
}

/** Shelves of the parts library, in the order in which a machine is usually designed. */
export const SHELVES = [
  'Edit',
  'Frame',
  'Arbors and gears',
  'Links and couplings',
  'Special motions',
  'Power',
  'On rails',
  'Timekeeping',
  'Dial and displays',
  'Output',
] as const;
export type Shelf = (typeof SHELVES)[number];

export const TIMED: readonly Kind[] = ['watch', 'clock'];
export const MACHINES: readonly Kind[] = ['machine', 'large'];

/** Entry in the parts library that puts a part on the drawing. */
export interface PartTool {
  label: string;
  /** What it is for, in one line. */
  text: string;
  shelf: Shelf;
  /** Other words that people use for it, for the search. */
  words?: string;
  /** Name of its picture, when that is not the kind of the part. */
  icon?: string;
  /** Kinds of design that show it. Left out, all of them. */
  kinds?: readonly Kind[];
  /** Kinds of design where it stands on the toolbar from the start. The others find it in the library. */
  usual?: readonly Kind[];
  /** For a part between two arbors: what to do after the first click. */
  second?: string;
  /** Stays in the hand, because people put several of it, one after the other. */
  stays?: boolean;
}

/** A change to the part, or to the whole design when more than the part is involved. */
export type Change<P> = Partial<P> | ((design: Design) => Design);

interface FieldBase {
  label: string;
  /** Most people never need it. It goes under "More". */
  deep?: boolean;
}
/** One line in the panel of a part. */
export type Field<P> = FieldBase &
  (
    | {
        type: 'number';
        value: number;
        unit?: string;
        min?: number;
        max?: number;
        step?: number;
        whole?: boolean;
        /** Buttons for one less and one more. */
        buttons?: boolean;
        to: (value: number) => Change<P>;
      }
    | {
        type: 'choice';
        value: string | number;
        options: { value: string | number; label: string }[];
        /** Shown as buttons side by side, for something that is switched while running. */
        switch?: boolean;
        to: (value: string | number) => Change<P>;
      }
    | { type: 'check'; value: boolean; to: (value: boolean) => Change<P> }
    | { type: 'fact'; text: string; bad?: boolean }
    /** A button that does something once. */
    | { type: 'act'; to: () => Change<P> }
  );

/** A plain body of a part: an outline with holes, between two heights. Counted from its arbor, in mm. */
export interface Body {
  outline: Vec2[];
  holes: Vec2[][];
  low: number;
  high: number;
  /** One of many layers of something round, such as a ball. Drawings leave it out. */
  slice?: boolean;
}

/** What is known about the speeds when the efforts of a part are worked out. */
export interface EffortContext {
  design: Design;
  /** Speed of a body when the first source runs without a load, rad/s, with its sign. Zero when undriven. */
  nominal: (body: string) => number;
  /** Way the source on this body has to push so that all sources of the train help each other. */
  way: (body: string) => 1 | -1;
  /** Largest torque the sources can bring to a body, N·m, to scale things that have no size of their own. */
  strength: (body: string) => number;
  /** Something that moves inside a part and goes on when the design changes, by the id of the part. */
  own: <T extends object>(id: string, make: () => T) => T;
  /** Whether a governor holds the speed of the train that a body belongs to. */
  governed: (body: string) => boolean;
}

export interface ReviewContext {
  design: Design;
  train: Train;
  say: (level: Issue['level'], text: string, ...parts: string[]) => void;
}

/** Where a watch stands, for the parts that show it or wind it. */
export interface Now {
  /** Days since the midnight before it was started, as the arbor of the part has counted them. */
  days: number;
  /** Share of the wind that is left in the mainspring or weight. */
  left: number;
  /** How far the crown or the rotor has turned the mainspring since the start, rad. It winds the way it runs. */
  wound: number;
  /** Where the rotor hangs, rad. */
  swing: number;
  /** How far the crown has been turned since the start, rad, and how far it is pulled out, from 0 to 1. */
  stem: number;
  out: number;
  /** What the part itself remembers while it runs. */
  memory?: Memory;
  /** How far its arbor has come since the start, clockwise as it is read, rad. */
  turned?: number;
  design?: Design;
}
/** Hands stand at nine past ten when a design is opened, as every maker shows a watch. */
export const SET_AT = 36540;
export const AT_START: Now = { days: SET_AT / 86400, left: 1, wound: 0, swing: -0.6, stem: 0, out: 0 };

/** What a part remembers while the design runs, such as whether a stopwatch is started. Never saved. */
export type Memory = Readonly<Record<string, number>>;

/** One step of a part that is started, goes off or strikes. */
export interface Moment {
  design: Design;
  /** As in `Now`. */
  days: number;
  turned: number;
  /** Seconds that pass for the person who watches, and how many of the machine go into each. */
  dt: number;
  pace: number;
  /** Makes a sound, if sounds are switched on. */
  sound: (note: Note) => void;
}
/** Which bell, gong or tone sounds, from low to high, and how loud, 0 to 1. */
export interface Note {
  on: 'bell' | 'gong' | 'alarm';
  /** Steps of half a tone from the lowest one. */
  tone: number;
  loud?: number;
}

export interface Act<P> {
  /** As it is when a design is opened. */
  start: (part: P, moment: Moment) => Memory;
  step: (part: P, memory: Memory, moment: Moment) => Memory;
  /** Buttons in its panel. They are pressed while it runs, so they are no change of the design. */
  buttons?: (part: P, memory: Memory) => { key: string; label: string; off?: boolean }[];
  push?: (part: P, memory: Memory, key: string, moment: Moment) => Memory;
  /** The button that a click on the part itself presses. */
  click?: (part: P, memory: Memory) => string | null;
  /** What it shows right now, in words. */
  reads?: (part: P, now: Now) => { label: string; text: string; bad?: boolean }[];
}

/** Everything the engine knows about one kind of part. Sizes in mm, angles in degrees unless noted. */
export interface PartSpec<P> {
  /** Name of the kind, also used for new ones. */
  label: string;
  tool?: PartTool;
  /** Puts a new one on an arbor, with sizes that suit the kind of design. */
  add?: (design: Design, arborId: string) => Made;
  /** Puts a new one between two arbors that were clicked one after the other. */
  join?: (design: Design, arborId: string, otherId: string) => Made;
  /** Why it cannot join these two, or null when it can. */
  refuse?: (design: Design, arborId: string, otherId: string) => string | null;
  /** Fields that hold the ids of further arbors. */
  links?: readonly (keyof P & string)[];
  /** Its arbors stand side by side. Without it, they stand in one line. */
  beside?: boolean;
  /** The part as it has to be for the places that its arbors have now. */
  fit?: (part: P, design: Design) => P;
  /** Finds another place when something new is in its way. Left out, it goes on top of everything. */
  settle?: (part: P, design: Design) => P;
  /** Its place follows from the frame, so it goes along when that changes. */
  follows?: (part: P) => boolean;
  /** Hangs on another part of its arbor, which ends before it. */
  hangs?: (part: P) => boolean;
  /** Left out when its arbor is duplicated. */
  single?: boolean;
  /** Space along the arbor to each side of its middle. */
  halfHeight: (part: P) => number;
  /** Radius around the arbor. */
  reach: (part: P) => number;
  /** Space it needs on one of its arbors, when that is not the whole of it. */
  span?: (part: P, arborId: string) => { low: number; high: number };
  /**
   * Numbers it cannot do without, each with the range that makes sense, to check a file before it is opened.
   * A question mark after the name says that it can be left out.
   */
  numbers: Record<string, readonly [least: number, most: number]>;
  /** The same for fields with a few possible values. */
  choices?: () => Record<string, readonly (string | number)[]>;
  /** Its size in the parts list. */
  size?: (part: P) => string;
  /** Its shape for paper, DXF and STL. Left out, the discs below do. */
  bodies?: (part: P, design: Design) => Body[];
  /** Takes power out of the train. */
  load?: boolean;
  /** Stands outside the plates, on top of everything else, as a motor does. */
  outside?: boolean;
  /** Bodies that do not turn around its arbor, such as the cylinder of an engine. */
  still?: (part: P, arbor: Arbor, design: Design) => Solid[];
  /** What turns, for finding clashes. Left out, one disc. Empty for something that cannot clash. */
  discs?: (part: P, at: Point, design: Design) => Disc[];
  /** Discs on its further arbors, when they lie flat. */
  others?: (part: P) => { arborId: string; at: number; half: number; radius: number }[];
  /** Moment of inertia it adds to its own body, kg·m². */
  inertia?: (part: P, design: Design) => number;
  /** Rules it makes for the speeds, also the ones that are let go for now. */
  joints?: (part: P, design: Design) => Joint[];
  /** Set for something that drives: its strongest torque, N·m, and its speed without a load, rad/s. */
  source?: (part: P) => { torque: number; speed: number };
  /** Torques on the bodies. A source or a load has one. */
  efforts?: (part: P, context: EffortContext) => Effort[];
  /**
   * Angles of what moves inside it, by name, rad. For something that is read from the front they are seen
   * from there.
   */
  motions?: (part: P, now: Now) => Record<string, number>;
  /**
   * Wheels inside of it that find their own place, see `inner.ts`. Those with a lower turn choose first.
   * Null when there is no room for them. They are counted then, but not drawn.
   */
  inner?: { turn: number; train: (part: P, design: Design, room: Room) => InnerTrain | null };
  /** What it does by itself or at the press of a button while the design runs. */
  act?: Act<P>;
  /** The pieces it is made of, when all drawings of it are made from them. */
  flats?: (part: P, design: Design) => Flat[];
  /** Seconds in which its arbor has to go round, to offer the right one when it is on another. */
  every?: number;
  /** Openings in the dial through which it is seen, as read, in mm from the axis of its arbor. */
  windows?: (part: P) => Vec2[][];
  /** What a click does to it while the design runs, such as moving a gear lever. */
  press?: (part: P, design: Design) => Design;
  /** Anything wrong with it that the general checks do not see. */
  review?: (part: P, context: ReviewContext) => void;
  /** A next step that would help it, with a way to take it. */
  advice?: (part: P, design: Design, train: Train) => Advice | null;
  /** Lines of its panel. */
  fields?: (part: P, design: Design) => Field<P>[];
}

export type SpecOf<K extends Part['kind']> = PartSpec<Extract<Part, { kind: K }>>;

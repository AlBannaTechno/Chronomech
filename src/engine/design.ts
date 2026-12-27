import { type ToothSpec, tipRadius } from './gear';
import { linksOf, PARTS, specOf } from './parts';
import type { AlarmPart } from './parts/alarm';
import type { BeltPart } from './parts/belt';
import type { BoilerPart } from './parts/boiler';
import type { BrakePart } from './parts/brake';
import type { CamPart } from './parts/cam';
import type { ChainPart } from './parts/chain';
import type { ChronographPart } from './parts/chronograph';
import type { ClutchPart } from './parts/clutch';
import type { CrankPart } from './parts/crank';
import type { CrownPart } from './parts/crown';
import type { CycloidalPart } from './parts/cycloidal';
import type { DatePart } from './parts/date';
import type { DifferentialPart } from './parts/differential';
import type { EscapementPart } from './parts/escapement';
import type { FlywheelPart } from './parts/flywheel';
import type { FreewheelPart } from './parts/freewheel';
import type { GenevaPart } from './parts/geneva';
import type { GovernorPart } from './parts/governor';
import type { HandPart } from './parts/hand';
import type { HarmonicPart } from './parts/harmonic';
import type { LeverPart } from './parts/lever';
import type { MillstonePart } from './parts/millstone';
import type { MoonPart } from './parts/moon';
import type { MotorPart } from './parts/motor';
import type { PerpetualPart } from './parts/perpetual';
import type { PlanetPart } from './parts/planet';
import { type PlanetaryPart, ringOfPlanetary } from './parts/planetary';
import type { RackPart } from './parts/rack';
import type { RailWheelPart } from './parts/railwheel';
import type { RepeaterPart } from './parts/repeater';
import type { ReservePart } from './parts/reserve';
import type { RodPart } from './parts/rod';
import type { RotorPart } from './parts/rotor';
import type { SailsPart } from './parts/sails';
import type { ShifterPart } from './parts/shifter';
import type { SliderPart } from './parts/slider';
import type { SpringPart } from './parts/spring';
import type { SteamPart } from './parts/steam';
import type { StrikePart } from './parts/strike';
import type { TurbinePart } from './parts/turbine';
import type { OnArbor } from './parts/types';
import type { WagonsPart } from './parts/wagons';
import type { WaterWheelPart } from './parts/waterwheel';
import type { WeightPart } from './parts/weight';

export type {
  BeltPart,
  BoilerPart,
  BrakePart,
  CamPart,
  ChainPart,
  ClutchPart,
  CrankPart,
  CrownPart,
  CycloidalPart,
  DatePart,
  DifferentialPart,
  EscapementPart,
  FlywheelPart,
  FreewheelPart,
  GenevaPart,
  GovernorPart,
  HandPart,
  HarmonicPart,
  LeverPart,
  MillstonePart,
  MoonPart,
  MotorPart,
  OnArbor,
  PlanetaryPart,
  PlanetPart,
  RackPart,
  RailWheelPart,
  ReservePart,
  RodPart,
  RotorPart,
  SailsPart,
  ShifterPart,
  SliderPart,
  SpringPart,
  SteamPart,
  TurbinePart,
  WagonsPart,
  WaterWheelPart,
  WeightPart,
};
export { ringOfPlanetary };

/**
 * A design is what a person draws: plates and bridges, arbors, and the parts on those arbors. All lengths are
 * real millimetres. Heights count from the underside of the main plate, upwards.
 * It is plain data, so it can be saved and undone. Nothing in it says what drives what: that follows from
 * where the gears are.
 */
export interface Design {
  id?: string;
  name: string;
  kind: Kind;
  pose: Pose;
  plates: Plate[];
  arbors: Arbor[];
  parts: Part[];
  groups: Group[];
  /** Plates, arbors and parts that are not shown, or that cannot be moved. */
  hidden: string[];
  locked: string[];
  /** How long it runs each day, hours, to say when something wears out. */
  hoursPerDay?: number;
  /** What it stands on when it stands up. Without one it has two plain legs. */
  base?: Base;
  /**
   * Watches only. Usually the dial and the hands lie behind the main plate, away from the wheels. `over` puts them
   * over the wheels, so that both are seen from the front.
   */
  face?: 'over';
  /** Watches only: what is around the movement. */
  case?: Case;
}

/** A ring of metal that the movement and its dial sit in, with what a pocket or a wrist needs. */
export interface Case {
  name: string;
  style: CaseStyle;
  material: MaterialId;
  /** Metal around the movement, mm. Left out, it follows from the size of the movement. */
  wall?: number;
}
export type CaseStyle = 'pocket' | 'wrist';
/** There is only one, as with the base. */
export const CASE = 'case';

/** A slab with legs up to the main plate. A size that is left out is as large as the design needs. */
export interface Base {
  name: string;
  material: MaterialId;
  thickness: number;
  width?: number;
  depth?: number;
  /** Air between the slab and the lowest thing above it, mm. */
  air?: number;
  /** A round slab. Its width is its diameter then. */
  round?: boolean;
  /** Clocks with a pendulum: a board behind the clock carries it instead of legs. */
  board?: boolean;
}
/** There is only one, so it needs no id of its own. */
export const BASE = 'base';

export type Kind = 'watch' | 'clock' | 'machine' | 'large';
/** Lying on the table like a watch on the bench, or standing like a clock on the wall. */
export type Pose = 'flat' | 'upright';

export interface Point {
  x: number;
  y: number;
}

export type MaterialId =
  | ('brass' | 'steel' | 'bronze' | 'nickel' | 'titanium' | 'polymer' | 'iron' | 'oak')
  | ('carbon' | 'alloy' | 'case' | 'stainless');

export interface Plate extends Point {
  id: string;
  name: string;
  /** A dial is a plate that holds nothing. */
  role: 'plate' | 'bridge' | 'dial';
  shape: PlateShape;
  /** Height of the underside, mm. */
  z: number;
  thickness: number;
  material: MaterialId;
  /** The main plate only: walls around its edge, which make a housing of it. */
  walls?: boolean;
  /**
   * Built as an open frame: bars from one bearing to the next instead of a solid plate. The shape then says how
   * far the bars may reach. An open bridge has slim arms, and an open dial is a ring.
   */
  open?: boolean;
  /** Width of the bars of an open frame, or of the ring of an open dial, mm. Left out, it is the usual one. */
  arm?: number;
  /** Hours of a dial. Left out, a watch has bars of metal and a clock has numerals. */
  marks?: 'roman' | 'bars';
  /** The points that a bridge had before it became a slim arm on a single foot, so that it can go back to them. */
  solid?: Point[];
}

export type PlateShape =
  | { type: 'round'; radius: number }
  | { type: 'rect'; width: number; height: number }
  /** The area around some points, as wide as `radius` on each side. Points count from the plate's own x and y. */
  | { type: 'bridge'; points: Point[]; radius: number };

export interface Arbor extends Point {
  id: string;
  name: string;
  diameter: number;
  /** Set when the arbor lies in the plane of the plates: its direction in degrees, and its height. */
  lying?: { angle: number; z: number };
  /**
   * How it is held. Pivots turn in two plates. A post stands on one. A sleeve rides on another arbor.
   */
  hold: 'pivots' | 'post' | 'sleeve';
  /** The arbor a sleeve rides on. */
  on?: string;
  /** Another arbor that this one stays in line with when gears change size. */
  inLine?: string;
  /** Ends, along the axis. Left out, it reaches from one plate that holds it to the next. */
  from?: number;
  to?: number;
  /** What it is made of. Left out, the usual steel for this kind of design. */
  material?: MaterialId;
}

export type GearType = 'spur' | 'helical' | 'internal' | 'bevel' | 'worm';

export interface GearPart extends OnArbor, ToothSpec {
  kind: 'gear';
  type: GearType;
  /** Face width, mm. The length, for a worm. */
  width: number;
  material: MaterialId;
  /** Spokes cut into the web. Zero leaves it solid. */
  spokes: number;
  /** Helical gears, worms and the rings they run in: angle of the teeth, degrees. Negative is left-handed. */
  helix?: number;
  /** Bevel gears: teeth of the gear it runs with, which sets the cone, and the end that the cone points to. */
  mateTeeth?: number;
  facing?: 1 | -1;
  /** Worms: pitch diameter in modules. */
  worm?: number;
  /** Turns freely on its arbor, until something catches it. */
  loose?: boolean;
}

export type Part =
  | (GearPart | PlanetaryPart | DifferentialPart | ShifterPart | ClutchPart | FreewheelPart | FlywheelPart)
  | (BeltPart | ChainPart | RackPart | SliderPart | CamPart | GenevaPart)
  | (MotorPart | CrankPart | SpringPart | WeightPart | BrakePart | EscapementPart | HandPart)
  | (WaterWheelPart | SailsPart | TurbinePart | SteamPart | MillstonePart)
  | (CrownPart | RotorPart | DatePart | MoonPart | ReservePart)
  | (ChronographPart | AlarmPart | StrikePart | RepeaterPart | PerpetualPart)
  | (PlanetPart | HarmonicPart | CycloidalPart | LeverPart | GovernorPart)
  | (RailWheelPart | RodPart | WagonsPart | BoilerPart);

/** Arbors and plates that move together. */
export interface Group {
  id: string;
  name: string;
  members: string[];
}

export interface Material {
  name: string;
  /** kg/m³ */
  density: number;
  tone: 'steel' | 'titanium' | 'bronze' | 'umber';
}

/** What each of them can bear is in `strong/metals.ts`. */
export const MATERIALS: Record<MaterialId, Material> = {
  brass: { name: 'Brass', density: 8450, tone: 'bronze' },
  steel: { name: 'Hardened steel', density: 7850, tone: 'steel' },
  bronze: { name: 'Bronze', density: 8800, tone: 'umber' },
  nickel: { name: 'Nickel silver', density: 8700, tone: 'titanium' },
  titanium: { name: 'Titanium', density: 4430, tone: 'titanium' },
  polymer: { name: 'Polymer (POM)', density: 1410, tone: 'umber' },
  iron: { name: 'Cast iron', density: 7200, tone: 'steel' },
  oak: { name: 'Oak', density: 720, tone: 'umber' },
  carbon: { name: 'Plain steel (C45)', density: 7850, tone: 'steel' },
  alloy: { name: 'Alloy steel (42CrMo4)', density: 7850, tone: 'steel' },
  case: { name: 'Case-hardened steel', density: 7850, tone: 'steel' },
  stainless: { name: 'Stainless steel', density: 7900, tone: 'steel' },
};

/** Sensible sizes to start from. A watch and a windmill differ by a factor of two hundred. */
export interface Kit {
  label: string;
  /** Width of the empty drawing, mm. */
  extent: number;
  grid: number;
  /** Smallest step for lengths. */
  step: number;
  modules: number[];
  module: number;
  profile: 'involute' | 'watch';
  wheel: number;
  pinion: number;
  arbor: number;
  plate: { radius: number; thickness: number };
  bridge: { thickness: number; radius: number };
  /** Air between parts that pass each other. */
  gap: number;
  /** How much larger the 3D model is made than the real thing, so that small parts get enough detail. */
  detail: number;
  pose: Pose;
}

export const KITS: Record<Kind, Kit> = {
  watch: {
    label: 'Watch',
    extent: 36,
    grid: 0.5,
    step: 0.01,
    modules: [0.06, 0.07, 0.08, 0.09, 0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.16, 0.17, 0.18, 0.2, 0.25, 0.3],
    module: 0.12,
    profile: 'watch',
    wheel: 0.3,
    pinion: 0.8,
    arbor: 0.36,
    plate: { radius: 16, thickness: 1.2 },
    bridge: { thickness: 0.8, radius: 1.5 },
    gap: 0.15,
    detail: 10,
    pose: 'flat',
  },
  clock: {
    label: 'Clock',
    extent: 260,
    grid: 5,
    step: 0.1,
    modules: [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.25, 1.5, 2],
    module: 0.8,
    profile: 'watch',
    wheel: 2.5,
    pinion: 9,
    arbor: 2.4,
    plate: { radius: 90, thickness: 3 },
    bridge: { thickness: 3, radius: 9 },
    gap: 2,
    detail: 1,
    pose: 'upright',
  },
  machine: {
    label: 'Gearbox',
    extent: 420,
    grid: 10,
    step: 0.5,
    modules: [0.5, 0.8, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6],
    module: 2,
    profile: 'involute',
    wheel: 14,
    pinion: 16,
    arbor: 12,
    plate: { radius: 150, thickness: 10 },
    bridge: { thickness: 10, radius: 22 },
    gap: 4,
    detail: 1,
    pose: 'flat',
  },
  large: {
    label: 'Large machine',
    extent: 6000,
    grid: 100,
    step: 5,
    modules: [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 40],
    module: 20,
    profile: 'involute',
    wheel: 140,
    pinion: 170,
    arbor: 120,
    plate: { radius: 2000, thickness: 120 },
    bridge: { thickness: 120, radius: 180 },
    gap: 40,
    detail: 0.07,
    pose: 'flat',
  },
};

export const GEAR_TYPES: Record<GearType, { name: string; text: string; use: string }> = {
  spur: {
    name: 'Spur',
    text: 'Straight teeth',
    use: 'The usual choice for watches and clocks. No push along the arbor, 98% efficient.',
  },
  helical: {
    name: 'Helical',
    text: 'Slanted teeth',
    use: 'Quieter and stronger than a spur gear, but it pushes along its arbor. Its mate slants the other way.',
  },
  internal: {
    name: 'Ring',
    text: 'Teeth inside',
    use: 'Holds the smaller gear inside it, so the pair is compact and both turn the same way.',
  },
  bevel: {
    name: 'Bevel',
    text: 'Turns a corner',
    use: 'Joins an arbor that stands to one that lies flat. Both must be on the same height and meet in one point.',
  },
  worm: {
    name: 'Worm',
    text: 'A screw',
    use: 'A large reduction in one step. With a shallow thread, the gear cannot drive it back.',
  },
};

export const emptyDesign = (kind: Kind, name = `New ${KITS[kind].label.toLowerCase()}`): Design => ({
  name,
  kind,
  pose: KITS[kind].pose,
  plates: [],
  arbors: [],
  parts: [],
  groups: [],
  hidden: [],
  locked: [],
});

export const nextId = (design: Design, prefix: string) => {
  const taken = new Set(
    [...design.plates, ...design.arbors, ...design.parts, ...design.groups].map((p) => p.id),
  );
  let n = 1;
  while (taken.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
};

/** "Wheel 3": the lowest number not in use yet. */
export function nextName(design: Design, word: string): string {
  const taken = new Set(
    [...design.plates, ...design.arbors, ...design.parts, ...design.groups].map((p) => p.name),
  );
  let n = 1;
  while (taken.has(`${word} ${n}`)) n++;
  return `${word} ${n}`;
}

export function arborOf(design: Design, id: string): Arbor {
  const arbor = design.arbors.find((a) => a.id === id);
  if (!arbor) throw new Error(`Unknown arbor "${id}"`);
  return arbor;
}

export const partsOn = (design: Design, arborId: string) =>
  design.parts.filter((p) => p.arborId === arborId || linksOf(p).includes(arborId));

/** A machine is driven by an engine, and a watch or clock by what is stored in it. */
export const isMachine = (design: Pick<Design, 'kind'>) =>
  design.kind === 'machine' || design.kind === 'large';

export const isGear = (part: Part): part is GearPart => part.kind === 'gear';
export const find = <K extends Part['kind']>(design: Design, kind: K) =>
  design.parts.find((p): p is Extract<Part, { kind: K }> => p.kind === kind);

/** Anything that turns its arbor by itself. */
export type EnginePart = MotorPart | CrankPart | WaterWheelPart | SailsPart | TurbinePart | SteamPart;
export type SourcePart = EnginePart | SpringPart | WeightPart;
/** Drives for as long as it is asked to, and does not run down. */
export const isEngine = (part: Part): part is EnginePart =>
  isSource(part) && part.kind !== 'spring' && part.kind !== 'weight';
export const isSource = (part: Part): part is SourcePart => PARTS[part.kind].source !== undefined;
/** What drives the design, if anything does yet. The first one, when there are several. */
export const sourceOf = (design: Design): SourcePart | undefined => design.parts.find(isSource);

/** Anything that the train works for. */
export const isLoad = (part: Part) => PARTS[part.kind].load === true;

export const isLoose = (part: Part) => part.kind === 'gear' && part.loose === true;
/** What a part turns with: its arbor, or itself when it runs loose. */
export const bodyOf = (part: Part) => (isLoose(part) ? part.id : part.arborId);

/** Name of an arbor in a list, with its place when another one has the same name. */
export function arborLabel(design: Design, arbor: Arbor): string {
  const twin = design.arbors.some((a) => a.id !== arbor.id && a.name === arbor.name);
  return twin ? `${arbor.name} (${Number(arbor.x.toFixed(1))}, ${Number(arbor.y.toFixed(1))})` : arbor.name;
}

/** Whether two points are the same spot, as far as an axle is concerned. */
export const sameSpot = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-3;

/** Anything a person can select, by its id. */
export function nameOf(design: Design, id: string): string {
  if (id === BASE && design.base) return design.base.name;
  if (id === CASE && design.case) return design.case.name;
  const found = [...design.plates, ...design.arbors, ...design.parts, ...design.groups].find(
    (p) => p.id === id,
  );
  return found?.name ?? id;
}

/** Outer radius of a gear, with the metal around the teeth of a ring. */
export function outerRadius(g: GearPart): number {
  if (g.type === 'internal') return (g.module * g.teeth) / 2 + 3.4 * g.module;
  if (g.type === 'worm') return wormRadius(g) + g.module;
  return tipRadius(g);
}

export const wormRadius = (g: GearPart) => ((g.worm ?? 10) * g.module) / 2;
/** Angle of a worm's thread to a cross-section, radians. It follows from the starts and the diameter. */
export const leadAngle = (g: GearPart) => Math.atan(g.teeth / (g.worm ?? 10));
/** Half the angle of the pitch cone of a bevel gear. */
export const coneAngle = (g: GearPart) => Math.atan(g.teeth / (g.mateTeeth ?? g.teeth));

/** Space a part takes along its arbor, to each side of its middle. */
export const halfHeight = (part: Part): number => specOf(part).halfHeight(part);

/** Radius a part needs around its arbor. */
export const reach = (part: Part): number => specOf(part).reach(part);

/** Space a part takes on one of the arbors that it is on. */
export function spanOn(part: Part, arborId: string): { low: number; high: number } {
  const half = halfHeight(part);
  return specOf(part).span?.(part, arborId) ?? { low: part.at - half, high: part.at + half };
}

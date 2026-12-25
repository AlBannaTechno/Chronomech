import type { ReactNode } from 'react';
import type { Design } from '../../engine/design';
import type { Staff } from '../../engine/frame';
import type { Pane } from '../pane';

/** A solid of revolution, or a slice of one, cut along the arbor. Lengths in mm, from the middle of the part. */
export interface Bar {
  low: number;
  high: number;
  /** Radius, and where it begins when it is hollow. */
  r: number;
  from?: number;
  fill: string;
}

export interface CutProps<P> {
  part: P;
  design: Design;
  /** The arbor it is drawn at, or the lever or balance of an escapement, and its place from left to right. */
  staff: Staff;
  x: number;
  pane: Pane;
  /** Place of another arbor of the part from left to right. */
  other?: number;
}

/** Where an arbor stands, and how far it has come since the start, radians. */
export interface Bodies {
  angle: (id: string) => number;
  turned: (id: string) => number;
  /** Angles of what moves inside a part, by name. */
  motion: (id: string) => Record<string, number>;
  /** What swings inside a part, by its id, if anything does. */
  inside: <T extends object>(id: string) => T | undefined;
}

/** How one kind of part looks on the drawings. */
export interface Drawing<P> {
  /**
   * From above, with the axis of its arbor at zero, in mm. An element with `data-spin` turns with the body
   * that it names.
   */
  plan: (props: { part: P; design: Design; layer?: 'back' | 'front' }) => ReactNode;
  /** The part cut along its arbor. The section and an arbor that lies flat are drawn from it. */
  bars: (part: P, design: Design, arborId?: string) => Bar[];
  /** On the plan, when its arbor lies flat along x. Left out, the bars. */
  side?: (props: { part: P; design: Design }) => ReactNode;
  /** In the section. Left out, the bars. */
  cut?: (props: CutProps<P>) => ReactNode;
  /**
   * Transform of an element with `data-live`, which holds the id of the part and a word, where the arbors
   * are now.
   */
  live?: (part: P, what: string, design: Design, bodies: Bodies) => string;
  /** The same for the outline of a path with `data-shape`, for something that bends. */
  shape?: (part: P, what: string, design: Design, bodies: Bodies) => string;
  /** For its button, 24 units wide. */
  icon?: ReactNode;
}

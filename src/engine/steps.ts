import type { GearSettings } from './compose';
import type { Design, Point } from './design';
import type { Tool } from './hand';

/** Something that a person does with the pointer or the keys, on the drawing or in a panel. */
export type Act =
  /** Draws a plate from one point to another. */
  | { do: 'draw'; tool: 'plate' | 'rect'; from: Point; to: Point }
  /** Clicks the drawing with a tool, while something is selected or not. */
  | { do: 'click'; tool: Tool; gear?: GearSettings; at: Point; selected: string | undefined }
  /** Clicks an arbor in the list of parts with a tool. */
  | { do: 'list'; tool: Tool; gear?: GearSettings; on: string }
  /** Clicks what a bridge holds, and finishes it. */
  | { do: 'bridge'; at: Point[] }
  /** Sets one line in the panel of something. */
  | { do: 'type'; id: string; label: string; value: number | string | boolean }
  /** Presses a button that says this. */
  | { do: 'press'; label: string }
  | { do: 'delete'; id: string };

/** A few words over the steps that belong together. */
export interface Chapter {
  title: string;
  text: string;
}

/** One version of a design, and how it came out of the one before. */
export interface Step {
  design: Design;
  acts: Act[];
  /** Begins here. */
  chapter?: Chapter;
}

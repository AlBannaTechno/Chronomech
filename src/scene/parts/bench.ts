import type { Group, Object3D } from 'three/webgpu';
import type { Arbor, Design } from '../../engine/design';
import type { Piece } from '../Piece';

/** Everything the builder of a part gets to work with. Sizes on the bench are real millimetres times `k`. */
export interface Bench {
  design: Design;
  k: number;
  arbor: Arbor;
  /** Radius of the arbor, on the bench. */
  bore: number;
  /** What is added here changes colour when the part is selected or at fault. */
  piece: Piece;
  /** Holds everything that belongs to no arbor, with the origin of the drawing. */
  model: Group;
  /** Turns with a body, which is an arbor or a loose gear. Its zero is on the axis. */
  turning: (body: string) => Group;
  /** Lets an object, or else the whole piece, turn with the body of the part, or another one, at its place. */
  mount: (object?: Object3D, body?: string) => void;
  /** Puts an object at the place of the part without turning. */
  fix: (object: Object3D) => void;
  /** Lets an object in the model rise with its level. `base` is where its zero is, in real millimetres. */
  lift: (object: Object3D, base: number, level?: number) => void;
  /** Called for every frame. */
  tick: (update: () => void) => void;
}
export type Builder<P> = (part: P, bench: Bench) => void;

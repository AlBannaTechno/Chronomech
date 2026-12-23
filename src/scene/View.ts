import type { Group, Raycaster, Vector3 } from 'three/webgpu';
import type { Look } from '../state/store';

/** Machine millimetres to world units. */
export const MM = 0.01;

export interface Frame {
  /** Total rotation of the motor shaft as drawn, radians. */
  angle: number;
  /** How far it turned since the last frame. */
  delta: number;
  explode: number;
  annotations: boolean;
  selected: string | null;
  faults: ReadonlySet<string>;
  /** Being built on: whatever would cover the gears is left out. */
  building: boolean;
  /** Shafts being dragged, with how far they are from where the machine has them, mm. */
  drag: { shafts: ReadonlySet<string>; dx: number; dy: number } | null;
}

/** What the viewport needs to know about anything it shows. */
export interface View {
  readonly root: Group;
  /** Where the root belongs, so that the machine stands centred on the plinth. */
  readonly home: { x: number; y: number };
  /** Overall size, mm. */
  readonly size: { width: number; height: number };
  /** Whether it stands on a round plinth instead of a long one. */
  readonly round: boolean;
  /** Depth of a part along the axes, in world units. */
  depthOf(id: string): number;
  /** Depth of a layer, in world units, whether or not anything is on it. */
  layerDepth(layer: number, explode: number): number;
  /** Where the number of a part sits, in world space. */
  anchor(id: string, out: Vector3): Vector3;
  /** Middle and radius of a part in world space, to frame it. */
  focus(id: string, out: Vector3): number;
  /** Middle of the machine from back to front, in world units. */
  middle(explode: number): number;
  /** Depth of the first and last part, in world units, for the cross-section. */
  reach(explode: number): { back: number; front: number };
  pick(raycaster: Raycaster): string | null;
  update(frame: Frame): void;
  setLook(look: Look): void;
  dispose(): void;
}

/** How far the other parts step back. While building they stay themselves, because they are still being used. */
export const recede = (frame: Frame, selected: boolean) =>
  frame.selected === null || selected ? 0 : frame.building ? 0.4 : 1;

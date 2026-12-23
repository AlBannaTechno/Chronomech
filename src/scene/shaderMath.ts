import { smoothstep } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Smooth fall from 1 at `full` to 0 at `none`, for full < none. */
export const falloff = (full: number, none: number, x: Node<'float'>) => smoothstep(full, none, x).oneMinus();

import { Vector3 } from 'three/webgpu';
import type { Film } from '../state/files';

const TAU = Math.PI * 2;
const UP = new Vector3(0, 1, 0);
/** Seconds for a full turn. Slower than anything that has to be followed with the eyes. */
const ROUND = 20;
/** How far the camera goes to each side when it has to be back at the end, rad. */
const SWAY = 0.45;
/** Air around the machine, as a share of the picture. */
const AIR = 0.9;

/** How far the camera has gone around the machine after some seconds, rad. */
export const turnedAt = ({ turn, length }: Pick<Film, 'turn' | 'length'>, seconds: number) =>
  turn === 'around'
    ? (TAU * seconds) / ROUND
    : turn === 'sway'
      ? SWAY * Math.sin((TAU * seconds) / length)
      : 0;

/**
 * How far away the camera has to be, so that all points stay in the picture on its whole way around. `way`
 * leads from the middle to the camera, `wide` and `tall` are the tangents of half the angles of view.
 */
export function distanceFor(
  points: Vector3[],
  aim: Vector3,
  way: Vector3,
  film: Pick<Film, 'turn' | 'length'>,
  { wide, tall }: { wide: number; tall: number },
): number {
  let far = 0;
  const steps = film.turn === 'still' ? 1 : 60;
  for (let i = 0; i < steps; i++) {
    const at = way.clone().applyAxisAngle(UP, turnedAt(film, (i / steps) * film.length));
    const right = UP.clone().cross(at).normalize();
    const up = at.clone().cross(right);
    for (const p of points) {
      const q = p.clone().sub(aim);
      const side = Math.max(Math.abs(q.dot(right)) / wide, Math.abs(q.dot(up)) / tall) / AIR;
      far = Math.max(far, q.dot(at) + side);
    }
  }
  return far;
}

export const around = (way: Vector3, angle: number) => way.clone().applyAxisAngle(UP, angle);

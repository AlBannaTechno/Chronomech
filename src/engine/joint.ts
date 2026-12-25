import type { Contact } from './contact';
import type { GearPart, Part } from './design';

/** A share in a speed: `k` times the speed of a body. Torque divides over the bodies in the same shares. */
export interface Term {
  body: string;
  k: number;
}

/**
 * A rule for the speeds of some bodies: the sum of all terms is zero. A body is an arbor, by its id, or a
 * gear that runs loose on its arbor, by the id of the gear.
 */
export interface Joint {
  id: string;
  terms: Term[];
  /** Share of the power that gets through. With two terms, when the first one drives. */
  efficiency: number;
  /** The same when the second of two terms drives. Zero when it locks. */
  backward?: number;
  /** What makes it: teeth that meet, or a part. */
  contact?: Contact;
  part?: Part;
  /** Two terms: rotation of body `to` that fits the rotation of the other. Left out, they turn as one. */
  phase?: (to: string, other: number) => number;
  /** Let go for now, like a clutch that is pulled. It only says what could be connected. */
  open?: boolean;
  /** Not rigid: it slides past a torque, N·m on the first term, or runs free in one direction. */
  slip?: { limit?: number; oneWay?: 1 | -1 };
  /** Two terms whose ratio changes as they turn: angle of the second body for one of the first. */
  aim?: { to: (angle: number) => number; every: number };
}

/** What a source, load or sliding surface does to the bodies in its terms. */
export interface Effort {
  terms: Term[];
  part?: Part;
  /**
   * Torque along the terms at a speed (rad/s) and an angle (rad since the start, null when it does not
   * matter), and how it changes with speed. It must not grow with speed.
   */
  at(speed: number, angle: number | null): [torque: number, slope: number];
  /** Speed around which the torque turns over quickly, as dry friction does around zero. */
  knee?: number;
  /** The angle it asks for is where its body stands, and not how far it has come. */
  stands?: boolean;
  /** With that, its angle is counted from where the body stood at the start. */
  start?: boolean;
  /**
   * A mass that moves unevenly as the body turns: what it adds to the moment of inertia at an angle, kg·m²,
   * and how fast that changes, per radian.
   */
  swing?: (angle: number) => [inertia: number, change: number];
  /** Moves on what swings inside the part, once its body has this speed, rad/s. */
  after?: (dt: number, speed: number) => void;
  /** The terms for the next moment, when they change, and the speed at which to make up for being off. */
  pose?: (
    angleOf: (body: string) => number,
    speedOf: (body: string) => number,
    dt: number,
  ) => { terms: Term[]; lead: number };
}

/** What makes one body turn another. */
export type Via = { contact: Contact; driver: GearPart; driven: GearPart } | { part: Part };

/** Torque that is constant but always against the motion, and holds still up to its size. */
export const friction = (torque: number, near: number): Effort['at'] => {
  const slope = -torque / near;
  return (speed) => (Math.abs(speed) >= near ? [-Math.sign(speed) * torque, 0] : [slope * speed, slope]);
};

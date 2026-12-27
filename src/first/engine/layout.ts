import { rootRadius, tipRadius, type Vec2 } from '../../engine/gear';
import {
  BRAKE,
  type ClockSpec,
  ESCAPE,
  type GearSpec,
  hasBrake,
  type Machine,
  type PlanetarySpec,
  ringTeeth,
  type ShaftSpec,
  type Side,
} from './machine';

/** Size of the motor housing and brake disc, mm. */
export const MOTOR_RADIUS = 33;
export const BRAKE_RADIUS = 56;
/** Metal around the teeth of a ring gear, mm. */
export const RING_WALL = 7;
/** Space parts need between them to turn freely, mm. */
export const CLEARANCE = 1;

export const ringOuterRadius = (p: PlanetarySpec) =>
  (p.module * ringTeeth(p)) / 2 + 1.25 * p.module + RING_WALL;

/** Layers a shaft runs through. Shafts that meet in a planetary stage each take one side of it. */
export function shaftSpan(machine: Machine, shaftId: string): { from: number; to: number } {
  const shaft = machine.shafts.find((s) => s.id === shaftId);
  if (machine.clock && shaft?.from === undefined) return clockSpan(machine, machine.clock, shaftId);
  let from = shaft?.from ?? Number.NEGATIVE_INFINITY;
  let to = shaft?.to ?? Number.POSITIVE_INFINITY;
  for (const p of machine.planetaries) {
    if (p.sunShaftId === shaftId) to = Math.min(to, p.layer);
    if (p.carrierShaftId === shaftId) from = Math.max(from, p.layer);
  }
  return { from, to };
}

/** The arbors of a clock are only as long as they need to be, and those with hands reach the dial. */
function clockSpan(machine: Machine, clock: ClockSpec, shaftId: string): { from: number; to: number } {
  const layers = machine.gears.filter((g) => g.shaftId === shaftId).map((g) => g.layer);
  if (shaftId === machine.brake.shaftId) layers.push(clock.escapement.layer);
  if (layers.length === 0) layers.push(0);
  const shown = Object.values(clock.hands).includes(shaftId);
  return { from: Math.min(...layers), to: shown ? topLayer(machine) : Math.max(...layers) };
}

/** Thinner shafts for smaller gears, so there is always metal left around the bore. */
export function shaftRadius(machine: Machine, shaftId: string): number {
  const roots = [
    ...machine.gears.filter((g) => g.shaftId === shaftId).map(rootRadius),
    ...machine.planetaries
      .filter((p) => p.sunShaftId === shaftId)
      .map((p) => rootRadius({ ...p, teeth: p.sunTeeth })),
  ];
  return Math.min(5, Math.max(1.2, 0.55 * Math.min(...roots, 10)));
}

/** The balance turns on its own staff, which is no part of the gear train. */
const BALANCE_STAFF = 'balance-staff';

/** A disc of metal on one layer, for collision checks. */
export interface Disc {
  partId: string;
  shaftId: string;
  x: number;
  y: number;
  layer: number;
  radius: number;
}

export function discsOf(machine: Machine): Disc[] {
  const at = (id: string) => machine.shafts.find((s) => s.id === id) as ShaftSpec;
  const { clock, brake } = machine;
  const swinging: Disc[] = [];
  if (clock) {
    const { layer, radius } = clock.escapement;
    const { x, y } = at(brake.shaftId);
    swinging.push({ partId: ESCAPE, shaftId: brake.shaftId, x, y, layer, radius });
    const o = clock.oscillator;
    if (o.type === 'balance')
      swinging.push({
        partId: BRAKE,
        shaftId: BALANCE_STAFF,
        x: o.x,
        y: o.y,
        layer: o.layer,
        radius: o.radius,
      });
  }
  return [
    ...swinging,
    ...machine.gears.map((g: GearSpec) => {
      const { x, y } = at(g.shaftId);
      return { partId: g.id, shaftId: g.shaftId, x, y, layer: g.layer, radius: tipRadius(g) };
    }),
    ...machine.planetaries.map((p) => {
      const { x, y } = at(p.sunShaftId);
      return { partId: p.id, shaftId: p.sunShaftId, x, y, layer: p.layer, radius: ringOuterRadius(p) };
    }),
  ];
}

export function topLayer(machine: Machine): number {
  const { clock } = machine;
  const layers = [...machine.gears, ...machine.planetaries].map((p) => p.layer);
  if (clock) layers.push(clock.escapement.layer);
  if (clock?.oscillator.type === 'balance') layers.push(clock.oscillator.layer);
  return Math.max(0, ...layers);
}

export interface Bounds {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export function boundsOf(machine: Machine): Bounds {
  const circles = [
    ...discsOf(machine),
    ...machine.shafts.map((s) => ({
      x: s.x,
      y: s.y,
      radius:
        s.id === machine.brake.shaftId && hasBrake(machine)
          ? BRAKE_RADIUS
          : s.id === machine.motor.shaftId
            ? MOTOR_RADIUS
            : 14,
    })),
  ];
  return {
    left: Math.min(...circles.map((c) => c.x - c.radius)),
    right: Math.max(...circles.map((c) => c.x + c.radius)),
    bottom: Math.min(...circles.map((c) => c.y - c.radius)),
    top: Math.max(...circles.map((c) => c.y + c.radius)),
  };
}

/** Motor and brake sit outside the frame plates, on a side their shaft reaches, out of each other's way. */
export function mountingSides(machine: Machine): { motor: Side; brake: Side } {
  const at = (id: string) => machine.shafts.find((s) => s.id === id) as ShaftSpec;
  const m = at(machine.motor.shaftId);
  const b = at(machine.brake.shaftId);
  const reaches = (id: string, side: Side) => {
    const span = shaftSpan(machine, id);
    return side === 'front' ? span.to === Number.POSITIVE_INFINITY : span.from === Number.NEGATIVE_INFINITY;
  };
  const other = (side: Side): Side => (side === 'front' ? 'back' : 'front');
  const pick = (id: string, wish: Side = 'front') => (reaches(id, wish) ? wish : other(wish));
  let motor = pick(m.id, machine.motor.side);
  let brake = pick(b.id, machine.brake.side);
  const crowded = Math.hypot(m.x - b.x, m.y - b.y) < MOTOR_RADIUS + BRAKE_RADIUS;
  if (crowded && brake === motor) {
    if (reaches(b.id, other(brake))) brake = other(brake);
    else if (reaches(m.id, other(motor))) motor = other(motor);
  }
  return { motor, brake };
}

/** Three posts that tie the plates together, each on the first clear spot outwards from the middle. */
export function pillarsOf(machine: Machine): { x: number; y: number }[] {
  const discs = discsOf(machine);
  const box = boundsOf(machine);
  const cx = (box.left + box.right) / 2;
  const cy = (box.bottom + box.top) / 2;
  const reach = Math.hypot(box.right - box.left, box.top - box.bottom);
  const rays: Vec2[] = [130, 45, 265].map((deg) => [
    Math.cos((deg * Math.PI) / 180),
    Math.sin((deg * Math.PI) / 180),
  ]);
  return rays.map(([dx, dy]) => {
    let r = 20;
    const blocked = () => {
      const x = cx + dx * r;
      const y = cy + dy * r;
      return (
        discs.some((d) => Math.hypot(d.x - x, d.y - y) < d.radius + 7) ||
        machine.shafts.some((s) => Math.hypot(s.x - x, s.y - y) < MOTOR_RADIUS + 6)
      );
    };
    while (r < reach && blocked()) r += 3;
    return { x: cx + dx * r, y: cy + dy * r };
  });
}

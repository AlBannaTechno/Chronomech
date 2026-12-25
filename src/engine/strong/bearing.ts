import type { Kind, MaterialId } from '../design';
import { STRONG } from './metals';

/** What an arbor turns in, as the 3D model shows it. */
export type Seat = 'jewel' | 'bush' | 'balls';
export const seatIn = (kind: Kind): Seat =>
  kind === 'watch' ? 'jewel' : kind === 'machine' ? 'balls' : 'bush';

/** One place that holds an arbor. */
export interface Held {
  /** Along the arbor, mm, and how long the hole is. */
  at: number;
  name: string;
  /** Left out, only its load is worked out. */
  deep?: number;
  seat?: Seat;
}

/** Pressure that a hole bears while something turns in it, MPa. Bronze after DIN 31652, ruby with a wide margin. */
const BEARS: Record<Exclude<Seat, 'balls'>, number> = { jewel: 200, bush: 25 };
/** Metal that rubs off, mm³ for each N and m. A steel pivot in a jewel is polished, and its oil stays for years. */
const RUBS: Record<Exclude<Seat, 'balls'>, number> = { jewel: 2e-8, bush: 2e-7 };
/** Share of its diameter by which a hole may grow until the gears no longer meet well. */
const LOOSE = 0.03;

/** Load in N for which a deep-groove ball bearing of the middle series lasts a million turns, by its bore in mm. */
export const ballLoad = (bore: number) => 430 * bore;

export interface SeatLife {
  force: number;
  /** MPa. Not for balls. */
  pressure: number | null;
  hours: number;
  spare: number;
}

/** `force` from the side and `along` in N, `turns` in rad/s. */
export function rateSeat(
  seat: Seat,
  { force, along, turns }: { force: number; along: number; turns: number },
  { diameter, deep, wanted }: { diameter: number; deep: number; wanted: number },
): SeatLife {
  const perHour = (Math.abs(turns) * 3600) / (2 * Math.PI);
  if (seat === 'balls') {
    // ISO 281, with the usual shares of side and axial load for a groove.
    const mixed = Math.max(force, 0.56 * force + 1.5 * along);
    const life = (ballLoad(diameter) / Math.max(1e-300, mixed)) ** 3 * 1e6;
    const hours = perHour > 0 ? life / perHour : 1 / 0;
    return { force, pressure: null, hours, spare: (hours / wanted) ** (1 / 3) };
  }
  const pressure = force / (diameter * deep);
  const speed = (Math.abs(turns) * diameter) / 2000;
  // Above about a metre in a second it floats on its oil, and wears only when it starts and stops.
  const oil = Math.min(1, Math.max(0.01, (0.1 / Math.max(speed, 1e-9)) ** 1.7));
  const depth = (RUBS[seat] * oil * pressure * Math.PI * diameter) / 1000;
  const lasts = depth > 0 && perHour > 0 ? (LOOSE * diameter) / depth / perHour : 1 / 0;
  const bears = BEARS[seat] / Math.max(1e-300, pressure);
  return { force, pressure, hours: bears < 1 ? 0 : lasts, spare: Math.min(bears, lasts / wanted) };
}

/** Steel of an arbor that says nothing else: hardened in a watch and a clock, tempered in a machine. */
export const usualSteel = (kind: Kind): MaterialId =>
  kind === 'watch' || kind === 'clock' ? 'steel' : 'carbon';
export const arborMetal = (kind: Kind, own?: MaterialId) => STRONG[own ?? usualSteel(kind)];

import type { MaterialId } from '../design';
import { STRONG } from './metals';
import { film } from './teeth';

/**
 * A worm and its wheel, after DIN 3996 in the short form of machine element textbooks (Niemann, Roloff and
 * Matek): the average pressure on the wheel, how long its faces last, how fast they wear, and how warm the
 * box gets. The wheel is taken as cut to wrap around the worm, also when it is drawn as a plain gear.
 */
export interface WormSet {
  /** Starts of the worm, teeth of the wheel, module and diameter of the worm in modules. */
  starts: number;
  teeth: number;
  module: number;
  thick: number;
  /** Of the wheel, mm. */
  width: number;
  worm: MaterialId;
  wheel: MaterialId;
}

export interface WormLife {
  /** Average pressure on the teeth of the wheel, MPa. */
  contact: number;
  /** How fast the thread slides on the teeth, m/s. */
  slides: number;
  hours: { contact: number; wear: number };
  /** Warmth of the oil after some hours, °C in a room at 20 °C. */
  warm: number;
}

const ROOM = 20;
/** Oil and seals suffer above this, °C. */
export const HOTTEST = 95;

/** Pressure that wheels bear for 25,000 hours when the thread slides slowly, MPa. Bronzes from DIN 3996. */
const LONG: Partial<Record<MaterialId, number>> = {
  bronze: 425,
  brass: 250,
  iron: 350,
  polymer: 45,
  oak: 12,
};

/**
 * `torque` on the wheel in N·m, `turns` of the worm in rad/s, `lost` in W. Without a housing size the box is
 * taken as large as the distance between the axes asks for.
 */
export function rateWorm(
  set: WormSet,
  { torque, turns, lost }: { torque: number; turns: number; lost: number },
): WormLife {
  const { starts, teeth, module, thick } = set;
  const lead = Math.atan(starts / thick);
  const ratio = teeth / starts;
  const apart = ((thick + teeth) * module) / 2;
  const [w, g] = [STRONG[set.worm], STRONG[set.wheel]];
  const stiff = 2 / ((1 - w.poisson ** 2) / w.young + (1 - g.poisson ** 2) / g.young);
  // How well the thread nestles into the wheel, for a worm with straight sides.
  const wide = Math.min(set.width, 0.7 * (thick + 2) * module) / module;
  const nestles = Math.max(
    0.6,
    1.03 *
      (0.4 +
        0.01 * teeth -
        0.083 * wide +
        Math.sqrt(2 * thick - 1) / 6.9 +
        (thick + (50 * (ratio + 1)) / ratio) / (15.9 + 37.5 * thick)),
  );
  const contact = (4 / Math.PI) * Math.sqrt((nestles * 1000 * Math.abs(torque) * stiff) / apart ** 3);
  const slides = (Math.abs(turns) * thick * module) / 2000 / Math.cos(lead);
  const bears =
    (LONG[set.wheel] ?? 0.5 * (g.contact?.limit ?? 100)) *
    Math.sqrt(5 / (4 + slides)) *
    Math.sqrt(3000 / (2900 + apart));
  const spare = contact > 0 ? bears / contact : 1 / 0;
  // Way that a tooth of the wheel is slid over in one pass, mm.
  const way = ((0.78 + 0.21 * ratio + 5.6 / Math.tan(lead)) * contact * apart) / stiff;
  const depth = ((g.wear.oiled * film(slides)) / 1000) * contact * way;
  const passes = perHour(turns / ratio);
  // Least area of a box of this size, m², and what the air around a turning shaft takes from it (AGMA 6034).
  const area = 1.14e-4 * apart ** 1.7;
  const cools = 8.2 + ((Math.abs(turns) * 60) / (2 * Math.PI) / 6494) * 63;
  return {
    ...{ contact, slides },
    hours: {
      contact: spare === 1 / 0 ? 1 / 0 : spare * 1.6 < 1 ? 0 : 25_000 * spare ** 6,
      wear: depth > 0 && passes > 0 ? (0.3 * module * Math.cos(lead)) / depth / passes : 1 / 0,
    },
    warm: ROOM + lost / (area * cools),
  };
}
const perHour = (radians: number) => (Math.abs(radians) * 3600) / (2 * Math.PI);

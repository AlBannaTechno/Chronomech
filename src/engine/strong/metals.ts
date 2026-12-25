import type { MaterialId } from '../design';

/**
 * How a stress that comes back again and again wears a material out (its S-N curve): at `limit` it lasts
 * `knee` cycles. Below that the life grows with the power `slope`, and past the knee much faster still.
 */
export interface Fatigue {
  /** MPa */
  limit: number;
  knee: number;
  slope: number;
  after: number;
  /** Most that it takes once, as a multiple of the limit. */
  most: number;
}

/** What a material can bear. Typical handbook values for a batch of usual quality, not those of one alloy. */
export interface Strong {
  /** Stiffness (Young's modulus), MPa, and Poisson's ratio. */
  young: number;
  poisson: number;
  /** Tensile strength and the stress at which it stays bent, MPa. */
  tensile: number;
  yields: number;
  /** Bending at the foot of a tooth, pushed always from one side. The stress at the notch itself. */
  bending: Fatigue;
  /** Pressure between two teeth, by Hertz. Null where the idea does not fit, as for wood. */
  contact: Fatigue | null;
  /** Volume that rubs off a slow, greased and a dry surface against steel, mm³ for each N and m. */
  wear: { oiled: number; dry: number };
  /** Accuracy its teeth are usually cut to, on the scale of AGMA 2001 (Qv 5 rough, 11 ground). */
  quality: number;
}

/** ISO 6336-5 names the nominal stress of its test gears. The notch in them doubles it. */
const NOTCH = 2;
/** Life factors of ISO 6336-3, figure 11: tempered steel, hardened skin, grey iron. */
const TEMPERED = { knee: 3e6, slope: 6.2, after: 50, most: 2.5 };
const SKIN = { knee: 3e6, slope: 8.7, after: 50, most: 2.5 };
const GREY = { knee: 3e6, slope: 17, after: 50, most: 1.6 };
/** Copper alloys never stop tiring. Their strength is given for 1e8 cycles (Copper Development Association). */
const COPPER = { knee: 1e8, slope: 12, after: 24, most: 2.2 };
/** Life factors of ISO 6336-2, figure 6, without pits that are let grow. */
const PITS = { knee: 5e7, slope: 13.2, after: 32, most: 1.6 };
const GREY_PITS = { knee: 2e6, slope: 11.4, after: 32, most: 1.3 };

const foot = (nominal: number, curve: Omit<Fatigue, 'limit'>): Fatigue => ({
  limit: nominal * NOTCH,
  ...curve,
});
const face = (limit: number, curve: Omit<Fatigue, 'limit'> = PITS): Fatigue => ({ limit, ...curve });

/**
 * Sources. Steels and iron: limits for quality MQ from the lines "A times hardness plus B" of ISO 6336-5
 * (2003, table 1), at the hardness named here. Copper alloys: rod half hard or harder, plain fatigue strength
 * at 1e8 cycles turned into a push from one side with a mean stress factor of 0.3; pressure as for soft steel
 * of the same hardness, since no standard rates it. Bronze as CuSn12 (DIN 3996). Polymer as POM by VDI 2736.
 * Wear by Rabinowicz, "Wear coefficients, metals" (1981), divided by the hardness: a good film for "oiled",
 * unlike metals without one for "dry". Measured values scatter by a factor of three to both sides.
 */
export const STRONG: Record<MaterialId, Strong> = {
  /** CuZn39Pb3, cold drawn, 150 HB. */
  brass: {
    ...{ young: 97_000, poisson: 0.34, tensile: 480, yields: 360, quality: 8 },
    ...{ bending: foot(100, COPPER), contact: face(340) },
    wear: { oiled: 4e-7, dry: 1.2e-5 },
  },
  /** CuSn12, continuously cast, 100 HB. */
  bronze: {
    ...{ young: 98_000, poisson: 0.34, tensile: 300, yields: 170, quality: 8 },
    ...{ bending: foot(95, COPPER), contact: face(350) },
    wear: { oiled: 2e-7, dry: 6e-6 },
  },
  /** CuNi18Zn20, cold drawn, 180 HB. */
  nickel: {
    ...{ young: 130_000, poisson: 0.33, tensile: 580, yields: 450, quality: 8 },
    ...{ bending: foot(110, COPPER), contact: face(370) },
    wear: { oiled: 3e-7, dry: 9e-6 },
  },
  /** Hardened through or on the skin, 50 HRC. As in the pinions of a watch. */
  steel: {
    ...{ young: 206_000, poisson: 0.3, tensile: 1600, yields: 1350, quality: 9 },
    ...{ bending: foot(300, SKIN), contact: face(1000) },
    wear: { oiled: 1e-8, dry: 3e-7 },
  },
  /** C45, tempered or as rolled, 210 HB. */
  carbon: {
    ...{ young: 206_000, poisson: 0.3, tensile: 700, yields: 430, quality: 8 },
    ...{ bending: foot(210, TEMPERED), contact: face(550) },
    wear: { oiled: 5e-8, dry: 3e-6 },
  },
  /** 42CrMo4, quenched and tempered, 300 HB. */
  alloy: {
    ...{ young: 206_000, poisson: 0.3, tensile: 1000, yields: 750, quality: 8 },
    ...{ bending: foot(315, TEMPERED), contact: face(765) },
    wear: { oiled: 3e-8, dry: 2e-6 },
  },
  /** 16MnCr5 or 18CrNiMo7-6, skin at 60 HRC, ground afterwards. */
  case: {
    ...{ young: 206_000, poisson: 0.3, tensile: 1100, yields: 800, quality: 11 },
    ...{ bending: foot(460, SKIN), contact: face(1500) },
    wear: { oiled: 5e-9, dry: 2e-7 },
  },
  /** X5CrNi18-10, soft, 180 HB. It seizes and smears more than other steels. */
  stainless: {
    ...{ young: 200_000, poisson: 0.3, tensile: 600, yields: 230, quality: 8 },
    ...{ bending: foot(180, TEMPERED), contact: face(370) },
    wear: { oiled: 2e-7, dry: 1.5e-5 },
  },
  /** Ti-6Al-4V. Strong, but it smears where it slides. */
  titanium: {
    ...{ young: 114_000, poisson: 0.34, tensile: 950, yields: 880, quality: 8 },
    ...{ bending: foot(220, TEMPERED), contact: face(500) },
    wear: { oiled: 5e-7, dry: 3e-5 },
  },
  /** POM at room temperature. It hardly minds running dry. */
  polymer: {
    ...{ young: 2_900, poisson: 0.35, tensile: 67, yields: 60, quality: 6 },
    bending: { limit: 56, knee: 1e7, slope: 10, after: 10, most: 1.6 },
    contact: { limit: 45, knee: 1e7, slope: 8, after: 8, most: 2 },
    wear: { oiled: 2e-7, dry: 1e-6 },
  },
  /** Grey iron, 190 HB. */
  iron: {
    ...{ young: 110_000, poisson: 0.26, tensile: 250, yields: 165, quality: 6 },
    ...{ bending: foot(60, GREY), contact: face(330, GREY_PITS) },
    wear: { oiled: 5e-8, dry: 2e-6 },
  },
  /**
   * Cogs with the grain along the tooth, kept in tallow. Millwrights loaded them to 270 lb for each square inch
   * of pitch times width (Unwin, mortise gears), which is about 14 MPa at the foot after Lewis.
   */
  oak: {
    ...{ young: 11_000, poisson: 0.35, tensile: 90, yields: 45, quality: 5 },
    bending: { limit: 28, knee: 1e7, slope: 12, after: 24, most: 3 },
    contact: null,
    wear: { oiled: 2e-6, dry: 2e-6 },
  },
};

/** Cycles until it gives way under a stress that comes back. Zero when it breaks the first time. */
export function cyclesAt(curve: Fatigue, stress: number): number {
  if (!(stress > 0)) return Number.POSITIVE_INFINITY;
  const spare = curve.limit / stress;
  if (spare * curve.most < 1) return 0;
  return curve.knee * spare ** (spare < 1 ? curve.slope : curve.after);
}

/** Stress that it bears for a number of cycles. */
export function stressFor(curve: Fatigue, cycles: number): number {
  const n = Math.max(1, cycles) / curve.knee;
  return curve.limit * Math.min(curve.most, n ** (-1 / (n < 1 ? curve.slope : curve.after)));
}

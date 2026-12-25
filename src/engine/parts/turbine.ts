import { addBeyond, undriven } from '../compose';
import { AIR } from './sails';
import { metres, plain, tidy } from './size';
import type { OnArbor, SpecOf } from './types';

/** The rotor of a wind turbine: three blades on a hub. */
export interface TurbinePart extends OnArbor {
  kind: 'turbine';
  /** To the tips. */
  radius: number;
  /** It is drawn as small as this, because at full size the gears beside it could not be seen. */
  shown: number;
  /** Metres a second. */
  wind: number;
  /** kW. In stronger wind the blades turn out of it, so that it stays at this. */
  rated: number;
  reverse?: boolean;
}

/** Wind in which the rotor is let go, and in which it is stopped, m/s. */
const RUNS = { from: 3, to: 25 };

/**
 * Share of the power in the wind that the blades take, by the speed of the tips over that of the wind. The
 * formula is the usual one for three blades, by S. Heier. It is highest, 0.48, at about eight.
 */
export function shareAt(tip: number): number {
  if (tip <= 0) return 0;
  const x = 1 / tip - 0.035;
  return 0.5176 * (116 * x - 5) * Math.exp(-21 * x) + 0.0068 * tip;
}

const scan = Array.from({ length: 1200 }, (_, i) => 1 + i / 100);
/** Tip speed at which the blades pull hardest, and at which they give nothing any more. */
const HARDEST = scan.reduce((a, b) => (shareAt(b) / b > shareAt(a) / a ? b : a));
const FREE = scan.find((t) => t > 8 && shareAt(t) <= 0) ?? 13;

const works = (p: TurbinePart) => p.wind >= RUNS.from && p.wind <= RUNS.to;
/** Power in the wind that goes through the circle of the blades, W. */
export const windPower = (p: TurbinePart) => 0.5 * AIR * Math.PI * (p.radius / 1000) ** 2 * p.wind ** 3;

/** Torque, N·m, at a speed in rad/s. It pulls as hard from standing still as it does at best. */
export function turbineTorque(p: TurbinePart, speed: number): number {
  if (!works(p)) return 0;
  const r = p.radius / 1000;
  const tip = Math.min(40, Math.max(HARDEST, (speed * r) / p.wind));
  const pull = ((shareAt(tip) / tip) * windPower(p) * r) / p.wind;
  return speed > 0 ? Math.min(pull, (p.rated * 1000) / speed) : pull;
}
const free = (p: TurbinePart) => (FREE * Math.max(RUNS.from, p.wind)) / (p.radius / 1000);

export const turbine: SpecOf<'turbine'> = {
  label: 'Wind rotor',
  tool: {
    label: 'Wind rotor',
    shelf: 'Power',
    kinds: ['large'],
    text: 'Three long blades, as on a modern wind turbine',
    words: 'wind turbine blades propeller power source energy',
  },
  add: (design, arborId) =>
    addBeyond(undriven(design, arborId), 'Wind rotor', arborId, {
      ...{ kind: 'turbine', at: 0, radius: 24100, shown: 1600, wind: 14, rated: 750 },
    }),
  numbers: { radius: [1, 1e6], shown: [1, 1e6], wind: [0, 200], rated: [0, 1e6] },
  size: (p) => `Ø ${plain(p.radius / 500)} m, ${plain(p.rated)} kW`,
  outside: true,
  halfHeight: (p) => p.shown * 0.16,
  reach: (p) => Math.min(p.shown, p.radius),
  // Three slender blades, nearly all of their weight in the inner half.
  inertia: (p) => 1.4 * (p.radius / 1000) ** 4.2,
  source: (p) => ({ torque: Math.max(1, turbineTorque(p, 0)), speed: free(p) }),
  efforts: (p, { way }) => {
    const turns = way(p.arborId);
    const step = free(p) * 1e-4;
    return [
      {
        ...{ terms: [{ body: p.arborId, k: 1 }], part: p },
        at: (speed) => {
          const v = speed * turns;
          const now = turbineTorque(p, v);
          return [now * turns, Math.min(0, (turbineTorque(p, v + step) - now) / step)];
        },
      },
    ];
  },
  review: (p, { say }) => {
    if (p.wind > RUNS.to) say('warning', `${p.name} is stopped, because the wind is too strong.`, p.id);
    else if (!works(p)) say('warning', `${p.name} stands still. It needs ${RUNS.from} m/s of wind.`, p.id);
  },
  fields: (p) => [
    {
      type: 'number',
      ...{ label: 'Wind', value: p.wind, unit: 'm/s', min: 0, max: 40, step: 1 },
      to: (wind) => ({ wind }),
    },
    {
      type: 'number',
      ...{ label: 'Full power', value: p.rated, unit: 'kW', min: 1, max: 20000, step: 50 },
      to: (rated) => ({ rated }),
    },
    metres('Across the blades', p.radius * 2, (d) => ({ radius: tidy(d / 2) }), 250),
    metres('Drawn as wide as', p.shown * 2, (d) => ({ shown: tidy(d / 2) }), 250),
    {
      type: 'check',
      ...{ label: 'Turns the other way', value: p.reverse === true, deep: true },
      to: (reverse) => ({ reverse }),
    },
  ],
};

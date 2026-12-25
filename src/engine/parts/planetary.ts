import { addArbor, addPlanetary } from '../compose';
import { arborOf, type Design, MATERIALS, type MaterialId, partsOn } from '../design';
import type { Joint } from '../joint';
import { fine } from './size';
import { type Field, MACHINES, type OnArbor, type SpecOf } from './types';

export type Member = 'sun' | 'ring' | 'carrier';

/** The sun is on the part's own arbor. */
export interface PlanetaryPart extends OnArbor {
  kind: 'planetary';
  /** The arbor of the carrier, in line with that of the sun. */
  outId: string;
  /** The arbor of the ring, once the ring can turn. */
  ringId?: string;
  /** What stands still. The ring, unless it says otherwise. */
  held?: Member | 'none';
  sun: number;
  planet: number;
  /** Teeth of a second gear on each planet that meets the ring. Left out, the first one does. */
  step?: number;
  planets: number;
  module: number;
  width: number;
  /** Of all its gears. Left out: a steel sun, brass planets and a ring of nickel silver. */
  material?: MaterialId;
}

const EFFICIENCY = 0.97;
/** With one tooth size for all, the distance between the arbors decides the ring. */
export const ringOfPlanetary = (p: PlanetaryPart) => p.sun + p.planet + (p.step ?? p.planet);
/** Teeth the ring seems to have for the sun, once a stepped planet has changed the ratio. */
export const ringFor = (p: PlanetaryPart) => (ringOfPlanetary(p) * p.planet) / (p.step ?? p.planet);

/** Turns in for one turn out, for the member that stands still and the usual way in. */
export function reductionOf(p: PlanetaryPart): { text: string; ratio: number } | null {
  const [s, r] = [p.sun, ringFor(p)];
  if (p.held === 'none') return null;
  if (p.held === 'sun') return { text: 'Reduction, ring to carrier', ratio: 1 + s / r };
  if (p.held === 'carrier') return { text: 'Sun to ring, turned around', ratio: r / s };
  return { text: 'Reduction', ratio: 1 + r / s };
}

const holding = (id: string, held: Member | 'none') => (design: Design) => {
  const part = design.parts.find((p): p is PlanetaryPart => p.id === id && p.kind === 'planetary');
  if (!part) return design;
  let next = design;
  const change: PlanetaryPart = { ...part, held };
  if (held !== 'ring' && !change.ringId) {
    const sun = arborOf(design, part.arborId);
    const name = design.arbors.some((a) => a.name === 'Ring arbor') ? {} : { name: 'Ring arbor' };
    const made = addArbor(design, sun, { ...name, ...(sun.lying ? { lying: sun.lying } : {}) });
    next = made.design;
    change.ringId = made.id;
  } else if (held === 'ring' && change.ringId && partsOn(design, change.ringId).length < 2) {
    // An arbor that only held the ring has nothing left to do.
    next = { ...next, arbors: next.arbors.filter((a) => a.id !== part.ringId) };
    delete change.ringId;
  }
  return { ...next, parts: next.parts.map((p) => (p.id === id ? change : p)) };
};

export const planetary: SpecOf<'planetary'> = {
  label: 'Planetary gears',
  tool: {
    label: 'Planetary',
    shelf: 'Arbors and gears',
    kinds: MACHINES,
    usual: MACHINES,
    text: 'A large reduction in line with the arbor',
    words: 'epicyclic sun planet carrier reduction',
  },
  add: addPlanetary,
  links: ['outId', 'ringId'],
  numbers: {
    sun: [3, 1000],
    planet: [3, 1000],
    'step?': [3, 1000],
    planets: [1, 20],
    module: [1e-3, 1e3],
    width: [1e-4, 1e5],
  },
  choices: () => ({ 'held?': ['sun', 'ring', 'carrier', 'none'], 'material?': Object.keys(MATERIALS) }),
  halfHeight: (p) => p.width / 2,
  reach: (p) => (p.module * ringOfPlanetary(p)) / 2 + 3.4 * p.module,
  joints: (p) => {
    const [s, r] = [p.sun, ringFor(p)];
    const held = p.held ?? 'ring';
    const members = [
      { name: 'sun', body: p.arborId, k: s },
      { name: 'ring', body: p.ringId, k: r },
      { name: 'carrier', body: p.outId, k: -(s + r) },
    ];
    // A free ring without an arbor would only idle.
    if (held !== 'ring' && !p.ringId) return [];
    const terms = members.filter((m) => m.name !== held).map((m) => ({ body: m.body as string, k: m.k }));
    const [a, b] = terms;
    const joints: Joint[] = [
      {
        ...{ id: p.id, terms, efficiency: EFFICIENCY, part: p },
        phase: (to, other) => (a && b ? (to === b.body ? (-a.k / b.k) * other : (-b.k / a.k) * other) : 0),
      },
    ];
    const still = members.find((m) => m.name === held)?.body;
    if (still) joints.push({ id: `${p.id}/held`, terms: [{ body: still, k: 1 }], efficiency: 1, part: p });
    return joints;
  },
  review: (p, { say }) => {
    const teeth = p.sun + ringOfPlanetary(p);
    const largest = Math.max(p.planet, p.step ?? 0);
    const most = Math.floor(Math.PI / Math.asin(Math.min(1, (largest + 2) / (p.sun + p.planet))));
    if (p.planets > most)
      say('error', `The planets of ${p.name} touch each other. There is room for ${most}.`, p.id);
    else if (!p.step && teeth % p.planets !== 0) {
      const fits = [2, 3, 4, 5, 6].filter((n) => n <= most && teeth % n === 0);
      say(
        'error',
        `${p.planets} planets cannot be spaced evenly in ${p.name}, because sun and ring have ${teeth} teeth together. ${fits.length > 0 ? `Take ${fits.join(' or ')}, or change the teeth.` : 'Change the teeth.'}`,
        p.id,
      );
    }
  },
  fields: (p, design) => {
    const reduction = reductionOf(p);
    const teeth = { type: 'number', whole: true, buttons: true, min: 10, max: 100 } as const;
    const lines: Field<PlanetaryPart>[] = [
      { ...teeth, label: 'Sun teeth', value: p.sun, to: (sun: number) => ({ sun }) },
      { ...teeth, label: 'Planet teeth', value: p.planet, to: (planet: number) => ({ planet }) },
      { type: 'fact', label: 'Ring teeth', text: String(ringOfPlanetary(p)) },
      {
        ...teeth,
        label: 'Planets',
        value: p.planets,
        min: 2,
        max: 6,
        to: (planets: number) => ({ planets }),
      },
      {
        type: 'choice',
        ...{ label: 'Stands still', value: p.held ?? 'ring' },
        options: [
          { value: 'ring', label: 'The ring' },
          { value: 'sun', label: 'The sun' },
          { value: 'carrier', label: 'The carrier' },
          { value: 'none', label: 'Nothing, all three turn' },
        ],
        to: (v) => holding(p.id, v as Member | 'none'),
      },
      ...(reduction
        ? [
            {
              type: 'fact' as const,
              ...{ label: reduction.text },
              text: `${Number(reduction.ratio.toFixed(2))}:1`,
            },
          ]
        : []),
      {
        type: 'number',
        ...{ label: 'Module', value: p.module, unit: 'mm', min: 0.2, max: 10, step: 0.5 },
        to: (module) => ({ module }),
      },
      { type: 'number', ...fine(design), label: 'Width', value: p.width, to: (width) => ({ width }) },
      {
        type: 'choice',
        ...{ label: 'Material', value: p.material ?? '' },
        options: [
          { value: '', label: 'Steel, brass and nickel silver' },
          ...Object.entries(MATERIALS).map(([value, m]) => ({ value, label: m.name })),
        ],
        to: (v) => ({ material: v === '' ? undefined : (v as MaterialId) }),
      },
      {
        type: 'check',
        ...{ label: 'Stepped planets, with two gears each', value: p.step !== undefined },
        ...{
          deep: true,
          to: (on: boolean) => ({ step: on ? Math.max(10, Math.round(p.planet / 2)) : undefined }),
        },
      },
    ];
    if (p.step !== undefined)
      lines.push({
        ...{ ...teeth, label: 'Teeth that meet the ring', value: p.step, deep: true },
        to: (step: number) => ({ step }),
      });
    return lines;
  },
};

import {
  arborsAt,
  type GearSettings,
  type GearSpot,
  type Grip,
  gearSpot,
  linkedTo,
  NEW_ARBOR,
} from './compose';
import {
  type Arbor,
  arborLabel,
  arborOf,
  type Design,
  type Part,
  type Point,
  partsOn,
  sameSpot,
} from './design';
import { Train } from './train';

/** What a tool puts on an arbor. */
export type Load = Part['kind'];

export interface Choice {
  /** An arbor, or `NEW_ARBOR` for one of its own in the same line. */
  id: string;
  label: string;
  /** What it carries. */
  note: string;
}

export interface Target {
  /** The best one comes first. A click without a choice takes it. */
  choices: Choice[];
  at: Point;
}

/** How many steps an arbor is away from where the power comes in. */
function depths(design: Design, line: Arbor[]): Map<string, number> {
  const train = new Train(design);
  const steps = (id: string, seen = new Set<string>()): number => {
    const stage = design.parts.find((p) => p.kind === 'planetary' && p.outId === id);
    if (!stage || seen.has(id)) return 0;
    return 1 + steps(stage.arborId, seen.add(id));
  };
  return new Map(line.map((a) => [a.id, Math.max(train.path(a.id).length - 1, steps(a.id))]));
}

/** Arbors that a click could mean: usually one, several where they stand in line or cross. */
export function targetsAt(
  design: Design,
  load: Load,
  at: Point,
  within: number,
  /** What is selected. It comes before the others. */
  selected?: string,
): Target | null {
  const near = arborsAt(design, at, within);
  const [first] = near;
  if (!first) return null;
  const upright = near.find((a) => !a.lying);
  const line = near.filter((a) => a === first || a.lying || (upright && sameSpot(a, upright)));
  const others = line.filter((a) => a !== first);
  const part = design.parts.find((p) => p.id === selected);
  const chosen = part?.kind === 'planetary' ? part.outId : (part?.arborId ?? selected);
  const inline = line.filter((a) => sameSpot(a, first) && !a.lying);
  if (inline.length > 1) {
    const depth = depths(design, inline);
    // Power goes in at the start of the line. Everything else is more likely meant for its end.
    const way = load === 'motor' || load === 'spring' || load === 'weight' ? 1 : -1;
    const fits = (a: Arbor) => (a.hold === 'sleeve' ? 1 : 0);
    others.push(first);
    others.sort(
      (a, b) =>
        Number(a.lying !== undefined) - Number(b.lying !== undefined) ||
        fits(a) - fits(b) ||
        way * ((depth.get(a.id) ?? 0) - (depth.get(b.id) ?? 0)),
    );
  } else others.unshift(first);
  const ranked = others.sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen));
  const choices = ranked.map((a) => ({
    id: a.id,
    label: arborLabel(design, a),
    note: carried(design, a.id),
  }));
  if (upright) choices.push({ id: NEW_ARBOR, label: 'A new arbor in line', note: '' });
  const [lead] = ranked as [Arbor];
  return { choices, at: lead.lying ? at : { x: lead.x, y: lead.y } };
}

function carried(design: Design, id: string): string {
  const names = partsOn(design, id).map((p) => p.name);
  if (names.length === 0) return 'empty';
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ');
}

/**
 * Where a click with the gear tool puts the gear. On an arbor that already turns the gear's mate, it would lock,
 * so there it gets an arbor of its own in the same line: the shaft that comes back.
 */
export function gearTarget(
  design: Design,
  settings: GearSettings,
  at: Point,
  grip: Grip,
  selected?: string,
): { spot: GearSpot; target: Target | null } {
  const target = targetsAt(design, 'gear', at, grip.reach * 0.7, selected);
  const [first] = target?.choices ?? [];
  if (!target || !first) return { spot: gearSpot(design, settings, at, grip), target };
  const usual = gearSpot(design, settings, at, grip, first.id);
  const mate = design.parts.find((p) => p.id === usual.mates[0]);
  const part = design.parts.find((p) => p.id === selected);
  const asked = first.id === (part?.arborId ?? selected);
  if (mate && !asked && !arborOf(design, first.id).lying && linkedTo(design, first.id).has(mate.arborId)) {
    const own = gearSpot(design, settings, at, grip, NEW_ARBOR);
    if (own.mates.length > 0 && !own.clash) {
      const last = target.choices.at(-1) as Choice;
      return { spot: own, target: { ...target, choices: [last, ...target.choices.slice(0, -1)] } };
    }
  }
  return { spot: usual, target };
}

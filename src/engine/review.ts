import { tolerance } from './contact';
import {
  bodyOf,
  type Design,
  type GearPart,
  isGear,
  isSource,
  KITS,
  nameOf,
  type Part,
  partsOn,
  sourceOf,
} from './design';
import { cover, discsOf, overlap, type Staff, solidPlates, staffsOf, top } from './frame';
import { minTeethWithoutUndercut, PINION, rootRadius } from './gear';
import { plateDistance } from './outline';
import { specOf } from './parts';
import { ACTION_LIFT, canRun, escapementFor, gainOf, tooFar, usualSwing } from './regulator';
import { torqueOn, workOf } from './strength';
import { type Train, toothLoad } from './train';

/** Something an engineer would mark on the drawing. */
export interface Issue {
  level: 'error' | 'warning';
  text: string;
  /** What to select to look at it. */
  parts: string[];
}

/** Torque in every arbor when the design pulls as hard as it can. */
export function fullTorques(design: Design, train: Train): Map<string, number> {
  return new Map(
    workOf(design, train).flatMap(({ flow, stronger }) =>
      [...flow.through].map(([id, torque]) => [id, torque * stronger] as const),
    ),
  );
}

export function reviewOf(design: Design, train: Train): Issue[] {
  const issues: Issue[] = [];
  const say = (level: Issue['level'], text: string, ...parts: string[]) =>
    issues.push({ level, text, parts });
  const name = (id: string) => nameOf(design, id);
  const kit = KITS[design.kind];

  for (const c of train.contacts)
    if (c.fault) say('error', `${c.a.name} and ${c.b.name} ${c.fault.text}.`, c.a.id, c.b.id);

  clashes(design, train, say);

  for (const link of train.conflicts) {
    if (!('contact' in link.via)) {
      const { part } = link.via;
      say('error', `The train locks: ${part.name} joins two arbors that want different speeds.`, part.id);
      continue;
    }
    const { driver, driven } = link.via;
    if (link.efficiency <= 0)
      say('error', `${driver.name} cannot turn the worm. Drive the worm instead.`, driver.id, driven.id);
    else
      say(
        'error',
        `The train locks: ${driver.name} and ${driven.name} want different speeds.`,
        driver.id,
        driven.id,
      );
  }

  const plates = solidPlates(design);
  const loose: Staff[] = [];
  if (plates.length > 0)
    for (const s of staffsOf(design)) {
      // Arbors in line hold each other's ends.
      if (design.arbors.some((a) => a.id !== s.id && a.hold !== 'sleeve' && a.x === s.x && a.y === s.y))
        continue;
      const used = s.owner !== s.id || partsOn(design, s.id).length > 0;
      if (!used || s.hold === 'sleeve') continue;
      const [first] = s.bearings;
      if (s.hold === 'pivots' && first && s.bearings.length < 2) loose.push(s);
      else if (!first) say('warning', `${s.name} is not held by any plate.`, s.owner);
    }

  const [one, ...others] = loose;
  if (one && others.length === 0)
    say(
      'warning',
      `${one.name} is held only by ${one.bearings[0]?.name}. Add a bridge at its other end.`,
      one.owner,
    );
  else if (one)
    say(
      'warning',
      `${loose.length} arbors are held at one end only: ${loose.map((s) => s.name).join(', ')}. Add bridges at their other ends.`,
      ...loose.map((s) => s.owner),
    );

  const source = sourceOf(design);
  const sources = design.parts.filter(isSource);
  const gears = design.parts.filter(isGear);
  if (source)
    // A gear that waits for its clutch or shifter is where it should be.
    for (const g of gears)
      if (train.nodeOf(g).ratio === 0 && !sources.some((s) => train.couldReach(s.arborId, bodyOf(g))))
        say('warning', `Nothing drives ${g.name}.`, g.id);

  for (const g of gears) {
    if (g.profile !== 'watch' && g.type === 'spur' && g.teeth < minTeethWithoutUndercut(g.pressureAngle))
      say(
        'warning',
        `${g.name} has only ${g.teeth} teeth. Cut as an involute, their feet get thin. Use at least ${minTeethWithoutUndercut(g.pressureAngle)}, or the watch profile.`,
        g.id,
      );
    const arbor = design.arbors.find((a) => a.id === g.arborId);
    if (arbor && g.type !== 'internal' && g.type !== 'worm' && arbor.diameter / 2 > rootRadius(g) * 0.95)
      say(
        'error',
        `${arbor.name} is too thick for ${g.name}. It can be ${(rootRadius(g) * 1.7).toPrecision(2)} mm at most.`,
        arbor.id,
        g.id,
      );
  }
  if (train.conflicts.length === 0) {
    const works = workOf(design, train);
    for (const g of gears) {
      const { safety, stress } = toothLoad(g, g.type === 'worm' ? 0 : torqueOn(g, train, works));
      if (safety < 1.5)
        say(
          safety < 1 ? 'error' : 'warning',
          `The teeth of ${g.name} ${safety < 1 ? 'would break' : 'are near their limit'}: ${Math.round(stress)} MPa. Make them wider or larger, or use a stronger material.`,
          g.id,
        );
    }
  }

  for (const source of sources) {
    if (source.kind !== 'spring' && source.kind !== 'weight') continue;
    const home = train.mechanism(source.arborId);
    // Several barrels on one train are looked at together.
    if (home?.sources[0] !== source) continue;
    const escapement = escapementFor(design, train, source.arborId);
    const far = design.parts.find((p) => p.kind === 'escapement' && train.nodeOf(p).ratio === 0);
    if (!escapement && far)
      say('warning', `${source.name} does not reach ${far.name} yet.`, source.id, far.id);
    else if (!escapement) say('warning', `Nothing slows ${source.name} down. Add an escapement.`, source.id);
    else if (train.conflicts.length === 0) {
      const swing = usualSwing(train, escapement);
      if (tooFar(escapement, swing))
        say(
          'warning',
          `${source.name} is too strong: ${escapement.type === 'lever' ? 'the balance' : 'the pendulum'} swings too far and knocks. Take less torque or a heavier ${escapement.type === 'lever' ? 'balance' : 'bob'}.`,
          source.id,
          escapement.id,
        );
      if (!canRun(escapement, swing))
        say(
          'error',
          `${source.name} is too weak: ${escapement.type === 'lever' ? 'the balance' : 'the pendulum'} would stop. It needs a swing of more than ${Math.round(((ACTION_LIFT[escapement.type] / 2) * 180) / Math.PI)}° to each side.`,
          source.id,
          escapement.id,
        );
    }
  }
  for (const s of sources) {
    if (s.kind !== 'motor' && s.kind !== 'crank') continue;
    if (train.conflicts.length === 0 && train.steady(s) === 0)
      say(
        'error',
        `${s.name} is too weak to turn the load. Gear it down more, or give it more torque.`,
        s.id,
      );
    const forced = escapementFor(design, train, s.arborId);
    if (forced)
      say(
        'warning',
        `An escapement needs a mainspring or a weight. ${s.kind === 'motor' ? 'A motor' : 'A crank'} would only force it.`,
        forced.id,
      );
  }
  for (const p of design.parts) specOf(p).review?.(p, { design, train, say });

  for (const h of design.parts) {
    if (h.kind !== 'hand') continue;
    const ratio = train.ratio(h.arborId);
    if (ratio === 0) {
      if (source) say('warning', `Nothing drives ${h.name}.`, h.id);
      continue;
    }
    if (train.way(h.arborId) * (h.faces === 'up' ? -1 : 1) < 0)
      say('error', `${h.name} turns backwards. One more gear in between turns it around.`, h.id);
    const gain = gainOf(design, train, h);
    if (gain !== null && Math.abs(gain) > 60)
      say('warning', `${h.name} ${rate(gain)}. Change the teeth between it and the escapement.`, h.id);
  }
  // The same thing said twice helps nobody.
  const seen = new Set<string>();
  return issues.filter((i) => !seen.has(i.text) && seen.add(i.text));

  function rate(gain: number): string {
    const factor = gain / 86400 + 1;
    const times = factor > 1 ? factor : 1 / factor;
    const word = factor > 1 ? 'fast' : 'slow';
    if (times >= 1.05) return `runs ${Number(times.toPrecision(3))} times too ${word}`;
    const size = Math.abs(gain);
    const time = size < 120 ? `${Math.round(size)} seconds` : `${Math.round(size / 60)} minutes`;
    return `${gain > 0 ? 'gains' : 'loses'} ${time} a day`;
  }

  function clashes(d: Design, t: Train, tell: typeof say) {
    const discs = discsOf(d);
    const meshing = new Set(t.contacts.map((c) => c.id));
    const slack = kit.gap * 0.02;
    discs.forEach((a, i) => {
      for (const b of discs.slice(i + 1)) {
        if (a.partId === b.partId && a.staffId !== b.staffId) continue;
        if (overlap(a, b) <= slack) continue;
        if (a.staffId === b.staffId) {
          if (a.radius > 0 && b.radius > 0 && !nested(d, a.partId, b.partId))
            tell(
              'error',
              `${name(a.partId)} and ${name(b.partId)} are in the same place on their arbor.`,
              a.partId,
              b.partId,
            );
          continue;
        }
        if (meshing.has([a.partId, b.partId].sort().join('+'))) continue;
        if (cover(a, b, -tolerance(0.1)))
          tell('error', `${name(a.partId)} runs into ${name(b.partId)}.`, a.partId, b.partId);
      }
    });
    const staffs = staffsOf(d);
    for (const s of staffs)
      for (const disc of discs) {
        const same = disc.staffId === s.id || disc.partId === s.owner;
        const inLine = Math.hypot(disc.x - s.x, disc.y - s.y) < 1e-6;
        if (same || inLine || overlap(disc, { low: s.from, high: s.to }) <= slack) continue;
        const hole: typeof disc = {
          ...disc,
          partId: s.id,
          x: s.x,
          y: s.y,
          radius: s.diameter / 2,
          inner: undefined,
        };
        if (cover(disc, hole))
          tell('error', `${name(disc.partId)} runs into the arbor of ${s.name}.`, disc.partId, s.owner);
      }
    for (const p of solidPlates(d))
      for (const disc of discs)
        if (overlap(disc, { low: p.z, high: top(p) }) > slack && plateDistance(p, disc) < disc.radius) {
          const motor = d.parts.find((x) => x.id === disc.partId)?.kind;
          if (motor === 'motor' || motor === 'brake') continue;
          tell('error', `${name(disc.partId)} cuts into ${p.name}.`, disc.partId, p.id);
        }
  }
}

/** A mainspring lies in the drum that its own wheel is cut from. */
function nested(design: Design, a: string, b: string): boolean {
  const kinds = [a, b].map((id) => design.parts.find((p): p is Part => p.id === id)?.kind);
  return kinds.includes('spring') && kinds.includes('gear');
}

export const isPinion = (g: GearPart) => g.type !== 'worm' && g.teeth <= PINION;

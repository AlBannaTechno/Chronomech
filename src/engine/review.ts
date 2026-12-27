import { tips } from './build';
import { caseOf, outOfCase } from './case';
import { meet, outOfLine, platesMeet } from './compose';
import { tolerance } from './contact';
import {
  BASE,
  bodyOf,
  type Design,
  type GearPart,
  isEngine,
  isGear,
  isSource,
  KITS,
  nameOf,
  type Part,
  partsOn,
  sameSpot,
} from './design';
import { cover, mainPlate, overlap, type Staff, solidPlates, staffsOf, top } from './frame';
import { minTeethWithoutUndercut, PINION, rootRadius } from './gear';
import { wallClashes } from './housing';
import { allDiscs } from './inner';
import { dialFeet, isOpen, postClashes } from './openframe';
import { plateDistance, plateReach } from './outline';
import { inLineWithIt, specOf } from './parts';
import { sameLine } from './parts/place';
import {
  ACTION_LIFT,
  canRun,
  escapementFor,
  escapementPoints,
  gainOf,
  tooFar,
  usualSwing,
} from './regulator';
import { cutsPlate, solidsOf } from './solids';
import { DAYS, hoursPerDay, strengthFor, workOf } from './strength';
import { happens, ownerOf } from './strong/life';
import { supportOf } from './support';
import type { Train } from './train';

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

  for (const { arbor, host, off } of outOfLine(design))
    say(
      'warning',
      `${arbor.name} is ${Number(off.toFixed(2))} mm out of line with ${host.name}. Both pairs of gears between them need the same distance.`,
      arbor.id,
      host.id,
    );

  bearings(design, say);

  // What hangs in the air does nothing else that is worth a word.
  const sources = design.parts.filter(isSource).filter((s) => !train.isAdrift(s.arborId));
  const [source] = sources;
  const gears = design.parts.filter(isGear);
  if (source)
    // A gear that waits for its clutch or shifter is where it should be.
    for (const g of gears)
      if (
        train.nodeOf(g).ratio === 0 &&
        !train.isAdrift(bodyOf(g)) &&
        !sources.some((s) => train.couldReach(s.arborId, bodyOf(g)))
      )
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
        `${arbor.name} is too thick for ${g.name}. It can be ${Number((rootRadius(g) * 1.7).toPrecision(2))} mm at most.`,
        arbor.id,
        g.id,
      );
  }
  if (train.conflicts.length === 0) weakness(design, train, say);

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
    if (!isEngine(s)) continue;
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
        `An escapement needs a mainspring or a weight. ${s.name} would only force it.`,
        forced.id,
      );
  }
  for (const p of design.parts) specOf(p).review?.(p, { design, train, say });

  for (const h of design.parts) {
    if (h.kind !== 'hand') continue;
    const ratio = train.ratio(h.arborId);
    if (ratio === 0) {
      if (source && !train.isAdrift(h.arborId)) say('warning', `Nothing drives ${h.name}.`, h.id);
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
}

/** What would break or wear out before it has been of any use. */
function weakness(design: Design, train: Train, say: Say) {
  const perDay = hoursPerDay(design);
  const soon = strengthFor(design, train).weak.filter((w) => w.hours <= SOON * DAYS * perDay);
  const lists = [soon.filter((w) => w.hours === 0), soon.filter((w) => w.hours > 0)];
  lists.forEach((list, i) => {
    const [first] = list;
    if (!first) return;
    // The list of what gives way first has the others, each with what would help.
    const more = list.length - 1;
    const others =
      more > 0 ? ` ${more} more ${more === 1 ? 'thing does' : 'things do'} not last either.` : '';
    const helps = first.mode === 'heats' ? ' Take more starts or a larger module.' : '';
    say(
      i === 0 ? 'error' : 'warning',
      `${first.name}: ${happens(first, perDay)}.${helps}${others}`,
      ...new Set(list.map(ownerOf)),
    );
  });
}
/** Years. */
const SOON = 1;

type Say = (level: Issue['level'], text: string, ...parts: string[]) => void;

/** What would fall down or over. */
function bearings(design: Design, say: Say) {
  const air = supportOf(design);
  const base = mainPlate(design);
  for (const p of air.plates) say('error', `${p.name} hangs in the air. Nothing carries it.`, p.id);
  for (const id of air.arbors) {
    const own = partsOn(design, id);
    if (own.length === 0) continue;
    say(
      'error',
      `${nameOf(design, id)} hangs in the air${base ? ` beside ${base.name}` : ''}. Nothing holds it.`,
      id,
      ...own.map((p) => p.id),
    );
  }

  const loose: { staff: Staff; by: string }[] = [];
  const done = new Set<string>();
  const staffs = staffsOf(design).filter((s) => !s.empty && s.hold !== 'sleeve');
  for (const s of staffs) {
    if (done.has(s.id)) continue;
    // Arbors in line hold each other's ends, so the line needs a plate at each end as a whole.
    const line = staffs.filter((o) => sameSpot(o, s)).sort((a, b) => a.low - b.low);
    for (const o of line) done.add(o.id);
    const first = line.find((o) => o.bearings.length > 0);
    if (!first) continue;
    const places = new Set(line.flatMap((o) => o.bearings.map((b) => b.id)));
    if (places.size > 1 || line.every((o) => o.hold === 'post')) continue;
    const free = line.find((o) => o.bearings.length === 0) ?? first;
    loose.push({ staff: free, by: first.bearings[0]?.name ?? '' });
  }
  const [one, ...others] = loose;
  if (one && others.length === 0)
    say(
      'warning',
      `${one.staff.name} is held only by ${one.by}. Add a bridge or a plate at its other end.`,
      one.staff.owner,
    );
  else if (one)
    say(
      'warning',
      `${loose.length} arbors are held at one end only: ${loose.map((l) => l.staff.name).join(', ')}. Add bridges or a plate at their other ends.`,
      ...loose.map((l) => l.staff.owner),
    );
}

/** Things that would be in the same place. */
function clashes(design: Design, train: Train, say: Say) {
  const slack = KITS[design.kind].gap * 0.02;
  const name = (id: string) => nameOf(design, id);
  const meshing = new Set(train.contacts.map((c) => c.id));
  const discs = allDiscs(design);
  discs.forEach((a, i) => {
    for (const b of discs.slice(i + 1)) {
      if (a.partId === b.partId || a.mates?.includes(b.partId) || b.mates?.includes(a.partId)) continue;
      if (overlap(a, b) <= slack) continue;
      if (a.staffId === b.staffId) {
        if (a.radius > 0 && b.radius > 0 && !nested(design, a.partId, b.partId))
          say(
            'error',
            `${name(a.partId)} and ${name(b.partId)} are in the same place on their arbor.`,
            a.partId,
            b.partId,
          );
        continue;
      }
      if (meshing.has([a.partId, b.partId].sort().join('+'))) continue;
      if (cover(a, b, -tolerance(0.1)))
        say('error', `${name(a.partId)} runs into ${name(b.partId)}.`, a.partId, b.partId);
    }
  });
  const shaftName = (id: string, owner: string) =>
    id.endsWith('/lever') ? 'the lever' : id.endsWith('/balance') ? 'the balance staff' : name(owner);
  for (const s of staffsOf(design)) {
    if (s.empty) continue;
    for (const disc of discs) {
      if (disc.staffId === s.id || disc.partId === s.owner || sameSpot(disc, s)) continue;
      if (overlap(disc, { low: s.from, high: s.to }) <= slack) continue;
      const hole = { ...disc, x: s.x, y: s.y, radius: s.diameter / 2, inner: undefined };
      if (cover(disc, hole))
        say('error', `${name(disc.partId)} runs into ${shaftName(s.id, s.owner)}.`, disc.partId, s.owner);
    }
  }
  for (const p of solidPlates(design))
    for (const disc of discs)
      if (overlap(disc, { low: p.z, high: top(p) }) > slack && plateDistance(p, disc) < disc.radius)
        say('error', `${name(disc.partId)} cuts into ${p.name}.`, disc.partId, p.id);

  // What lies flat can meet anything, in any direction.
  const bodies = solidsOf(design);
  const lines = new Map(design.arbors.map((a) => [a.id, new Set(sameLine(design, a.id).map((b) => b.id))]));
  const inLine = (a: string, b: string) => lines.get(a)?.has(b) === true;
  bodies.forEach((a, i) => {
    for (const b of bodies.slice(i + 1)) {
      if (!a.lying && !b.lying) continue;
      if (a.id === b.id && !a.shaft && !b.shaft) continue;
      if (a.arborId === b.arborId) {
        if (a.shaft || b.shaft || Math.min(a.high, b.high) - Math.max(a.low, b.low) <= slack) continue;
        say('error', `${name(a.id)} and ${name(b.id)} are in the same place on their arbor.`, a.id, b.id);
      } else if (a.lying && b.lying && (a.shaft || b.shaft) && inLine(a.arborId, b.arborId)) {
        // One passes through the other, or they end where a part joins them.
      } else if (!meshing.has([a.id, b.id].sort().join('+')) && meet(a, b, slack))
        say('error', `${name(a.id)} runs into ${name(b.id)}.`, a.id, b.id);
    }
  });
  for (const p of solidPlates(design))
    for (const b of bodies)
      if (b.lying && cutsPlate(b, p, slack)) say('error', `${name(b.id)} cuts into ${p.name}.`, b.id, p.id);

  const walled = mainPlate(design)?.name ?? '';
  for (const id of wallClashes(design))
    say('error', `${name(id)} runs into the wall around ${walled}. Make the plate larger.`, id);

  if (tips(design))
    say(
      'warning',
      `${design.base?.name ?? 'The base'} is smaller than its feet. Make it wider or deeper.`,
      BASE,
    );
  for (const { id, plateId } of postClashes(design))
    say('error', `A post of ${name(plateId)} runs into ${name(id)}. Make the frame larger.`, id, plateId);
  for (const id of outOfCase(design))
    say('warning', `${name(id)} reaches out of the case. Make the main plate larger, or move it in.`, id);
  dials(design, say);
  for (const e of design.parts) {
    const home = design.arbors.find((a) => a.id === e.arborId);
    if (e.kind !== 'escapement' || e.type !== 'deadbeat' || !home) continue;
    const { lever } = escapementPoints(e);
    const pivot = { x: home.x + lever.x, y: home.y + lever.y };
    const plates = solidPlates(design);
    if (plates.length > 0 && plates.every((p) => plateDistance(p, pivot) > -home.diameter))
      say('warning', `The pivot of the anchor of ${e.name} lies outside the plates. Make them larger.`, e.id);
  }
  for (const p of design.parts)
    for (const id of inLineWithIt(p)) {
      const [own, other] = [p.arborId, id].map((a) => design.arbors.find((q) => q.id === a));
      if (own && other && !own.lying && !other.lying && !sameSpot(own, other))
        say('error', `${own.name} and ${other.name} have to stand in one line for ${p.name}.`, id, p.id);
    }
}

/** The dial and the hands have to be free, and in front. */
function dials(design: Design, say: Say) {
  const hands = design.parts.filter((p) => p.kind === 'hand');
  const dial = design.plates.find((p) => p.role === 'dial');
  const plates = solidPlates(design);
  if (dial)
    for (const p of plates)
      if (overlap({ low: dial.z, high: top(dial) }, { low: p.z, high: top(p) }) > 1e-6 && platesMeet(dial, p))
        say('error', `${dial.name} and ${p.name} are in the same place.`, dial.id, p.id);
  if (dial && isOpen(dial)) {
    if (plates.length > 0 && caseOf(design)?.holds !== dial.id && dialFeet(design).length < 2)
      say(
        'warning',
        `Nothing holds the ring of ${dial.name}. Put a case around it, or make the plate behind it larger.`,
        dial.id,
      );
    for (const p of design.parts)
      if (specOf(p).windows)
        say(
          'warning',
          `${p.name} is read through a window in the dial, and an open ring has none. Close the dial again.`,
          p.id,
          dial.id,
        );
  }
  for (const h of hands) {
    const home = design.arbors.find((a) => a.id === h.arborId);
    if (!home || h.kind !== 'hand') continue;
    const over = plates.find(
      (p) => plateDistance(p, home) < h.length && (h.faces === 'up' ? top(p) > h.at : p.z < h.at),
    );
    if (over)
      say(
        'error',
        `${over.name} covers ${h.name}. Place the hands again to bring them to the front.`,
        h.id,
        over.id,
      );
    if (dial && Math.hypot(home.x - dial.x, home.y - dial.y) + h.length > plateReach(dial) + 1e-6)
      say('warning', `${h.name} reaches past the edge of ${dial.name}. Make it shorter.`, h.id);
  }
}

/** A mainspring lies in the drum that its own wheel is cut from. */
function nested(design: Design, a: string, b: string): boolean {
  const kinds = [a, b].map((id) => design.parts.find((p): p is Part => p.id === id)?.kind);
  return kinds.includes('spring') && kinds.includes('gear');
}

export const isPinion = (g: GearPart) => g.type !== 'worm' && g.teeth <= PINION;

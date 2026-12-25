import { meet, outOfLine, platesMeet } from './compose';
import { tolerance } from './contact';
import {
  type Design,
  find,
  type GearPart,
  isGear,
  KITS,
  nameOf,
  type Part,
  type PlanetaryPart,
  partsOn,
  ringOfPlanetary,
  sameSpot,
  sourceOf,
} from './design';
import {
  cover,
  discsOf,
  lyingSpan,
  mainPlate,
  overlap,
  type Staff,
  solidPlates,
  staffsOf,
  top,
} from './frame';
import { minTeethWithoutUndercut, PINION, rootRadius } from './gear';
import { plateDistance, plateReach } from './outline';
import {
  ACTION_LIFT,
  canRun,
  escapementPoints,
  gainOf,
  senseOf,
  storeTorque,
  tooFar,
  usualSwing,
} from './regulator';
import { cutsPlate, solidsOf } from './solids';
import { along, axisOf } from './space';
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
  const source = sourceOf(design);
  if (!source || !train.root) return new Map();
  const ends = design.parts
    .filter((p) => p.kind === 'brake')
    .map((p) => ({ arborId: p.arborId, torque: p.torque }));
  if (source.kind === 'motor') return train.torques(ends);
  const escapement = find(design, 'escapement');
  if (!escapement || train.ratio(escapement.arborId) === 0) return new Map();
  const torque = storeTorque(source, 1) / train.perTorque(escapement.arborId);
  return train.torques([{ arborId: escapement.arborId, torque }]);
}

export function reviewOf(design: Design, train: Train): Issue[] {
  const issues: Issue[] = [];
  const say = (level: Issue['level'], text: string, ...parts: string[]) =>
    issues.push({ level, text, parts });

  for (const c of train.contacts)
    if (c.fault) say('error', `${c.a.name} and ${c.b.name} ${c.fault.text}.`, c.a.id, c.b.id);

  clashes(design, train, say);

  for (const link of train.conflicts) {
    if (!('contact' in link.via)) continue;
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

  const source = sourceOf(design);
  const gears = design.parts.filter(isGear);
  if (source)
    for (const g of gears)
      if (train.ratio(g.arborId) === 0) say('warning', `Nothing drives ${g.name}.`, g.id);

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
    const torques = fullTorques(design, train);
    for (const g of gears) {
      const { safety, stress } = toothLoad(g, torques.get(g.arborId) ?? 0);
      if (safety < 1.5)
        say(
          safety < 1 ? 'error' : 'warning',
          `The teeth of ${g.name} ${safety < 1 ? 'would break' : 'are near their limit'}: ${Math.round(stress)} MPa. Make them wider or larger, or use a stronger material.`,
          g.id,
        );
    }
  }

  const escapement = find(design, 'escapement');
  if (source?.kind === 'spring' || source?.kind === 'weight') {
    if (!escapement) say('warning', `Nothing slows ${source.name} down. Add an escapement.`, source.id);
    else if (train.ratio(escapement.arborId) === 0)
      say('warning', `${source.name} does not reach ${escapement.name} yet.`, source.id, escapement.id);
    else if (train.conflicts.length === 0) {
      const swing = usualSwing(design, train, escapement);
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
  if (source?.kind === 'motor' && train.conflicts.length === 0 && train.steady(source) === 0)
    say(
      'error',
      `${source.name} is too weak to turn the load. Gear it down more, or give it more torque.`,
      source.id,
    );
  if (source?.kind === 'motor' && escapement)
    say(
      'warning',
      'An escapement needs a mainspring or a weight. A motor would only force it.',
      escapement.id,
    );

  const sense = senseOf(design, train);
  for (const h of design.parts) {
    if (h.kind !== 'hand') continue;
    const ratio = train.ratio(h.arborId);
    if (ratio === 0) {
      if (source) say('warning', `Nothing drives ${h.name}.`, h.id);
      continue;
    }
    if (ratio * sense * (h.faces === 'up' ? -1 : 1) < 0)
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

type Say = (level: Issue['level'], text: string, ...parts: string[]) => void;

/** Arbors that would fall over. */
function bearings(design: Design, say: Say) {
  const plates = solidPlates(design);
  if (plates.length === 0) return;
  const loose: { staff: Staff; by: string }[] = [];
  const done = new Set<string>();
  const staffs = staffsOf(design).filter((s) => !s.empty && s.hold !== 'sleeve');
  for (const s of staffs) {
    if (done.has(s.id)) continue;
    // Arbors in line hold each other's ends, so the line needs a plate at each end as a whole.
    const line = staffs.filter((o) => sameSpot(o, s)).sort((a, b) => a.low - b.low);
    for (const o of line) done.add(o.id);
    const held = line.filter((o) => o.bearings.length > 0);
    const [first] = held;
    if (!first) {
      say('warning', `${s.name} is not held by any plate.`, s.owner);
      continue;
    }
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

  const base = mainPlate(design);
  for (const a of design.arbors) {
    if (!a.lying || partsOn(design, a.id).length === 0 || !base) continue;
    const { from, to } = lyingSpan(design, a);
    // It stands on two blocks, which need the plate under them.
    const spots = [0, 0.25, 0.5, 0.75, 1].filter((t) => {
      const [x, y] = along(axisOf(a), from + (to - from) * t);
      return plateDistance(base, { x, y }) < 0;
    });
    if (spots.length < 2) say('warning', `${a.name} has no plate under it to stand on.`, a.id);
  }
}

/** Things that would be in the same place. */
function clashes(design: Design, train: Train, say: Say) {
  const slack = KITS[design.kind].gap * 0.02;
  const name = (id: string) => nameOf(design, id);
  const meshing = new Set(train.contacts.map((c) => c.id));
  const discs = discsOf(design);
  discs.forEach((a, i) => {
    for (const b of discs.slice(i + 1)) {
      if (a.partId === b.partId && a.staffId !== b.staffId) continue;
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
  bodies.forEach((a, i) => {
    for (const b of bodies.slice(i + 1)) {
      if (!a.lying && !b.lying) continue;
      if (a.arborId === b.arborId) {
        if (a.shaft || b.shaft || Math.min(a.high, b.high) - Math.max(a.low, b.low) <= slack) continue;
        say('error', `${name(a.id)} and ${name(b.id)} are in the same place on their arbor.`, a.id, b.id);
      } else if (!meshing.has([a.id, b.id].sort().join('+')) && meet(a, b, slack))
        say('error', `${name(a.id)} runs into ${name(b.id)}.`, a.id, b.id);
    }
  });
  for (const p of solidPlates(design))
    for (const b of bodies)
      if (b.lying && cutsPlate(b, p, slack)) say('error', `${name(b.id)} cuts into ${p.name}.`, b.id, p.id);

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
  for (const p of design.parts) if (p.kind === 'planetary') stage(design, p, say);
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

/** Planets need room beside each other, and teeth that fit the sun and the ring at every place. */
function stage(design: Design, p: PlanetaryPart, say: Say) {
  const teeth = p.sun + ringOfPlanetary(p);
  const most = Math.floor(Math.PI / Math.asin(Math.min(1, (p.planet + 2) / (p.sun + p.planet))));
  if (p.planets > most)
    say('error', `The planets of ${p.name} touch each other. There is room for ${most}.`, p.id);
  else if (teeth % p.planets !== 0) {
    const fits = [2, 3, 4, 5, 6].filter((n) => n <= most && teeth % n === 0);
    say(
      'error',
      `${p.planets} planets cannot be spaced evenly in ${p.name}, because sun and ring have ${teeth} teeth together. ${fits.length > 0 ? `Take ${fits.join(' or ')}, or change the teeth.` : 'Change the teeth.'}`,
      p.id,
    );
  }
  const [sun, carrier] = [p.arborId, p.outId].map((id) => design.arbors.find((a) => a.id === id));
  if (sun && carrier && !sameSpot(sun, carrier))
    say(
      'error',
      `${sun.name} and ${carrier.name} have to stand in one line for ${p.name}.`,
      carrier.id,
      p.id,
    );
}

/** A mainspring lies in the drum that its own wheel is cut from. */
function nested(design: Design, a: string, b: string): boolean {
  const kinds = [a, b].map((id) => design.parts.find((p): p is Part => p.id === id)?.kind);
  return kinds.includes('spring') && kinds.includes('gear');
}

export const isPinion = (g: GearPart) => g.type !== 'worm' && g.teeth <= PINION;

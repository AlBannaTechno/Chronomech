import { Clockwork } from './clockwork';
import type { Drivetrain } from './drivetrain';
import { gearsMesh } from './drivetrain';
import { CLEARANCE, discsOf, shaftRadius, shaftSpan } from './layout';
import { type GearSpec, partsOf, type ShaftSpec } from './machine';
import { centreDistance } from './meshing';

export interface Issue {
  /** Errors stop the machine from working; notes are worth knowing. */
  level: 'error' | 'note';
  text: string;
  /** Ids of the parts involved. */
  parts: string[];
}

/** Below this count the usual cutter eats into the base of the tooth. */
const UNDERCUT_TEETH = 17;

/** Looks for everything that would stop the machine from being built or from turning. */
export function checkMachine(train: Drivetrain): Issue[] {
  const { machine } = train;
  const issues: Issue[] = [];
  const names = new Map(partsOf(machine).map((p) => [p.id, p.label]));
  const name = (id: string) => names.get(id) ?? id;
  const gearById = new Map(machine.gears.map((g) => [g.id, g]));
  const shaftById = new Map(machine.shafts.map((s) => [s.id, s]));
  const discs = discsOf(machine);

  discs.forEach((a, i) => {
    for (const b of discs.slice(i + 1)) {
      if (a.layer !== b.layer) continue;
      if (a.shaftId === b.shaftId) {
        issues.push({
          level: 'error',
          text: `${name(a.partId)} and ${name(b.partId)} share a layer on one shaft. Move one to another layer.`,
          parts: [a.partId, b.partId],
        });
        continue;
      }
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const ga = gearById.get(a.partId);
      const gb = gearById.get(b.partId);
      if (ga && gb) {
        if (gearsMesh(ga, shaftById.get(ga.shaftId) as ShaftSpec, gb, shaftById.get(gb.shaftId) as ShaftSpec))
          continue;
        if (nearMiss(ga, gb, distance)) {
          issues.push({
            level: 'error',
            text: `${name(ga.id)} and ${name(gb.id)} almost mesh. Drag one closer until it snaps.`,
            parts: [ga.id, gb.id],
          });
          continue;
        }
      }
      if (distance < a.radius + b.radius + CLEARANCE) {
        const sizes = ga && gb && ga.module !== gb.module;
        issues.push({
          level: 'error',
          text: sizes
            ? `${name(a.partId)} and ${name(b.partId)} touch, but their teeth are different sizes.`
            : `${name(a.partId)} and ${name(b.partId)} overlap.`,
          parts: [a.partId, b.partId],
        });
      }
    }
    for (const s of machine.shafts) {
      const span = shaftSpan(machine, s.id);
      const own = Math.hypot(s.x - a.x, s.y - a.y);
      if (own < 0.01 || a.layer < span.from || a.layer > span.to) continue;
      if (own < a.radius + shaftRadius(machine, s.id)) {
        const on = discs.find((d) => d.shaftId === s.id);
        issues.push({
          level: 'error',
          text: `The shaft of ${on ? name(on.partId) : 'another part'} runs through ${name(a.partId)}.`,
          parts: on ? [a.partId, on.partId] : [a.partId],
        });
      }
    }
  });

  for (const p of machine.planetaries) {
    const total = p.sunTeeth + p.planetTeeth;
    if ((2 * total) % p.planets !== 0) {
      issues.push({
        level: 'error',
        text: `${p.label} cannot be assembled: twice the sun and planet teeth (${2 * total}) must divide by ${p.planets}.`,
        parts: [p.id],
      });
    }
    if (total * Math.sin(Math.PI / p.planets) < p.planetTeeth + 2.5) {
      issues.push({ level: 'error', text: `The planets in ${p.label} hit each other.`, parts: [p.id] });
    }
  }

  if (train.conflicts.length > 0) {
    const parts = train.conflicts.flatMap((c) =>
      'mesh' in c.via ? [c.via.mesh.driver.id, c.via.mesh.driven.id] : [],
    );
    issues.push({
      level: 'error',
      text: 'The gears form a loop that fights itself, so nothing can turn.',
      parts,
    });
  }
  const { clock } = machine;
  if (train.reduction === null) {
    const text = clock
      ? 'The first wheel does not reach the escape wheel, so nothing keeps it ticking.'
      : 'The motor does not reach the brake yet.';
    issues.push({ level: 'error', text, parts: [] });
  } else if (clock) {
    const { gain } = new Clockwork(train).read();
    if (Math.abs(gain) > 60) {
      const amount =
        Math.abs(gain) >= 5400
          ? `${(Math.abs(gain) / 3600).toFixed(1)} hours`
          : `${Math.round(Math.abs(gain) / 60)} minutes`;
      const rate = 1 + gain / 86400;
      // Beyond a few hours a day, "gains 163 hours" says less than how fast the hands run.
      const effect =
        rate >= 1.5 || rate <= 0.67
          ? `the hands run ${(rate > 1 ? rate : 1 / rate).toFixed(1)} times too ${rate > 1 ? 'fast' : 'slowly'}`
          : `the hands ${gain > 0 ? 'gain' : 'lose'} ${amount} a day`;
      issues.push({
        level: 'note',
        text: `With these tooth counts ${effect}.`,
        parts: [],
      });
    }
  }

  for (const node of train.shafts) {
    if (node.ratio !== 0 || node.spec.id === machine.brake.shaftId) continue;
    const loose = discs.filter((d) => d.shaftId === node.spec.id).map((d) => d.partId);
    if (loose.length > 0) {
      issues.push({ level: 'note', text: `Nothing drives ${loose.map(name).join(' and ')}.`, parts: loose });
    }
  }
  // Clock pinions have always had few, thin leaves.
  for (const g of clock ? [] : machine.gears) {
    if (g.teeth < UNDERCUT_TEETH) {
      issues.push({
        level: 'note',
        text: `${g.label} has under ${UNDERCUT_TEETH} teeth, so they come out thin at the base.`,
        parts: [g.id],
      });
    }
  }
  return issues;
}

function nearMiss(a: GearSpec, b: GearSpec, distance: number): boolean {
  return a.module === b.module && Math.abs(distance - centreDistance(a, b)) < 1.5 * a.module;
}

import { describe, expect, it } from 'vitest';
import { standOf, updateBase } from '../src/engine/base';
import { buildAs, noFace, opened, seatAs } from '../src/engine/build';
import { caseAs, caseBox, caseOf, hasCrown, isOnCase, outOfCase, updateCase } from '../src/engine/case';
import { faceAs, remove, rename, updatePlate } from '../src/engine/compose';
import { CASE, type CaseStyle, type Design, type Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { fromFile, toFile } from '../src/engine/files/file';
import { partsList } from '../src/engine/files/parts';
import { boundsOf, mainPlate } from '../src/engine/frame';
import { handlesOf } from '../src/engine/handles';
import { dialFeet, isOpen, openingOf } from '../src/engine/openframe';
import { plateReach } from '../src/engine/outline';
import { PARTS } from '../src/engine/parts';
import { reviewOf } from '../src/engine/review';
import { Train } from '../src/engine/train';
import { typedBetween, typeIn } from '../src/engine/typing';
import { designSolid } from '../src/scene/print';
import { example } from './hand';

const watches = EXAMPLES.map((e) => [e.id, e.design] as const).filter(([, d]) => d.kind === 'watch');
const issues = (d: Design) => reviewOf(d, new Train(d));
const errors = (d: Design) => issues(d).filter((i) => i.level === 'error');
const speeds = (d: Design) => {
  const train = new Train(d);
  return d.arbors.map((a) => Number(train.ratio(a.id).toFixed(6)));
};
const dialOf = (d: Design) => d.plates.find((p) => p.role === 'dial');

describe('a case', () => {
  it.each(watches)('goes around %s and comes off again', (_, design) => {
    const bare = caseAs(design, 'none');
    for (const style of ['pocket', 'wrist'] as CaseStyle[]) {
      const cased = caseAs(bare, style);
      const [shell, plate] = [caseOf(cased), mainPlate(cased)];
      if (!shell || !plate) throw new Error('No case');
      expect(shell.inner).toBeGreaterThanOrEqual(plateReach(plate) - 1e-9);
      const [box, whole] = [caseBox(cased), boundsOf(cased)];
      if (!box || !whole) throw new Error('No size');
      expect(whole.top).toBeGreaterThanOrEqual(box.top);
      expect(errors(cased)).toEqual(errors(bare));
      expect(speeds(cased)).toEqual(speeds(bare));
      expect(remove(cased, [CASE])).toEqual(bare);
      expect(fromFile(toFile(cased))).toEqual({ design: cased });
      expect(partsList(cased).some((r) => r.what === 'Watch case')).toBe(true);
      expect(JSON.stringify(designSolid(cased, new Train(cased)).corners)).not.toMatch(/null/);
    }
  });

  it('grows with its movement and keeps the thickness that was typed', () => {
    const design = caseAs(example('watch'), 'pocket');
    const plate = mainPlate(design);
    const shell = caseOf(design);
    if (!plate || !shell || plate.shape.type !== 'round') throw new Error('No case');
    const thick = typeIn(design, CASE, 'Thickness', 2);
    expect(caseOf(thick)?.outer).toBeCloseTo(shell.inner + 2);
    const large = updatePlate(thick, plate.id, {
      shape: { ...plate.shape, radius: plate.shape.radius + 5 },
    });
    expect(caseOf(large)?.inner).toBeGreaterThan(shell.inner + 3);
    expect(isOnCase(shell, { x: shell.x + shell.outer - 0.1, y: shell.y }, 0.01)).toBe(true);
    expect(isOnCase(shell, shell, 0.01)).toBe(false);
  });

  it('has a handle, a name, and lines that the player can type in', () => {
    const design = caseAs(example('watch'), 'pocket');
    const [wall] = handlesOf(design, CASE);
    expect(wall?.numbers[0]?.label).toBe('Thickness');
    const pulled = wall?.pull(1, 0.1) as Design;
    expect(typedBetween(design, pulled, CASE)).toMatchObject({ label: 'Thickness' });
    expect(typedBetween(design, caseAs(design, 'wrist'), CASE)).toMatchObject({
      ...{ label: 'Made for', value: 'wrist' },
    });
    expect(rename(design, CASE, 'My case').case?.name).toBe('My case');
  });

  it('keeps the crown on its outside', () => {
    const crowned = watches.map(([, d]) => caseAs(d, 'none')).filter(hasCrown);
    expect(crowned.length).toBeGreaterThan(0);
    const far = (d: Design) => {
      const crown = d.parts.find((p): p is Extract<Part, { kind: 'crown' }> => p.kind === 'crown');
      const [arbor, plate] = [d.arbors.find((a) => a.id === crown?.arborId), mainPlate(d)];
      if (!crown || !arbor || !plate) throw new Error('No crown');
      const a = (crown.direction * Math.PI) / 180;
      return Math.hypot(
        arbor.x + crown.length * Math.cos(a) - plate.x,
        arbor.y + crown.length * Math.sin(a) - plate.y,
      );
    };
    for (const design of crowned) {
      const cased = caseAs(design, 'wrist');
      expect(far(cased)).toBeGreaterThan(caseOf(cased)?.outer as number);
      const thick = updateCase(cased, { wall: 4 });
      expect(far(thick)).toBeGreaterThan(caseOf(thick)?.outer as number);
      expect(caseAs(cased, 'none')).toEqual(design);
    }
  });

  it('says when something reaches out of it', () => {
    const design = example('first-pocket');
    expect(outOfCase(design)).toEqual([]);
    const plate = mainPlate(design);
    const dial = dialOf(design);
    if (!plate || !dial) throw new Error('No plate');
    const small = [plate.id, dial.id].reduce(
      (d, id) => updatePlate(d, id, { shape: { type: 'round', radius: 8 } }),
      design,
    );
    expect(outOfCase(small).length).toBeGreaterThan(0);
    expect(issues(small).some((i) => i.text.includes('out of the case'))).toBe(true);
  });
});

describe('the dial of a watch', () => {
  // The tourbillon has its wheels where the gears behind the hands would go, and the review says so.
  const turnable = watches.filter(([id, d]) => dialOf(d) && !noFace(d) && id !== 'tourbillon');
  it('says why it stays when something else is read on it', () => {
    expect(noFace(example('automatic'))).toContain('Date');
    expect(noFace(example('watch'))).toBeNull();
  });
  it.each(turnable)('can go to the other side of %s and back', (_, design) => {
    const start = faceAs(design, 'behind');
    const over = faceAs(start, 'over');
    const dial = dialOf(over);
    if (!dial) throw new Error('No dial');
    for (const p of over.plates) if (p !== dial) expect(dial.z).toBeGreaterThan(p.z);
    expect(errors(over).length).toBeLessThanOrEqual(errors(start).length);
    const back = faceAs(over, 'behind');
    expect((dialOf(back)?.z ?? 0) < (mainPlate(back)?.z ?? 0)).toBe(true);
    expect(errors(back).length).toBeLessThanOrEqual(errors(start).length);
    expect(new Set(back.parts.map((p) => p.name))).toEqual(new Set(start.parts.map((p) => p.name)));
  });

  it('is an open ring that a case or thin feet hold', () => {
    const wall = example('first-wall');
    const dial = dialOf(wall);
    if (!dial) throw new Error('No dial');
    expect(isOpen(dial)).toBe(true);
    expect(openingOf(wall, dial)).toBeGreaterThan(0);
    expect(dialFeet(wall).length).toBeGreaterThanOrEqual(2);
    const pocket = example('first-pocket');
    expect(dialFeet(pocket)).toEqual([]);
    expect(caseOf(pocket)?.holds).toBe(dialOf(pocket)?.id);
    const closed = opened(wall, dial.id, false);
    expect(isOpen(dialOf(closed) as typeof dial)).toBe(false);
  });

  it('says that an open ring has no window for the date', () => {
    const date = watches.map(([, d]) => d).find((d) => d.parts.some((p) => PARTS[p.kind].windows));
    const dial = date && dialOf(date);
    if (!date || !dial) throw new Error('No watch with a date');
    const open = opened(date, dial.id, true);
    expect(issues(open).some((i) => i.text.includes('window in the dial'))).toBe(true);
  });
});

describe('a round base', () => {
  it('is as deep as it is wide, and carries a cased watch on one leg', () => {
    const stand = standOf(example('first-pocket'));
    if (!stand) throw new Error('No base');
    expect(stand.legs).toHaveLength(1);
    expect(stand.front - stand.back).toBeCloseTo(stand.right - stand.left);
    expect(handlesOf(example('first-pocket'), 'base').map((h) => h.key)).toEqual(['width', 'air']);
  });

  it('puts a board behind a pendulum, or legs under it', () => {
    const design = example('first-wall');
    expect(standOf(design)?.board).toBeDefined();
    const legs = updateBase(design, { board: false });
    expect(standOf(legs)?.board).toBeUndefined();
    expect(standOf(legs)?.legs.length).toBeGreaterThan(0);
    const again = seatAs(seatAs(buildAs(design, 'plates'), 'flat'), 'base');
    expect(standOf(again)?.board).toBeDefined();
  });
});

import { describe, expect, it } from 'vitest';
import { changeBetween } from '../src/engine/changes';
import {
  addArbor,
  addMotor,
  addPlate,
  gearSettings,
  gearSpot,
  layArbor,
  moveBy,
  moveToArbor,
  placeGear,
  remove,
  rename,
  updatePart,
} from '../src/engine/compose';
import { type Design, emptyDesign } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import {
  after,
  before,
  branch,
  madeAt,
  noteOf,
  pack,
  stamp,
  unnamed,
  unpack,
  write,
} from '../src/state/steps';
import { linesOf } from '../src/ui/History';

const base = { ...emptyDesign('machine'), id: 'd1' };
const { design: withArbor, id: arborId } = addArbor(base, { x: 0, y: 0 });
const { design: withMotor, id: motorId } = addMotor(withArbor, arborId);
const { design: withGear, id: gearId } = placeGear(
  withMotor,
  gearSpot(withMotor, gearSettings(withMotor), { x: 200, y: 0 }, { reach: 5, grid: 10 }),
);
const text = (a: Design, b: Design) => changeBetween(a, b).text;

describe('names of the steps', () => {
  it('says what was done in plain words', () => {
    expect(text(base, withArbor)).toBe('Added Arbor 1');
    expect(text(base, withMotor)).toBe('Added Motor');
    expect(text(withMotor, withGear)).toBe('Added Gear 1');
    expect(text(withGear, remove(withGear, [gearId]))).toBe('Deleted Gear 1');
    expect(text(withGear, updatePart(withGear, gearId, { teeth: 40 }))).toBe('Gear 1: 60 to 40 teeth');
    expect(text(withGear, updatePart(withGear, gearId, { material: 'steel' }))).toBe(
      'Gear 1: material bronze to hardened steel',
    );
    expect(text(withGear, updatePart(withGear, motorId, { rpm: 1000 }))).toBe('Motor: speed 3000 to 1000');
    expect(text(withGear, rename(withGear, gearId, 'Big one'))).toBe('Renamed Gear 1 to Big one');
    expect(text(withGear, { ...withGear, name: 'Mixer' })).toBe('Named it Mixer');
    expect(text(withGear, moveToArbor(withGear, gearId, arborId))).toBe('Moved Gear 1 to Arbor 1');
    const moved = moveBy(withGear, { arbors: new Set([arborId]), plates: new Set() }, 5, 0);
    expect(text(withGear, moved)).toBe('Moved Motor');
    expect(text(withGear, layArbor(withGear, arborId, true))).toBe('Laid down Motor');
    expect(text(withGear, { ...withGear, hidden: [gearId] })).toBe('Hid Gear 1');
    expect(text(withGear, addPlate(withGear, { type: 'round', radius: 100 }, { x: 0, y: 0 }).design)).toBe(
      'Added Main plate',
    );
  });

  it('makes one line of what is done several times in a row', () => {
    const teeth = [61, 62, 63].map((n) => updatePart(withGear, gearId, { teeth: n }));
    const all = [withMotor, withGear, ...teeth];
    all.forEach((d, i) => {
      stamp(d, 1e12 + i * 1000);
    });
    expect(linesOf(all, 4).map((l) => [l.text, l.index])).toEqual([
      ['How it was before', 0],
      ['Added Gear 1', 1],
      ['Gear 1: 60 to 63 teeth', 4],
    ]);
    // Where one stands in between, that place stays visible.
    expect(linesOf(all, 3).map((l) => l.index)).toEqual([0, 1, 3, 4]);
  });
});

describe('keeping the steps', () => {
  const steps = { past: [base, withArbor, withMotor], future: [updatePart(withGear, gearId, { teeth: 40 })] };

  it('gives back every version with its time', () => {
    stamp(withArbor, 1234567);
    const text = pack(steps, withGear);
    const back = unpack(text, JSON.parse(JSON.stringify(withGear)));
    expect(back).toEqual(JSON.parse(JSON.stringify(steps)));
    expect(madeAt(back.past[1] as Design)).toBe(1234567);
  });

  it('writes what does not change once', () => {
    const big = (EXAMPLES.find((e) => e.id === 'watch') as (typeof EXAMPLES)[number]).design;
    const past = Array.from({ length: 200 }, (_, i) => ({
      ...big,
      arbors: big.arbors.map((a, j) => (j === i % big.arbors.length ? { ...a, x: a.x + i / 100 } : a)),
    }));
    expect(pack({ past, future: [] }, big).length).toBeLessThan(120_000);
  });

  it('keeps every step, however many there are', () => {
    const past = Array.from({ length: 3000 }, (_, i) => updatePart(withGear, gearId, { at: i / 100 }));
    const back = unpack(pack({ past, future: [] }, withGear), withGear);
    expect(back.past).toEqual(past);
  });

  it('keeps what was done, and the same steps for a copy', () => {
    const acts = [{ do: 'press' as const, label: 'Lay flat' }];
    write(withArbor, { acts, chapter: { title: 'One', text: 'Two' } });
    const back = unpack(pack(steps, withGear), withGear);
    expect(noteOf(back.past[1] as Design)).toEqual({ acts, chapter: { title: 'One', text: 'Two' } });
    const copy = { ...withGear, id: 'd2', name: 'Copy' };
    const other = unpack(pack(unnamed(steps), copy), copy);
    expect(other.past.map((d) => d.id)).toEqual([undefined, undefined, undefined]);
    expect(noteOf(other.past[1] as Design).acts).toEqual(acts);
  });

  it('keeps going when a design was changed elsewhere, or the steps are damaged', () => {
    const other = updatePart(withGear, gearId, { teeth: 77 });
    expect(unpack(pack(steps, withGear), other).past).toHaveLength(5);
    for (const bad of [null, '', '{', '{"now":0,"pool":[],"versions":[[0,3,[],[],[],[]]]}'])
      expect(unpack(bad, withGear)).toEqual({ past: [], future: [] });
  });
});

describe('going back and doing something else', () => {
  const other = updatePart(withGear, gearId, { teeth: 33 });
  // Two steps back from the gear, and then a motor of another speed.
  const past = branch({ past: [base], future: [withMotor, withGear] }, withArbor);
  const all = [...past, other];

  it('loses nothing', () => {
    expect(past).toEqual([base, withArbor, withMotor, withGear, withArbor]);
    const back = unpack(pack({ past, future: [] }, other), other);
    expect(back.past).toHaveLength(5);
    expect(before([...back.past, other], 4)).toBe(0);
  });
  it('undoes and redoes along the way that was taken last', () => {
    expect(before(all, 5)).toBe(4);
    expect(before(all, 4)).toBe(0);
    expect(after(all, 0)).toBe(1);
    expect(after(all, 1)).toBe(5);
    expect(after(all, 4)).toBe(5);
    expect(after(all, 2)).toBe(3);
  });
  it('says so in the list', () => {
    expect(linesOf(all, 5).map((l) => l.text)).toEqual([
      ...['Empty sheet', 'Added Arbor 1', 'Added Motor', 'Added Gear 1'],
      ...['Back to: Added Arbor 1', expect.stringMatching(/^Added/)],
    ]);
  });
});

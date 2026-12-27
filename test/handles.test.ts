import { describe, expect, it } from 'vitest';
import {
  gearSettings,
  partnersOf,
  placeGear,
  remove,
  spanOf,
  stretchTo,
  updatePart,
} from '../src/engine/compose';
import { arborOf, type Design, halfHeight, isGear, type Part, reach } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { type Handle, handlesOf, pulled, sized, slid } from '../src/engine/handles';
import { reviewOf } from '../src/engine/review';
import { supportOf } from '../src/engine/support';
import { gearTarget } from '../src/engine/target';
import { Train } from '../src/engine/train';

const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;
const car = EXAMPLES.find((e) => e.design.name === 'Five-speed car gearbox')?.design as Design;
const named = (d: Design, name: string) => {
  const found = [...d.arbors, ...d.plates, ...d.parts].find((i) => i.name === name);
  if (!found) throw new Error(name);
  return found;
};
const part = (d: Design, name: string) => named(d, name) as Part;
const handle = (d: Design, name: string, key: string): Handle => {
  const found = handlesOf(d, named(d, name).id).find((h) => h.key.startsWith(key));
  if (!found) throw new Error(`${name} has no ${key}`);
  return found;
};
const errors = (d: Design) => reviewOf(d, new Train(d)).filter((i) => i.level === 'error');

describe('handles of every thing', () => {
  it('has them for each kind of part, and every pull gives a sound design', () => {
    const seen = new Set<string>();
    const without: string[] = [];
    for (const { design } of EXAMPLES)
      for (const thing of [...design.plates, ...design.arbors, ...design.parts]) {
        const kind = 'kind' in thing ? `${thing.kind} ${'type' in thing ? thing.type : ''}` : '';
        const lies = 'arborId' in thing && arborOf(design, thing.arborId).lying !== undefined;
        if (kind && seen.has(`${kind} ${lies}`)) continue;
        seen.add(`${kind} ${lies}`);
        const list = handlesOf(design, thing.id);
        if (list.every((h) => h.what === 'slide')) without.push(thing.name);
        expect(new Set(list.map((h) => h.key)).size, thing.name).toBe(list.length);
        for (const h of list)
          for (const by of [-1, 1]) {
            const far = 'kind' in thing ? Math.max(reach(thing), halfHeight(thing)) * 0.2 : 5;
            const next = pulled(design, h, by * far, 0.01);
            expect(JSON.stringify(next), `${thing.name} ${h.key}`).not.toMatch(/null|NaN/);
            for (const n of h.numbers)
              expect(Number.isFinite(n.value), `${thing.name} ${n.label}`).toBe(true);
          }
      }
    // Works behind a dial are as large as the dial leaves them room, and a hook as large as its wheels ask for.
    expect(without).toEqual(['Winding crown', 'Chronograph', 'Striking work', 'Alarm', 'Train']);
  });

  it('goes where the pointer goes', () => {
    for (const { design } of EXAMPLES)
      for (const p of design.parts)
        for (const h of handlesOf(design, p.id)) {
          if (h.what !== 'rim' || p.kind === 'belt' || p.kind === 'chain') continue;
          const by = reach(p) * 0.25;
          const next = h.pull(by, 0.001).parts.find((q) => q.id === p.id) as Part;
          const tooth = isGear(p) ? p.module : 0;
          expect(Math.abs(reach(next) - reach(p) - by), `${p.name} in ${design.name}`).toBeLessThan(
            by * 0.35 + tooth,
          );
        }
  });

  it('leaves alone what is locked', () => {
    const shaft = named(car, 'Layshaft').id;
    expect(handlesOf({ ...car, locked: [shaft] }, shaft)).toEqual([]);
    expect(handlesOf({ ...car, locked: [shaft] }, part(car, 'Layshaft 1').id)).toEqual([]);
  });
});

describe('the ends of an arbor', () => {
  const shaft = named(car, 'Layshaft').id;

  it('stretches to one side, and the other end stays', () => {
    const was = spanOf(car, shaft);
    const next = pulled(car, handle(car, 'Layshaft', 'from'), 30, 1);
    expect(spanOf(next, shaft)?.to).toBe(was?.to);
    expect(spanOf(next, shaft)?.from).toBeCloseTo((was?.from ?? 0) - 30, 0);
    expect(errors(next)).toEqual([]);
  });

  it('never ends inside of a gear, and goes back to its own length', () => {
    const short = stretchTo(car, shaft, 'from', 40);
    expect(spanOf(short, shaft)?.from).toBe(-100);
    const long = stretchTo(car, shaft, 'from', -150);
    const usual = spanOf(car, shaft)?.from ?? 0;
    expect(arborOf(stretchTo(long, shaft, 'from', usual + 0.2, 0.5), shaft).from).toBeUndefined();
  });

  it('takes the ground along when it leaves the plate', () => {
    const next = pulled(car, handle(car, 'Layshaft', 'from'), 200, 1);
    const width = (d: Design) => {
      const { shape } = named(d, 'Housing') as Design['plates'][number];
      return shape.type === 'rect' ? shape.width : 0;
    };
    expect(width(next)).toBeGreaterThan(width(car));
    expect(supportOf(next).arbors.size).toBe(0);
  });

  it('stretches a standing one as well', () => {
    const d = example('gearbox');
    const arbor = d.arbors.find((a) => !a.lying) as Design['arbors'][number];
    const was = spanOf(d, arbor.id);
    const next = pulled(d, handle(d, arbor.name, 'to'), 12, 1);
    expect(spanOf(next, arbor.id)?.to).toBeCloseTo((was?.to ?? 0) + 12, 0);
    expect(spanOf(next, arbor.id)?.from).toBe(was?.from);
  });
});

describe('gears on a lying arbor', () => {
  it('slides one with its mate, or alone', () => {
    const slide = handle(car, 'Layshaft 5', 'slide');
    const both = pulled(car, slide, 6, 1);
    expect([part(both, 'Layshaft 5').at, part(both, 'Gear 5').at]).toEqual([57, 57]);
    const one = pulled(car, slide, 6, 1, false);
    expect([part(one, 'Layshaft 5').at, part(one, 'Gear 5').at]).toEqual([57, 51]);
  });

  it('draws a gear without a mate to where it meets one', () => {
    const far = pulled(car, handle(car, 'Layshaft 4', 'slide'), -40, 1, false);
    expect(part(far, 'Layshaft 4').at).toBe(-133);
    expect(part(pulled(far, handle(far, 'Layshaft 4', 'slide'), 38, 1), 'Layshaft 4').at).toBe(-93);
  });

  it('makes a shaft of a fixed length longer for a gear that leaves it', () => {
    const shaft = named(car, 'Layshaft').id;
    const set = stretchTo(car, shaft, 'from', -110);
    const next = pulled(set, handle(set, 'Layshaft 4', 'slide'), -60, 1, false);
    expect(spanOf(next, shaft)?.from).toBeLessThan(-160);
  });

  it('offers the gear that is missing, with the right teeth', () => {
    const shaft = named(car, 'Layshaft').id;
    expect(partnersOf(car, shaft)).toEqual([]);
    const bare = remove(car, [part(car, 'Layshaft 4').id]);
    const [first, ...others] = partnersOf(bare, shaft);
    expect(others).toEqual([]);
    expect(first?.mate.name).toBe('Gear 4');
    expect(first?.spot.gear).toMatchObject({ teeth: 37, at: -93, module: 2.5 });
    if (!first) return;
    const made = placeGear(bare, first.spot).design;
    expect(errors(made)).toEqual([]);
    expect(new Train(made).conflicts).toEqual([]);
  });

  it('counts teeth at the rim', () => {
    const rim = handle(car, 'Layshaft 4', 'rim');
    const next = rim.pull(2.5, 1);
    expect(part(next, 'Layshaft 4')).toMatchObject({ teeth: 39 });
    expect(rim.numbers[1]?.to(100).parts.find((p) => p.name === 'Layshaft 4')).toMatchObject({ teeth: 40 });
  });

  it('takes from the mate what one gets, where the two shafts share other pairs', () => {
    const next = pulled(car, handle(car, 'Layshaft 3', 'rim'), 2.5, 1);
    expect(part(next, 'Layshaft 3')).toMatchObject({ teeth: 35 });
    expect(part(next, 'Gear 3')).toMatchObject({ teeth: 25 });
    expect(named(next, 'Output shaft')).toEqual(named(car, 'Output shaft'));
    expect(errors(next)).toEqual([]);
  });

  it('brings a shaft between two others back to where it meets both', () => {
    for (const name of ['Reverse idler', 'Layshaft reverse', 'Reverse']) {
      const next = pulled(car, handle(car, name, 'rim'), 1.25, 1);
      expect(errors(next), name).toEqual([]);
      expect(new Train(next).contacts.filter((c) => !c.fault).length, name).toBe(7);
    }
  });

  it('keeps every machine in mesh when a gear gets one tooth more', () => {
    const running = (d: Design) => new Train(d).contacts.filter((c) => !c.fault).length;
    for (const { design } of EXAMPLES)
      for (const gear of design.parts.filter(isGear)) {
        if (gear.type === 'worm') continue;
        const next = updatePart(design, gear.id, { teeth: gear.teeth + 1 });
        expect(running(next), `${design.name}: ${gear.name}`).toBe(running(design));
      }
  });

  it('puts a gear past the end of the shaft that is selected, and the shaft grows', () => {
    const shaft = named(car, 'Layshaft').id;
    const bare = remove(car, [part(car, 'Layshaft 4').id]);
    const settings = { ...gearSettings(bare, 'spur'), teeth: 30, module: 2.5 };
    const at = { x: -150, y: -73 };
    const grip = { reach: 8, grid: 1 };
    expect(gearTarget(bare, settings, at, grip).spot.arborId).toBeUndefined();
    const { spot } = gearTarget(bare, settings, at, grip, shaft);
    expect(spot).toMatchObject({ arborId: shaft, clash: false });
    const made = placeGear(bare, spot);
    expect((made.design.parts.find((p) => p.id === made.id) as Part).at).toBeCloseTo(-150, 0);
    expect(spanOf(made.design, shaft)?.from).toBeLessThan(-157);
  });

  it('answers to keys: a tooth more, a size less, a step along the shaft', () => {
    const gear = part(car, 'Layshaft 4').id;
    expect(part(sized(car, gear, 1), 'Layshaft 4')).toMatchObject({ teeth: 38 });
    expect(named(sized(car, named(car, 'Layshaft').id, -1), 'Layshaft')).toMatchObject({ diameter: 11.5 });
    expect(part(slid(car, gear, [2, 0], true) as Design, 'Gear 4').at).toBe(-91);
    expect(slid(car, gear, [0, 2], true)).toBeNull();
  });
});

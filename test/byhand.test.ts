import { describe, expect, it } from 'vitest';
import {
  addArbor,
  addBridge,
  addPlate,
  defaultMaterial,
  defaultWidth,
  type GearSettings,
  gearSettings,
  type Made,
  placeGear,
  setDirection,
  updateArbor,
  updatePart,
} from '../src/engine/compose';
import { arborOf, type Design, emptyDesign, isGear, type Kind, type Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { mainPlate, staffsOf } from '../src/engine/frame';
import { reviewOf } from '../src/engine/review';
import { gearTarget, targetsAt } from '../src/engine/target';
import { Train } from '../src/engine/train';
import type { Tool } from '../src/state/store';
import { adderOf } from '../src/ui/place';

const RAD = Math.PI / 180;

/** Clicks and panel fields, as the drawing handles them: whole pixels, a grid, and no knowledge of ids. */
class Hand {
  design: Design;
  selected: string | undefined;
  constructor(
    kind: Kind,
    /** Pixels in a millimetre. */
    readonly k: number,
    readonly grid: number,
  ) {
    this.design = emptyDesign(kind);
  }

  private pixel(x: number, y: number) {
    return { x: Math.round(x * this.k) / this.k, y: Math.round(y * this.k) / this.k };
  }
  private take(made: Made) {
    this.design = made.design;
    this.selected = made.id;
    return made.id;
  }
  private get grip() {
    return { reach: 14 / this.k, grid: this.grid };
  }

  round(radius: number, x = 0, y = 0) {
    return this.take(addPlate(this.design, { type: 'round', radius }, { x, y }));
  }
  rect(width: number, height: number, x = 0, y = 0) {
    return this.take(addPlate(this.design, { type: 'rect', width, height }, { x, y }));
  }

  /** The gear tool, with what is set in its panel. */
  gear(patch: Partial<GearSettings> & { teeth: number }, x: number, y: number) {
    const base = gearSettings(this.design, patch.type ?? 'spur');
    const { type, teeth, module } = { ...base, ...patch };
    const usual = {
      width: defaultWidth(this.design, type, teeth, module),
      material: defaultMaterial(this.design, type, teeth),
    };
    const settings = { ...base, ...usual, ...patch };
    const { spot } = gearTarget(this.design, settings, this.pixel(x, y), this.grip, this.selected);
    expect(spot.clash, `${teeth} teeth at ${x}, ${y}`).toBe(false);
    return this.take(placeGear(this.design, spot));
  }

  /** A click just outside the rim of a gear, in some direction. */
  beside(mateId: string, degrees: number, patch: Partial<GearSettings> & { teeth: number }) {
    const mate = this.part(mateId);
    if (!isGear(mate)) throw new Error('Not a gear');
    const home = arborOf(this.design, mate.arborId);
    const r = (mate.module * (mate.teeth + 2)) / 2 + 6 / this.k;
    const [x, y] = [home.x + r * Math.cos(degrees * RAD), home.y + r * Math.sin(degrees * RAD)];
    this.selected = undefined;
    const id = this.gear({ ...patch, match: true }, x, y);
    const train = new Train(this.design);
    // A pixel can be a degree off next to a small gear, so the direction is typed.
    const lying = arborOf(this.design, this.part(id).arborId).lying;
    if (!lying) this.design = setDirection(this.design, this.part(id).arborId, degrees);
    expect(
      train.contacts.some((c) => !c.fault && [c.a.id, c.b.id].sort().join() === [id, mateId].sort().join()),
    ).toBe(true);
    return id;
  }

  /** Any other tool, on what stands at a point. */
  tool(name: Tool, x: number, y: number) {
    const tool = adderOf(name);
    if (!tool) throw new Error(`No tool "${name}"`);
    const target = targetsAt(this.design, tool.load, this.pixel(x, y), this.grip.reach, this.selected);
    if (target?.choices[0]) return this.take(tool.add(this.design, target.choices[0].id));
    const made = addArbor(this.design, { x, y });
    return this.take(tool.add(made.design, made.id));
  }

  bridge(...points: [number, number][]) {
    const held = points.map(([x, y]) => {
      const staff = staffsOf(this.design).find((s) => Math.hypot(s.x - x, s.y - y) < this.grip.reach);
      if (!staff) throw new Error(`Nothing to hold at ${x}, ${y}`);
      return staff.id;
    });
    const made = addBridge(this.design, held);
    if (made) this.take(made);
  }

  part(id: string): Part {
    const part = this.design.parts.find((p) => p.id === id);
    if (!part) throw new Error(`No part "${id}"`);
    return part;
  }
  at(id: string): [number, number] {
    const { x, y } = arborOf(this.design, this.part(id).arborId);
    return [x, y];
  }
  type(id: string, patch: Partial<Part>) {
    this.design = updatePart(this.design, id, patch, true);
  }
}

/**
 * Everything but the ids and names, in an order that does not depend on when it was made. Another order can
 * stack wheels in another way. Then the levels are left out, and what looks for a free place by itself.
 */
function plain(design: Design, levels = true) {
  const arbor = (id: string) => {
    const { x, y, hold, lying, from, to } = arborOf(design, id);
    return !levels && hold === 'post' ? { hold } : { x, y, hold, lying, from, to };
  };
  const near = (v: unknown): unknown =>
    typeof v === 'number'
      ? Number(v.toFixed(1)) + 0
      : Array.isArray(v)
        ? v.map(near)
        : v && typeof v === 'object'
          ? Object.fromEntries(
              Object.entries(v)
                .filter(([k, w]) => w !== undefined && (levels || !['at', 'balanceAt', 'z'].includes(k)))
                .map(([k, w]) => [k, near(w)])
                .sort(([a], [b]) => String(a).localeCompare(String(b))),
            )
          : v;
  const list = (items: unknown[]) => items.map((i) => JSON.stringify(near(i))).sort();
  return {
    parts: list(
      design.parts.map(({ id: _id, name: _name, arborId, ...rest }) => ({
        ...rest,
        ...('outId' in rest ? { outId: arbor(rest.outId) } : {}),
        on: arbor(arborId),
      })),
    ),
    plates: list(
      design.plates.map(({ id: _id, name: _name, ...rest }) =>
        levels ? rest : { role: rest.role, thickness: rest.thickness },
      ),
    ),
    arbors: design.arbors.length,
  };
}
const issues = (design: Design) => reviewOf(design, new Train(design)).map((i) => i.text);
const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;

const same = (hand: Hand, id: string, levels = true) => {
  expect(issues(hand.design)).toEqual([]);
  expect(plain(hand.design, levels)).toEqual(plain(example(id), levels));
};

describe('the planetary gearbox by hand', () => {
  it('from the plate up', () => {
    const h = new Hand('machine', 3, 5);
    h.round(90);
    h.tool('motor', 0, 0);
    h.selected = undefined;
    h.tool('planetary', 0, 0);
    h.selected = undefined;
    h.tool('planetary', 0, 0);
    h.selected = undefined;
    const load = h.tool('brake', 0, 0);
    h.type(load, { torque: 4 });
    h.round(90);
    same(h, 'planetary');
  });
  it('with the plates last', () => {
    const h = new Hand('machine', 3, 5);
    h.tool('planetary', 0, 0);
    h.tool('planetary', 0, 0);
    const load = h.tool('brake', 0, 0);
    h.selected = undefined;
    h.tool('motor', 0, 0);
    h.type(load, { torque: 4 });
    h.round(90);
    h.round(90);
    same(h, 'planetary');
  });
});

describe('the helical gearbox by hand', () => {
  it('from the motor on', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(360, 190);
    h.tool('motor', -110, 0);
    const g1 = h.gear({ type: 'helical', teeth: 20, module: 2, width: 18, material: 'steel' }, -110, 0);
    const g2 = h.beside(g1, 0, { type: 'helical', teeth: 70, width: 16 });
    const g3 = h.gear({ type: 'helical', teeth: 20, module: 2.5, width: 24, material: 'steel' }, ...h.at(g2));
    const g4 = h.beside(g3, 0, { type: 'helical', teeth: 64, width: 22 });
    h.type(h.tool('brake', ...h.at(g4)), { torque: 3 });
    h.rect(360, 190);
    same(h, 'gearbox');
  });
  it('with the cover first and the motor last', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(360, 190);
    h.rect(360, 190);
    const g1 = h.gear({ type: 'helical', teeth: 20, module: 2, width: 18, material: 'steel' }, -110, 0);
    const g2 = h.beside(g1, 0, { type: 'helical', teeth: 70, width: 16 });
    const g3 = h.gear({ type: 'helical', teeth: 20, module: 2.5, width: 24, material: 'steel' }, ...h.at(g2));
    const g4 = h.beside(g3, 0, { type: 'helical', teeth: 64, width: 22 });
    h.type(h.tool('brake', ...h.at(g4)), { torque: 3 });
    h.tool('motor', -110, 0);
    same(h, 'gearbox');
  });
});

describe('the worm and bevel drive by hand', () => {
  /** Its ends are typed before the load goes on. */
  const output = (h: Hand, flat: string) => {
    h.design = updateArbor(h.design, h.part(flat).arborId, { from: 25, to: 150 });
    const [x, y] = h.at(flat);
    h.type(h.tool('brake', x + 110, y), { torque: 6 });
  };
  it('from the wheel on', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(380, 240);
    const wheel = h.gear({ teeth: 40, module: 2.5, width: 20 }, -60, 20);
    h.type(wheel, { at: 50 });
    const worm = h.beside(wheel, 270, { type: 'worm', teeth: 2, material: 'steel' });
    const upright = h.gear(
      { type: 'bevel', teeth: 24, module: 3, width: 16, material: 'steel' },
      ...h.at(wheel),
    );
    h.type(upright, { at: 72 });
    const flat = h.beside(upright, 0, { type: 'bevel', teeth: 36, width: 16 });
    h.selected = worm;
    const [x, y] = h.at(worm);
    h.tool('motor', x - 30, y);
    output(h, flat);
    h.rect(140, 140, -60, 20);
    same(h, 'angle');
  });
  it('with the worm last and the top plate early', () => {
    const h = new Hand('machine', 3, 5);
    h.rect(380, 240);
    const wheel = h.gear({ teeth: 40, module: 2.5, width: 20 }, -60, 20);
    h.type(wheel, { at: 50 });
    h.rect(140, 140, -60, 20);
    const upright = h.gear(
      { type: 'bevel', teeth: 24, module: 3, width: 16, material: 'steel' },
      ...h.at(wheel),
    );
    h.type(upright, { at: 72 });
    const flat = h.beside(upright, 0, { type: 'bevel', teeth: 36, width: 16 });
    output(h, flat);
    const worm = h.beside(wheel, 270, { type: 'worm', teeth: 2, material: 'steel' });
    h.tool('motor', ...h.at(worm));
    same(h, 'angle');
  });
});

describe('the wall clock by hand', () => {
  const train = (h: Hand) => {
    const steel = { width: 9, material: 'steel' } as const;
    const pinion = h.gear({ teeth: 8, module: 1, ...steel }, 0, 0);
    const great = h.beside(pinion, 200, { teeth: 96 });
    const wheel = h.gear({ teeth: 96, module: 0.8 }, 0, 0);
    const third = h.beside(wheel, 60, { teeth: 8, ...steel });
    const thirdWheel = h.gear({ teeth: 80, module: 0.7 }, ...h.at(third));
    const last = h.beside(thirdWheel, 155, { teeth: 8, ...steel });
    return { great, last };
  };
  it('from the plate up', () => {
    const h = new Hand('clock', 4, 1);
    h.round(90);
    const { great, last } = train(h);
    h.tool('escapement', ...h.at(last));
    h.tool('weight', ...h.at(great));
    h.round(90);
    h.selected = undefined;
    h.tool('hands', 0, 0);
    same(h, 'clock');
  });
  it('with the hands before the front plate', () => {
    const h = new Hand('clock', 4, 1);
    h.round(90);
    const { great, last } = train(h);
    h.tool('weight', ...h.at(great));
    h.selected = undefined;
    h.tool('hands', 0, 0);
    h.round(90);
    h.tool('escapement', ...h.at(last));
    same(h, 'clock');
  });
});

describe('the watch by hand', () => {
  const steel = { width: 0.8, material: 'steel' } as const;
  const train = (h: Hand) => {
    const pinion = h.gear({ teeth: 10, module: 0.16, ...steel }, 0, 0);
    const barrel = h.beside(pinion, 125, { teeth: 80 });
    return { pinion, barrel };
  };
  const going = (h: Hand) => {
    const wheel = h.gear({ teeth: 80, module: 0.11 }, 0, 0);
    const third = h.beside(wheel, 10, { teeth: 10, ...steel });
    const thirdWheel = h.gear({ teeth: 75, module: 0.1 }, ...h.at(third));
    const fourth = h.beside(thirdWheel, 262, { teeth: 10, ...steel });
    const fourthWheel = h.gear({ teeth: 80, module: 0.09 }, ...h.at(fourth));
    const last = h.beside(fourthWheel, 235, { teeth: 8, ...steel });
    return { third, fourth, last };
  };
  const bridges = (h: Hand, own: { barrel: string; third: string; fourth: string; last: string }) => {
    h.bridge(h.at(own.barrel));
    h.bridge([0, 0], h.at(own.third), h.at(own.fourth));
    h.bridge(h.at(own.last));
    for (const name of ['Lever', 'Balance']) {
      const staff = staffsOf(h.design).find((s) => s.name === name);
      if (staff) h.bridge([staff.x, staff.y]);
    }
  };
  it('from the plate up', () => {
    const h = new Hand('watch', 25, 0.1);
    h.round(15);
    const { barrel } = train(h);
    h.tool('spring', ...h.at(barrel));
    h.selected = undefined;
    const rest = going(h);
    h.tool('escapement', ...h.at(rest.last));
    bridges(h, { barrel, ...rest });
    h.selected = undefined;
    h.tool('hands', 0, 0);
    same(h, 'watch');
  });
  it('with the hands and the plate early and the spring last', () => {
    const h = new Hand('watch', 25, 0.1);
    const { barrel } = train(h);
    h.selected = undefined;
    h.tool('hands', 0, 0);
    h.round(15);
    h.selected = undefined;
    const rest = going(h);
    h.tool('escapement', ...h.at(rest.last));
    h.tool('spring', ...h.at(barrel));
    bridges(h, { barrel, ...rest });
    expect(mainPlate(h.design)?.shape).toEqual({ type: 'round', radius: 15 });
    same(h, 'watch', false);
  });
});

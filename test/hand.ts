import { expect } from 'vitest';
import {
  addArbor,
  addBridge,
  addPlate,
  defaultMaterial,
  defaultWidth,
  type GearSettings,
  gearSettings,
  gearSpot,
  layArbor,
  type Made,
  NEW_ARBOR,
  placeGear,
  remove,
  setDirection,
  updateArbor,
  updatePart,
} from '../src/engine/compose';
import { arborOf, type Design, emptyDesign, isGear, type Kind, type Part } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { mainPlate, staffsOf } from '../src/engine/frame';
import { adderOf, arborFor } from '../src/engine/hand';
import { fillIn, specOf } from '../src/engine/parts';
import { reviewOf } from '../src/engine/review';
import { grounded, withFloor } from '../src/engine/support';
import { gearTarget, targetsAt } from '../src/engine/target';
import { Train } from '../src/engine/train';
import type { Tool } from '../src/state/store';

export const RAD = Math.PI / 180;

/** Clicks and panel fields, as the drawing handles them: whole pixels, a grid, and no knowledge of ids. */
export class Hand {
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
    this.design = grounded(this.design, made.design);
    this.selected = made.id;
    return made.id;
  }
  /** The first thing that is placed comes with a plate, as in `placeAt`. */
  private floor(x: number, y: number) {
    this.design = withFloor(this.design, { x, y });
  }
  /** Deletes the plate that came with the first part, to draw another one. */
  unplate() {
    const base = mainPlate(this.design);
    if (base) this.design = remove(this.design, [base.id]);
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
    this.floor(x, y);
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
    this.floor(x, y);
    const target = targetsAt(this.design, tool.load, this.pixel(x, y), this.grip.reach, this.selected);
    if (target?.choices[0]) return this.take(tool.add(this.design, target.choices[0].id));
    const made = addArbor(this.design, { x, y });
    return this.take(tool.add(made.design, made.id));
  }

  /** The arbor tool. */
  arbor(x: number, y: number) {
    this.floor(x, y);
    return this.take(addArbor(this.design, this.pixel(x, y)));
  }
  /** The panel of an arbor: lying flat, in a direction and at a height. */
  lie(arborId: string, angle: number, z: number) {
    this.design = updateArbor(layArbor(this.design, arborId, true), arborId, { lying: { angle, z } });
    return arborId;
  }
  /** The X and Y fields of an arbor. */
  move(arborId: string, x: number, y: number) {
    this.design = grounded(this.design, updateArbor(this.design, arborId, { x, y }));
    return arborId;
  }
  /** Any tool, on an arbor that is clicked in the list or in the section. */
  on(name: Tool, arborId: string) {
    const tool = adderOf(name);
    if (!tool) throw new Error(`No tool "${name}"`);
    return this.take(tool.add(this.design, arborId));
  }
  /** The gear tool, on an arbor that is clicked in the list. */
  gearOn(arborId: string, patch: Partial<GearSettings> & { teeth: number }) {
    const settings = { ...gearSettings(this.design, patch.type ?? 'spur'), ...patch };
    const at = arborOf(this.design, arborId);
    const spot = gearSpot(this.design, settings, at, { reach: 0, grid: 0 }, arborId);
    return this.take(placeGear(this.design, spot));
  }
  /** An arbor that came with a part, such as the output of a clutch. */
  arborOf(partId: string, key: string) {
    return String((this.part(partId) as unknown as Record<string, unknown>)[key]);
  }

  /** A tool that joins two arbors, with a click on each. An empty spot gets an arbor of its own. */
  link(name: Tool, from: [number, number], to: [number, number]) {
    const tool = adderOf(name);
    if (!tool?.join) throw new Error(`"${name}" does not join two arbors`);
    this.selected = undefined;
    this.floor(...from);
    const pick = ([x, y]: [number, number], first: string | null) => {
      const target = targetsAt(this.design, tool.load, this.pixel(x, y), this.grip.reach, this.selected);
      const found = target?.choices[0]?.id;
      if (found && found !== NEW_ARBOR) return found;
      return this.take(arborFor(this.design, target?.at ?? { x, y }, first));
    };
    const first = pick(from, null);
    this.selected = first;
    const second = pick(to, first);
    expect(tool.refuse?.(this.design, first, second) ?? null).toBeNull();
    return this.take(tool.join(this.design, first, second));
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
  /** Types something into the line of the panel with this name. */
  set(id: string, label: string, value: number | string | boolean) {
    this.design = fillIn(this.design, id, label, value);
  }
  type(id: string, patch: Partial<Part>) {
    this.design = updatePart(this.design, id, patch, true);
  }
}

/**
 * Everything but the ids and names, in an order that does not depend on when it was made. Another order can
 * stack wheels in another way. Then the levels are left out, and what looks for a free place by itself.
 */
export function plain(design: Design, levels = true) {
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
      design.parts.map((part) => {
        const { id: _id, name: _name, arborId, ...rest } = part;
        const links = (specOf(part).links ?? []).filter((key) => key in part);
        const others = links.map((key) => [key, arbor(String(part[key as keyof Part]))]);
        return {
          ...rest,
          ...Object.fromEntries(others),
          on: arbor(arborId),
        };
      }),
    ),
    plates: list(
      design.plates.map(({ id: _id, name: _name, ...rest }) =>
        levels ? rest : { role: rest.role, thickness: rest.thickness },
      ),
    ),
    arbors: design.arbors.length,
  };
}
export const issues = (design: Design) => reviewOf(design, new Train(design)).map((i) => i.text);
export const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;

export const same = (hand: Hand, id: string, levels = true) => {
  expect(issues(hand.design)).toEqual([]);
  expect(plain(hand.design, levels)).toEqual(plain(example(id), levels));
};

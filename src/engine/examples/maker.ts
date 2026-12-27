import {
  addBridge,
  defaultMaterial,
  defaultWidth,
  type GearSettings,
  gearSettings,
  layArbor,
  type Made,
  remove,
  rename,
  setDirection,
  stretchTo,
  updateArbor,
  updatePart,
  updatePlate,
} from '../compose';
import {
  type Arbor,
  arborOf,
  type Design,
  emptyDesign,
  type GearPart,
  isGear,
  KITS,
  type Kind,
  nameOf,
  type Part,
  type Plate,
  type Point,
  sameSpot,
} from '../design';
import { lyingSpan, staffsOf } from '../frame';
import {
  type Click,
  click,
  drawnPlate,
  gripAt,
  type InHand,
  type Placed,
  settleAt,
  type Tool,
  useOn,
} from '../hand';
import { adviceFor } from '../join';
import { fillIn } from '../parts';
import type { Act, Chapter, Step } from '../steps';
import { grounded, supportOf } from '../support';
import { driverOf, Train } from '../train';

type Value = number | string | boolean;
type Teeth = Partial<GearSettings> & { teeth: number };
/** A name for what is new, or one for it and one for the arbor that it is on. */
type Names = string | [name: string | undefined, arbor: string];
const DEG = Math.PI / 180;

/**
 * Builds an example as a person does it: clicks at whole pixels of a drawing that is zoomed in so far, a grid that
 * snaps, and one line of a panel at a time. Every change goes through the same functions as in the app, and every
 * version that comes of it is kept, so that the whole way can be played. Whatever it cannot do, a person could
 * not do either.
 */
export class Maker {
  design: Design;
  /** What is selected, as after a click in the app. */
  selected: string | undefined;
  private readonly made: Step[];
  private acts: Act[] = [];
  private next: Chapter | undefined;

  constructor(
    kind: Kind,
    name: string,
    /** Pixels in a millimetre. */
    readonly k: number,
  ) {
    this.design = emptyDesign(kind, name);
    this.made = [{ design: this.design, acts: [] }];
  }

  /** Every version, the empty sheet first. */
  get steps(): Step[] {
    return this.made;
  }

  /** What the steps from here on are about. */
  chapter(title: string, text: string) {
    this.next = { title, text };
  }

  // ---------------------------------------------------------------- how the app takes a change over

  /** As `edit` in the store: what is new gets ground under it, and the version is one step. */
  private edit(changed: Design, act?: Act) {
    if (act) this.acts.push(act);
    if (changed === this.design) return;
    this.design = grounded(this.design, changed);
    this.made.push({
      ...{ design: this.design, acts: this.acts },
      ...(this.next ? { chapter: this.next } : {}),
    });
    this.acts = [];
    this.next = undefined;
  }
  private take(made: Made, act: Act, name?: Names) {
    this.edit(made.design, act);
    this.selected = made.id;
    const [own, arbor] = typeof name === 'string' ? [name] : (name ?? []);
    if (own) this.name(made.id, own);
    if (arbor) this.name(this.arborOf(made.id), arbor);
    return made.id;
  }

  private pixel(x: number, y: number): Point {
    return { x: Math.round(x * this.k) / this.k, y: Math.round(y * this.k) / this.k };
  }
  private get how(): Click {
    const grip = gripAt(this.design, this.k, true, false);
    const staffs = staffsOf(this.design);
    return { grip, menu: null, wish: null, settle: (p) => settleAt(staffs, p, 9 / this.k, grip.grid) };
  }
  private hand(tool: Tool, gear = gearSettings(this.design), first: string | null = null): InHand {
    return { tool, gear, first, selected: this.selected };
  }
  private click(hand: InHand, x: number, y: number): Placed {
    const at = this.pixel(x, y);
    const placed = click(this.design, at, hand, this.how);
    if (!placed) throw new Error(`Nothing comes of "${hand.tool}" at ${x}, ${y}`);
    if (placed.as === 'refused') throw new Error(placed.why);
    return placed;
  }

  // ---------------------------------------------------------------- the frame

  /** Draws a plate with a drag. What the grid does not allow is typed afterwards. */
  round(radius: number, name?: string, x = 0, y = 0) {
    const id = this.plate('plate', { x, y }, { x: x + radius, y }, name);
    return this.fit(id, { Diameter: radius * 2 });
  }
  rect(width: number, height: number, name?: string, x = 0, y = 0) {
    // As far as the next lines of the grid, which are the same way out on all sides.
    const { grid } = this.how.grip;
    const out = (size: number) => Math.ceil(size / 2 / grid - 1e-6) * grid;
    const [w, h] = [out(width), out(height)];
    const id = this.plate('rect', { x: x - w, y: y + h }, { x: x + w, y: y - h }, name);
    return this.fit(id, { Width: width, Height: height, X: x, Y: y });
  }
  private plate(tool: 'plate' | 'rect', start: Point, end: Point, name?: string) {
    const { settle } = this.how;
    const [from, to] = [settle(start), settle(end)];
    return this.take(drawnPlate(this.design, tool, from, to), { do: 'draw', tool, from, to }, name);
  }
  private fit(id: string, size: Record<string, number>) {
    const { x, y, shape } = this.design.plates.find((p) => p.id === id) as Plate;
    const now: Record<string, number> = {
      ...{ X: x, Y: y },
      ...(shape.type === 'round' ? { Diameter: shape.radius * 2 } : {}),
      ...(shape.type === 'rect' ? { Width: shape.width, Height: shape.height } : {}),
    };
    return this.set(id, Object.fromEntries(Object.entries(size).filter(([k, v]) => now[k] !== v)));
  }

  /** The bridge tool: a click on every arbor that it holds, then Enter. */
  bridge(name: string, ...points: [number, number][]) {
    const { reach } = this.how.grip;
    const held = points.map(([x, y]) => {
      const staff = staffsOf(this.design).find((s) => Math.hypot(s.x - x, s.y - y) < reach);
      if (!staff) throw new Error(`Nothing to hold at ${x}, ${y}`);
      return staff;
    });
    const made = addBridge(
      this.design,
      held.map((s) => s.id),
    );
    if (!made) throw new Error('A bridge has to hold something');
    return this.take(made, { do: 'bridge', at: held.map(({ x, y }) => ({ x, y })) }, name);
  }

  // ---------------------------------------------------------------- tools

  /** The gear tool, with what is set in its panel. */
  gear(patch: Teeth, x: number, y: number, name?: Names) {
    const gear = this.settings(patch);
    const placed = this.click(this.hand('gear', gear), x, y);
    if (placed.as !== 'made') throw new Error('No gear');
    const act: Act = { do: 'click', tool: 'gear', gear, at: this.pixel(x, y), selected: this.selected };
    return this.take(placed, act, name);
  }
  /** What the panel of the gear tool holds after these lines were typed. The rest follows from the teeth. */
  private settings(patch: Teeth): GearSettings {
    const usual = gearSettings(this.design, patch.type ?? 'spur');
    const { type, teeth, module } = { ...usual, ...patch };
    offered(this.design, module);
    return {
      ...usual,
      width: defaultWidth(this.design, type, teeth, module),
      material: defaultMaterial(this.design, type, teeth),
      ...patch,
    };
  }

  /** A click just outside the rim of a gear, in some direction, so that the new one meshes with it. */
  beside(mateId: string, degrees: number, patch: Teeth, name?: Names) {
    const mate = this.part(mateId);
    if (!isGear(mate)) throw new Error('Not a gear');
    const home = arborOf(this.design, mate.arborId);
    const r = (mate.module * (mate.teeth + 2)) / 2 + 6 / this.k;
    this.selected = undefined;
    const id = this.gear(
      { ...patch, match: true },
      home.x + r * Math.cos(degrees * DEG),
      home.y + r * Math.sin(degrees * DEG),
      name,
    );
    const train = this.train();
    const meets = train.contacts.some(
      (c) => !c.fault && [c.a.id, c.b.id].includes(id) && [c.a.id, c.b.id].includes(mateId),
    );
    if (!meets) throw new Error(`${name ?? id} does not mesh`);
    // A pixel can be a degree off next to a small gear, so the direction is typed.
    if (!arborOf(this.design, this.arborOf(id)).lying) this.direct(id, degrees);
    return id;
  }
  /** The line "Direction from" in the panel of a gear, or of its arbor. */
  direct(id: string, degrees: number) {
    const driver = driverOf(this.design, this.train(), this.arborOf(id));
    if (!driver) throw new Error(`Nothing drives ${id} yet, so it has no direction`);
    if (Math.abs(((driver.angle - degrees + 540) % 360) - 180) < 1e-6) return;
    this.edit(setDirection(this.design, this.arborOf(id), degrees), {
      ...{ do: 'type', id, label: `Direction from ${driver.driver.name}`, value: degrees },
    });
  }

  /** The arbor tool. */
  arbor(x: number, y: number, name?: string) {
    const placed = this.click(this.hand('arbor'), x, y);
    if (placed.as !== 'made') throw new Error('No arbor');
    const act: Act = { do: 'click', tool: 'arbor', at: this.pixel(x, y), selected: this.selected };
    return this.take(placed, act, name);
  }
  /** The lines in the panel of an arbor that lay it flat, in a direction and at a height. */
  lie(id: string, angle: number, height: number) {
    this.set(id, { Stands: 'lying' });
    const { lying } = arborOf(this.design, id);
    if (lying?.angle !== angle) this.set(id, { Direction: angle });
    if (lying?.z !== height) this.set(id, { Height: height });
    return id;
  }
  /** Where an arbor ends, in its panel. */
  ends(id: string, from: number, to: number) {
    return this.set(id, { 'Near end': from, 'Far end': to });
  }
  /** Escape, or a click beside everything. */
  free() {
    this.selected = undefined;
  }

  /** Any other tool, with a click on what stands at a point. */
  tool(tool: Tool, x: number, y: number, name?: Names) {
    const placed = this.click(this.hand(tool), x, y);
    if (placed.as !== 'made') throw new Error(`"${tool}" takes two arbors`);
    const act: Act = { do: 'click', tool, at: this.pixel(x, y), selected: this.selected };
    return this.take(placed, act, name);
  }
  /** Any other tool, on an arbor that is clicked in the list of parts. */
  on(tool: Tool, arborId: string, name?: Names) {
    const placed = useOn(this.design, arborId, this.hand(tool));
    if (placed?.as !== 'made') throw new Error(`"${tool}" cannot go there`);
    return this.take(placed, { do: 'list', tool, on: arborId }, name);
  }
  /** The gear tool, on an arbor that is clicked in the list of parts. */
  gearOn(arborId: string, patch: Teeth, name?: Names) {
    const gear = this.settings(patch);
    const placed = useOn(this.design, arborId, this.hand('gear', gear));
    if (placed?.as !== 'made') throw new Error('No gear');
    return this.take(placed, { do: 'list', tool: 'gear', gear, on: arborId }, name);
  }
  /** A tool that joins two arbors, with a click on each. An empty spot gets an arbor of its own. */
  link(tool: Tool, from: [number, number], to: [number, number], name?: Names) {
    this.selected = undefined;
    const one = this.click(this.hand(tool), ...from);
    if (one.as !== 'first') throw new Error(`"${tool}" does not join two arbors`);
    this.edit(one.design, { do: 'click', tool, at: this.pixel(...from), selected: undefined });
    this.selected = one.id;
    const two = this.click(this.hand(tool, undefined, one.id), ...to);
    if (two.as !== 'made') throw new Error('Nothing was joined');
    return this.take(two, { do: 'click', tool, at: this.pixel(...to), selected: one.id }, name);
  }

  /** The button under whatever stands in the way, or is missing. */
  advice() {
    const fix = adviceFor(this.design, new Train(this.design, supportOf(this.design).arbors))?.fix;
    const made = fix?.make();
    if (!fix || !made) throw new Error('No button is offered');
    return this.take(made, { do: 'press', label: fix.label });
  }
  /** The button that stands the 3D view up, or lays it flat. */
  pose(pose: Design['pose']) {
    if (pose === this.design.pose) return;
    const label = pose === 'flat' ? 'Lay flat' : 'Stand up';
    this.edit({ ...this.design, pose }, { do: 'press', label });
  }
  delete(id: string) {
    this.edit(remove(this.design, [id]), { do: 'delete', id });
    this.selected = undefined;
  }

  // ---------------------------------------------------------------- panels

  name(id: string, name: string) {
    if (nameOf(this.design, id) === name) return id;
    this.edit(rename(this.design, id, name), { do: 'type', id, label: 'Name', value: name });
    return id;
  }
  /** Types something into lines of the panel, one after the other. */
  set(id: string, lines: Record<string, Value>) {
    for (const [label, value] of Object.entries(lines)) this.type(id, label, value);
    this.selected = id;
    return id;
  }
  private type(id: string, label: string, value: Value) {
    const { arbors, plates } = this.design;
    const [arbor, plate] = [arbors.find((a) => a.id === id), plates.find((p) => p.id === id)];
    const next = arbor
      ? typeInArbor(this.design, arbor, label, value)
      : plate
        ? updatePlate(this.design, id, inPlate(plate, label, value))
        : typeInPart(this.design, this.part(id), label, value);
    // Nobody types what stands there already.
    if (JSON.stringify(next) === JSON.stringify(this.design)) return;
    this.edit(next, { do: 'type', id, label, value });
  }

  // ---------------------------------------------------------------- what stands on the drawing

  part(id: string): Part {
    const part = this.design.parts.find((p) => p.id === id);
    if (!part) throw new Error(`No part "${id}"`);
    return part;
  }
  /** The arbor that a part is on, or one that came with it, such as the output of a clutch. */
  arborOf(id: string, key = 'arborId') {
    return String((this.part(id) as unknown as Record<string, unknown>)[key]);
  }
  at(id: string): [number, number] {
    const { x, y } = arborOf(this.design, this.arborOf(id));
    return [x, y];
  }
  /** Where a pivot of the escapement stands. */
  staff(name: string): [number, number] {
    const staff = staffsOf(this.design).find((s) => s.name === name);
    if (!staff) throw new Error(`No staff "${name}"`);
    return [staff.x, staff.y];
  }
  private train() {
    return new Train(this.design);
  }
}

/** The list of modules in the panels has no others. */
function offered(design: Design, module: number) {
  if (!KITS[design.kind].modules.includes(module)) throw new Error(`No module ${module} in the list`);
}

const unknown = (label: string): never => {
  throw new Error(`No line "${label}"`);
};

/** The lines in the panel of an arbor. */
function typeInArbor(design: Design, arbor: Arbor, label: string, value: Value): Design {
  const { id, lying } = arbor;
  const change = (patch: Partial<Arbor>) => updateArbor(design, id, patch, true);
  switch (label) {
    case 'X':
      return change({ x: Number(value) });
    case 'Y':
      return change({ y: Number(value) });
    case 'Stands':
      return layArbor(design, id, value === 'lying');
    case 'Direction':
      return lying ? change({ lying: { ...lying, angle: Number(value) } }) : unknown(label);
    case 'Height':
      return lying ? change({ lying: { ...lying, z: Number(value) } }) : unknown(label);
    case 'Diameter':
      return change({ diameter: Number(value) });
    case 'Material':
      return change({ material: value as NonNullable<Arbor['material']> });
    case 'Held by': {
      const host = design.arbors.find((a) => a.id !== id && !a.lying && sameSpot(a, arbor));
      if (value !== 'sleeve') return change({ hold: value as Arbor['hold'] });
      return host ? change({ hold: 'sleeve', on: host.id }) : unknown(label);
    }
    case 'As long as what it carries': {
      const { from, to } = lyingSpan(design, arbor);
      return value === false ? change({ from, to }) : unknown(label);
    }
    case 'Near end':
      return stretchTo(design, id, 'from', Number(value));
    case 'Far end':
      return stretchTo(design, id, 'to', Number(value));
    default:
      return unknown(label);
  }
}

/** The lines in the panel of a plate. */
function inPlate({ shape }: Plate, label: string, value: Value): Partial<Plate> {
  const size = Number(value);
  switch (label) {
    case 'Diameter':
      return shape.type === 'round' ? { shape: { ...shape, radius: size / 2 } } : unknown(label);
    case 'Width':
      return shape.type === 'rect' ? { shape: { ...shape, width: size } } : unknown(label);
    case 'Height':
      return shape.type === 'rect' ? { shape: { ...shape, height: size } } : unknown(label);
    case 'Thickness':
      return { thickness: size };
    case 'X':
      return { x: size };
    case 'Y':
      return { y: size };
    case 'Material':
      return { material: value as Plate['material'] };
    default:
      return unknown(label);
  }
}

/** The lines in the panel of a part: those that every part has, and its own. */
function typeInPart(design: Design, part: Part, label: string, value: Value): Design {
  const change = (patch: Partial<Part>) => updatePart(design, part.id, patch, true);
  const lies = arborOf(design, part.arborId).lying !== undefined;
  if (label === (lies ? 'Along its arbor' : 'Height of its middle')) return change({ at: Number(value) });
  if (!isGear(part)) return fillIn(design, part.id, label, value);
  const own: Record<string, keyof GearPart> = {
    ...{ Teeth: 'teeth', Module: 'module', Width: 'width', Material: 'material', Spokes: 'spokes' },
  };
  const key = own[label];
  if (key === 'module') offered(design, Number(value));
  return key ? change({ [key]: value }) : unknown(label);
}

import {
  addArbor,
  addBridge,
  type GearSettings,
  gearSettings,
  gearSpot,
  type Made,
  placeGear,
  rename,
  updatePart,
} from '../compose';
import {
  arborOf,
  type Design,
  emptyDesign,
  type GearType,
  type Kind,
  type Part,
  type Point,
} from '../design';
import { staffsOf } from '../frame';
import { PARTS } from '../parts';

/**
 * Draws the examples with the same steps a person takes, from an empty drawing, so that they also prove
 * that those steps are enough.
 */
export class Drawing {
  design: Design;
  constructor(kind: Kind, name: string) {
    this.design = emptyDesign(kind, name);
  }

  take({ design, id }: Made, name?: string): string {
    this.design = name ? rename(design, id, name) : design;
    return id;
  }

  name(id: string, name: string) {
    this.design = rename(this.design, id, name);
  }

  /** Id of something by its name. */
  idOf(name: string): string {
    const { arbors, parts } = this.design;
    const found = [...arbors, ...parts].find((p) => p.name === name);
    if (!found) throw new Error(`Nothing is called "${name}"`);
    return found.id;
  }

  arbor(x: number, y: number, name: string): string {
    return this.take(addArbor(this.design, { x, y }), name);
  }

  /** Any other part, on an arbor, as its button does it. */
  part<K extends Part['kind']>(
    kind: K,
    arborId: string,
    name?: string,
    patch: Partial<Extract<Part, { kind: K }>> = {},
  ) {
    const add = PARTS[kind].add;
    if (!add) throw new Error(`No button for "${kind}"`);
    const id = this.take(add(this.design, arborId), name);
    this.design = updatePart(this.design, id, patch);
    return id;
  }

  /** A gear on an arbor. */
  on(arborId: string, name: string, teeth: number, module: number, patch: Partial<GearSettings> = {}) {
    const { x, y } = arborOf(this.design, arborId);
    return this.put({ x, y }, name, teeth, module, patch);
  }

  /** A gear in mesh with another one, in the given direction. Returns the gear and its new arbor. */
  beside(mate: string, degrees: number, name: string, teeth: number, patch: Partial<GearSettings> = {}) {
    const gear = this.design.parts.find((p) => p.id === mate);
    if (gear?.kind !== 'gear') throw new Error(`Unknown gear "${mate}"`);
    const home = arborOf(this.design, gear.arborId);
    const base = patch.type ?? 'spur';
    const reach = (gear.module * (gear.teeth + (base === 'worm' ? 10 : base === 'bevel' ? 0 : teeth))) / 2;
    const a = (degrees * Math.PI) / 180;
    const at = { x: home.x + reach * Math.cos(a), y: home.y + reach * Math.sin(a) };
    return this.put(at, name, teeth, gear.module, patch);
  }

  private put(at: Point, name: string, teeth: number, module: number, patch: Partial<GearSettings>) {
    const type: GearType = patch.type ?? 'spur';
    const settings = { ...gearSettings(this.design, type), teeth, module, ...patch };
    const kit = this.design.kind;
    if (teeth <= 14 && type === 'spur' && !patch.width) {
      settings.width = kit === 'watch' ? 0.8 : kit === 'clock' ? 9 : 16;
      settings.material = 'steel';
    }
    const spot = gearSpot(this.design, settings, at, { reach: module * 1.2, grid: 0 });
    const id = this.take(placeGear(this.design, spot), name);
    const part = this.design.parts.find((p) => p.id === id);
    return { id, arbor: part?.arborId ?? '' };
  }

  bridge(name: string, staffs: string[]) {
    const made = addBridge(this.design, staffs);
    if (made) this.take(made, name);
  }

  staff(name: string): string {
    return staffsOf(this.design).find((s) => s.name === name)?.id ?? '';
  }
}

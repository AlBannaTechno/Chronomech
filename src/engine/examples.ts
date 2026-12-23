import {
  addArbor,
  addBrake,
  addBridge,
  addEscapement,
  addMotionWork,
  addMotor,
  addPlanetary,
  addPlate,
  addSpring,
  addWeight,
  type GearSettings,
  gearSettings,
  gearSpot,
  type Made,
  placeGear,
  rename,
  updateArbor,
  updatePart,
} from './compose';
import { arborOf, type Design, emptyDesign, type GearType, type Kind, type Point } from './design';
import { staffsOf } from './frame';

/**
 * Finished designs to open and change. They are drawn with the same steps a person takes, from an empty
 * drawing, so they also prove that those steps are enough.
 */
class Drawing {
  design: Design;
  constructor(kind: Kind, name: string) {
    this.design = emptyDesign(kind, name);
  }

  take({ design, id }: Made, name?: string): string {
    this.design = name ? rename(design, id, name) : design;
    return id;
  }

  arbor(x: number, y: number, name: string): string {
    return this.take(addArbor(this.design, { x, y }), name);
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

/** Barrel, centre wheel, third, fourth, escape wheel and a balance at 18,000 beats an hour. */
function handWatch(): Design {
  const d = new Drawing('watch', 'Hand-wound watch');
  d.take(addPlate(d.design, { type: 'round', radius: 15 }, { x: 0, y: 0 }));
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 10, 0.16);
  const barrel = d.beside(pinion.id, 125, 'Barrel wheel', 80);
  d.design = rename(d.design, barrel.arbor, 'Barrel arbor');
  d.take(addSpring(d.design, barrel.arbor));
  const wheel = d.on(centre, 'Centre wheel', 80, 0.11);
  const third = d.beside(wheel.id, 10, 'Third pinion', 10);
  d.design = rename(d.design, third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 75, 0.1);
  const fourth = d.beside(thirdWheel.id, 262, 'Fourth pinion', 10);
  d.design = rename(d.design, fourth.arbor, 'Fourth arbor');
  const fourthWheel = d.on(fourth.arbor, 'Fourth wheel', 80, 0.09);
  const last = d.beside(fourthWheel.id, 235, 'Escape pinion', 8);
  d.design = rename(d.design, last.arbor, 'Escape arbor');
  d.take(addEscapement(d.design, last.arbor));
  d.bridge('Barrel bridge', [barrel.arbor]);
  d.bridge('Train bridge', [centre, third.arbor, fourth.arbor]);
  d.bridge('Escape bridge', [last.arbor]);
  d.bridge('Lever bridge', [d.staff('Lever')]);
  d.bridge('Balance cock', [d.staff('Balance')]);
  d.take(addMotionWork(d.design, centre));
  return d.design;
}

function wallClock(): Design {
  const d = new Drawing('clock', 'Wall clock with a pendulum');
  d.take(addPlate(d.design, { type: 'round', radius: 84 }, { x: 0, y: 0 }), 'Back plate');
  const centre = d.arbor(0, 0, 'Centre arbor');
  const pinion = d.on(centre, 'Centre pinion', 8, 1);
  const great = d.beside(pinion.id, 200, 'Great wheel', 96);
  d.design = rename(d.design, great.arbor, 'Great arbor');
  const wheel = d.on(centre, 'Centre wheel', 96, 0.8);
  const third = d.beside(wheel.id, 60, 'Third pinion', 8);
  d.design = rename(d.design, third.arbor, 'Third arbor');
  const thirdWheel = d.on(third.arbor, 'Third wheel', 80, 0.7);
  const last = d.beside(thirdWheel.id, 155, 'Escape pinion', 8);
  d.design = rename(d.design, last.arbor, 'Escape arbor');
  d.take(addEscapement(d.design, last.arbor));
  d.take(addWeight(d.design, great.arbor));
  d.take(addPlate(d.design, { type: 'round', radius: 84 }, { x: 0, y: 0 }), 'Front plate');
  d.take(addMotionWork(d.design, centre));
  return d.design;
}

function gearbox(): Design {
  const d = new Drawing('machine', 'Two-stage helical gearbox');
  d.take(addPlate(d.design, { type: 'rect', width: 360, height: 190 }, { x: 0, y: 0 }), 'Housing');
  const input = d.arbor(-110, 0, 'Input shaft');
  const g1 = d.on(input, 'Input pinion', 20, 2, { type: 'helical', width: 18, material: 'steel' });
  const g2 = d.beside(g1.id, 0, 'First gear', 70, { type: 'helical', width: 16 });
  d.design = rename(d.design, g2.arbor, 'Middle shaft');
  const g3 = d.on(g2.arbor, 'Second pinion', 20, 2.5, { type: 'helical', width: 24, material: 'steel' });
  const g4 = d.beside(g3.id, 0, 'Output gear', 64, { type: 'helical', width: 22 });
  d.design = rename(d.design, g4.arbor, 'Output shaft');
  d.take(addPlate(d.design, { type: 'rect', width: 360, height: 190 }, { x: 0, y: 0 }), 'Cover');
  d.take(addMotor(d.design, input));
  const load = d.take(addBrake(d.design, g4.arbor));
  d.design = updatePart(d.design, load, { torque: 3 });
  return d.design;
}

/** A motor lying flat, a worm, and a pair of bevel gears: every way to turn a corner. */
function angleDrive(): Design {
  const d = new Drawing('machine', 'Worm and bevel drive');
  d.take(addPlate(d.design, { type: 'rect', width: 380, height: 240 }, { x: 0, y: 0 }), 'Base plate');
  const upright = d.arbor(-60, 20, 'Worm wheel shaft');
  const wheel = d.on(upright, 'Worm wheel', 40, 2.5, { width: 20 });
  d.design = updatePart(d.design, wheel.id, { at: 50 });
  const worm = d.beside(wheel.id, 270, 'Worm', 2, { type: 'worm', material: 'steel' });
  d.design = rename(d.design, worm.arbor, 'Motor shaft');
  const b1 = d.on(upright, 'Upright bevel', 24, 3, { type: 'bevel', width: 16, material: 'steel' });
  d.design = updatePart(d.design, b1.id, { at: 72 });
  const b2 = d.beside(b1.id, 0, 'Flat bevel', 36, { type: 'bevel', width: 16 });
  d.design = rename(d.design, b2.arbor, 'Output shaft');
  d.design = updateArbor(d.design, b2.arbor, { from: 25, to: 150 });
  d.take(addMotor(d.design, worm.arbor));
  const load = d.take(addBrake(d.design, b2.arbor));
  d.design = updatePart(d.design, load, { torque: 6 });
  d.take(addPlate(d.design, { type: 'rect', width: 140, height: 140 }, { x: -60, y: 20 }), 'Top plate');
  return d.design;
}

function planetary(): Design {
  const d = new Drawing('machine', 'Planetary gearbox');
  d.take(addPlate(d.design, { type: 'round', radius: 90 }, { x: 0, y: 0 }), 'Housing');
  const input = d.arbor(0, 0, 'Input shaft');
  const stage = d.take(addPlanetary(d.design, input), 'First stage');
  const out = d.design.parts.find((p) => p.id === stage);
  const middle = out?.kind === 'planetary' ? out.outId : input;
  const second = d.take(addPlanetary(d.design, middle), 'Second stage');
  const last = d.design.parts.find((p) => p.id === second);
  const output = last?.kind === 'planetary' ? last.outId : middle;
  d.take(addPlate(d.design, { type: 'round', radius: 90 }, { x: 0, y: 0 }), 'Cover');
  d.take(addMotor(d.design, input));
  const load = d.take(addBrake(d.design, output));
  d.design = updatePart(d.design, load, { torque: 4 });
  return d.design;
}

export const EXAMPLES: { id: string; design: Design }[] = [
  { id: 'watch', design: handWatch() },
  { id: 'clock', design: wallClock() },
  { id: 'gearbox', design: gearbox() },
  { id: 'angle', design: angleDrive() },
  { id: 'planetary', design: planetary() },
];

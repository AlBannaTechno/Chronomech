import { Box3, Mesh, Vector3 } from 'three/webgpu';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { group, layArbor, moveBy, movedBy, NEW_ARBOR, updatePart, updatePlate } from '../src/engine/compose';
import { arborOf, type Design, isGear } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { staffsOf } from '../src/engine/frame';
import { Train } from '../src/engine/train';
import { DesignView } from '../src/scene/DesignView';
import { analyse } from '../src/state/analysis';
import { useStore } from '../src/state/store';
import {
  canRaise,
  gripAt,
  holdOf,
  isFixed,
  leadOf,
  moveTo,
  raiseBy,
  sayHeight,
  sayMove,
  settleAt,
  takeHold,
  takeUp,
} from '../src/ui/moving';
import { type Click, comingAt, placeAt, seekAt } from '../src/ui/place';

const example = (id: string) => EXAMPLES.find((e) => e.id === id)?.design as Design;
const watch = example('watch');
const gearbox = example('gearbox');
const nameOf = (d: Design, name: string) => {
  const part = d.parts.find((p) => p.name === name);
  if (!part) throw new Error(name);
  return part;
};
const say = (mm: number) => `${mm.toFixed(2)} mm`;

describe('a drag in the plane of the plates', () => {
  const still = (p: { x: number; y: number }) => p;

  it('snaps back into mesh, and says with what', () => {
    const part = nameOf(watch, 'Third pinion');
    const home = arborOf(watch, part.arborId);
    const held = takeHold(watch, [part.id], part.id, { x: 1, y: 1 }, true);
    if (!held) throw new Error('nothing held');
    const grip = gripAt(watch, 15, false, false);
    const far = moveTo(watch, held, { x: 9, y: 4 }, grip, still);
    expect(sayMove(watch, far.spot)).toBe('Moving');
    // The pointer took hold beside the middle, and that distance stays.
    expect(arborOf(far.draft, home.id).x).toBeCloseTo(home.x + 8, 6);
    // What it drives has come along.
    const next = arborOf(watch, nameOf(watch, 'Fourth pinion').arborId);
    expect(arborOf(far.draft, next.id).x).toBeCloseTo(next.x + 8, 3);
    const near = moveTo(watch, held, { x: 1.2, y: 1.1 }, grip, still);
    expect(sayMove(watch, near.spot)).toBe('In mesh with Centre wheel');
    expect(new Train(near.draft).contacts.every((c) => !c.fault)).toBe(true);
    expect(moveTo(watch, held, { x: 1, y: 1 }, grip, still).draft).toBe(watch);
  });

  it('holds on to what is locked', () => {
    const { arborId } = nameOf(watch, 'Third pinion');
    const held = takeHold({ ...watch, locked: [arborId] }, [arborId], arborId, { x: 0, y: 0 }, true);
    expect(held && isFixed(held)).toBe(true);
    expect(canRaise({ ...watch, locked: ['g1'] }, takeUp(watch, 'g1'))).toBe(false);
  });

  it('is led by the first thing, or by an arbor of a group', () => {
    const made = group(watch, ['a3', 'a4']);
    if (!made) throw new Error('no group');
    expect(leadOf(made.design, [made.id])).toBe('a3');
    expect(leadOf(watch, ['g5', 'g1'])).toBe('g5');
    const held = takeHold(made.design, [made.id], 'a3', { x: 0, y: 0 }, false);
    expect([...(held?.moved.arbors ?? [])].sort()).toEqual(['a3', 'a4']);
  });
});

describe('a drag up and down', () => {
  it('lifts a gear with its mate, in readable steps', () => {
    const part = nameOf(gearbox, 'Second pinion');
    const mate = nameOf(gearbox, 'Output gear');
    const raising = takeUp(gearbox, part.id);
    const next = raiseBy(gearbox, raising, 4.1, true, true);
    expect(nameOf(next, 'Second pinion').at).toBe(50);
    expect(nameOf(next, 'Output gear').at).toBeCloseTo(mate.at + 50 - part.at, 6);
    expect(sayHeight(next, raising, say)).toBe('Middle at a height of 50.00 mm, 3.00 mm higher than before');
    expect(raiseBy(gearbox, raising, 0.4, true, true)).toBe(gearbox);
  });

  it('lifts plates and lying arbors, but no standing ones', () => {
    const [plate] = watch.plates;
    if (!plate) throw new Error('no plate');
    const lifted = raiseBy(watch, takeUp(watch, plate.id), 1, false, true);
    expect(lifted.plates[0]?.z).toBeCloseTo(plate.z + 1, 6);
    expect(canRaise(watch, takeUp(watch, 'a3'))).toBe(false);
    const lying = layArbor(gearbox, gearbox.arbors[0]?.id as string, true);
    const id = lying.arbors[0]?.id as string;
    const z = lying.arbors[0]?.lying?.z as number;
    const up = raiseBy(lying, takeUp(lying, id), 10, true, true);
    expect(up.arbors[0]?.lying?.z).toBeGreaterThan(z + 7);
  });

  it('holds a thing in its middle', () => {
    const part = nameOf(watch, 'Third pinion');
    const { x, y } = arborOf(watch, part.arborId);
    expect(holdOf(watch, staffsOf(watch), part.id, false)).toEqual([x, y, part.at]);
  });
});

describe('placing', () => {
  const click = (d: Design, k = 3): Click => {
    const grip = gripAt(d, k, true, false);
    return { grip, menu: null, wish: null, settle: (p) => settleAt(staffsOf(d), p, 9 / k, grip.grid) };
  };
  // The store writes its history down later, with a timer of the window.
  vi.stubGlobal('window', globalThis);
  beforeEach(() => useStore.getState().open(structuredClone(gearbox)));
  const store = () => useStore.getState();

  it('shows a gear where the click puts it', () => {
    store().pick('gear');
    const { design } = store();
    const at = { x: 85, y: 88 };
    const { spot } = seekAt(design, at, click(design));
    const coming = comingAt(design, at, click(design), spot);
    expect(coming?.fresh).toHaveLength(2);
    expect(placeAt(design, at, click(design))).toBe(true);
    const made = store().design;
    const [ghost, gear] = [coming?.design.arbors[0], made.arbors.at(-1)];
    expect(ghost?.x).toBeCloseTo(gear?.x as number, 3);
    expect(ghost?.y).toBeCloseTo(gear?.y as number, 3);
    expect(store().past).toHaveLength(1);
  });

  it('shows whatever a tool adds, with the arbors it needs and nothing else', () => {
    store().pick('belt');
    const { design } = store();
    const at = arborOf(design, nameOf(design, 'Output gear').arborId);
    // The first click only takes an arbor.
    expect(comingAt(design, at, click(design), null)).toBeNull();
    placeAt(design, at, click(design));
    expect(store().first).toBe(at.id);
    const coming = comingAt(design, { x: 100, y: 180 }, click(design), null);
    expect(coming?.fresh).toHaveLength(2);
    expect(coming?.design.plates).toEqual([]);
    expect(coming?.design.arbors.map((a) => a.id)).toContain(at.id);
    placeAt(design, { x: 100, y: 180 }, click(design));
    expect(store().design.parts.at(-1)?.kind).toBe('belt');
  });

  it('gives a new arbor when the list says so', () => {
    store().pick('gear');
    const { design } = store();
    const at = arborOf(design, nameOf(design, 'Second pinion').arborId);
    const { target } = seekAt(design, at, click(design));
    expect(target?.choices.at(-1)?.id).toBe(NEW_ARBOR);
    placeAt(design, at, { ...click(design), menu: target, wish: NEW_ARBOR });
    expect(store().design.arbors).toHaveLength(design.arbors.length + 1);
  });

  it('stays in the 3D view, unless the tool needs the plan', () => {
    store().set({ view: 'model' });
    store().pick('gear');
    expect(store().view).toBe('model');
    store().pick('bridge');
    expect(store().view).toBe('plan');
  });
});

describe('the model while something is dragged', () => {
  const calm = { explode: 0, cover: 'solid', selection: [], hovered: null, hidden: [] } as const;
  // A sheet that takes every stroke and shows none, for the print on discs.
  const pen: object = new Proxy({}, { get: () => () => ({ width: 1 }), set: () => true });
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => pen }),
    fonts: { load: () => Promise.resolve() },
  });
  /** The print on a dial needs a browser. */
  const bare = (d: Design): Design => ({ ...d, plates: d.plates.filter((p) => p.role !== 'dial') });
  /** The middle of each part on the drawing. */
  const middles = (view: DesignView) => {
    // A sleeve takes a few frames to slide to its gear.
    for (let i = 0; i < 30; i++) view.update({ ...calm, selection: [], hidden: [], faults: new Set() });
    view.root.updateMatrixWorld(true);
    const boxes = new Map<string, Box3>();
    view.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      let id: string | undefined;
      for (let p: typeof o.parent = o; p && !id; p = p.parent) id = p.userData.partId;
      if (!id) return;
      boxes.set(id, (boxes.get(id) ?? new Box3()).expandByObject(o));
    });
    return new Map([...boxes].map(([id, box]) => [id, view.toDesign(box.getCenter(new Vector3()))]));
  };
  const alike = (a: DesignView, b: DesignView, within: number) => {
    const [one, two] = [middles(a), middles(b)];
    expect([...one.keys()].sort()).toEqual([...two.keys()].sort());
    for (const [id, p] of one)
      for (const [i, v] of p.entries())
        expect(Math.abs(v - (two.get(id)?.[i] ?? 1e9)), id).toBeLessThan(within);
  };

  it.each(EXAMPLES.map((e) => e.id))('is the one that a new build gives: %s', (id) => {
    const design = bare(example(id));
    const view = new DesignView(design, analyse(design), false);
    const gears = design.parts.filter(isGear);
    const steps = [
      ...design.arbors.map((a) => moveBy(design, movedBy(design, [a.id], true), 3, -2)),
      ...gears.map((g) => updatePart(design, g.id, { at: g.at + 1 }, true)),
      ...design.plates.map((p) => updatePlate(design, p.id, { z: p.z + 1 })),
      design,
    ];
    for (const next of steps) {
      expect(view.follow(next, staffsOf(next))).toBe(true);
      alike(view, new DesignView(next, analyse(next), false), 0.05 * (design.kind === 'watch' ? 1 : 10));
    }
  });

  it('does not follow into another design', () => {
    const view = new DesignView(bare(watch), analyse(bare(watch)), false);
    expect(view.follow(gearbox, staffsOf(gearbox))).toBe(false);
  });
});

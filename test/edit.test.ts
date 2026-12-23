import { describe, expect, it } from 'vitest';
import { checkMachine } from '../src/engine/checks';
import { Drivetrain } from '../src/engine/drivetrain';
import {
  addGearOnShaft,
  addMeshingGear,
  addPlanetary,
  dragGroup,
  moveShafts,
  removePart,
  setDirection,
  snap,
  updateGear,
  updatePlanetary,
} from '../src/engine/edit';
import type { Machine } from '../src/engine/machine';
import { planetaryHead, reductionDrive, starter, TEMPLATES } from '../src/engine/templates';

const errors = (m: Machine) => checkMachine(new Drivetrain(m)).filter((i) => i.level === 'error');
const reduction = (m: Machine) => new Drivetrain(m).reduction;

it.each(TEMPLATES.map((t) => [t.machine.name, t.machine] as const))('%s has no faults', (_, machine) => {
  expect(checkMachine(new Drivetrain(machine))).toEqual([]);
});

describe('changing gears', () => {
  it('keeps the whole train in mesh when a tooth count changes', () => {
    const m = updateGear(reductionDrive, 'g2', { teeth: 102 });
    expect(errors(m)).toEqual([]);
    expect(reduction(m)).toBeCloseTo(45, 9);
  });

  it('changes tooth size for every gear in the meshing group, and no others', () => {
    const m = updateGear(reductionDrive, 'g3', { module: 2 });
    expect(m.gears.map((g) => g.module)).toEqual([1, 1, 2, 2, 1.5, 1.5]);
    expect(reduction(m)).toBeCloseTo(60, 9);
  });

  it('swings a shaft around its driver without losing mesh', () => {
    const m = setDirection(reductionDrive, 's3', 80);
    expect(new Drivetrain(m).meshes).toHaveLength(3);
    expect(reduction(m)).toBeCloseTo(60, 9);
  });
});

describe('adding and removing', () => {
  it('builds a longer train step by step, always valid, with the brake following the output', () => {
    let m = starter;
    let last = 'g2';
    for (let i = 0; i < 4; i++) {
      const compound = addGearOnShaft(m, m.brake.shaftId);
      if (!compound) throw new Error('no room for a compound gear');
      const wheel = addMeshingGear(compound.machine, compound.id, 60);
      m = wheel.machine;
      last = wheel.id;
      expect(errors(m)).toEqual([]);
    }
    expect(reduction(m)).toBeCloseTo(3 ** 5, 6);
    expect(m.gears.find((g) => g.id === last)?.shaftId).toBe(m.brake.shaftId);
  });

  it('adds a planetary stage on the output', () => {
    const m = addPlanetary(starter, starter.brake.shaftId);
    if (!m) throw new Error('no room');
    expect(errors(m.machine)).toEqual([]);
    expect(reduction(m.machine)).toBeCloseTo(3 * 4.5, 9);
  });

  it('removes a gear together with its empty shaft, and moves the brake back', () => {
    const m = removePart(starter, 'g2');
    expect(m.shafts).toHaveLength(1);
    expect(m.brake.shaftId).toBe('s1');
  });
});

it('picks a size for a new gear that keeps its shaft clear of the neighbouring wheel', () => {
  const wide = updateGear(starter, 'g2', { teeth: 81 });
  const pinion = addGearOnShaft(wide, 's2');
  if (!pinion) throw new Error('no layer');
  const added = addMeshingGear(pinion.machine, pinion.id);
  expect(errors(added.machine)).toEqual([]);
});

describe('dragging', () => {
  it('takes along everything the shaft drives', () => {
    expect(dragGroup(reductionDrive, 's3')).toEqual(new Set(['s3', 's4']));
    expect(dragGroup(planetaryHead, 's2').size).toBe(3);
  });

  it('snaps back into mesh from a few millimetres away', () => {
    const group = dragGroup(starter, 's2');
    const spot = snap(starter, 's2', group, 50, 92, 8);
    expect(spot.partners).toEqual(['g1']);
    expect(Math.hypot(spot.x, spot.y)).toBeCloseTo(100, 9);
    expect(snap(starter, 's2', group, 90, 90, 8).partners).toEqual([]);
    // Pushed 20 mm into the pinion, it still ends up beside it.
    expect(snap(starter, 's2', group, 80, 0, 8)).toEqual({ x: 100, y: 0, partners: ['g1'] });
  });

  it('snaps between two gears so that both mesh', () => {
    const base = addMeshingGear(starter, 'g1', 60).machine;
    const [a, b] = [base.shafts[1], base.shafts[2]];
    if (!a || !b) throw new Error('missing shafts');
    const loose = moveShafts(base, new Set(['s1']), 3, -2);
    const spot = snap(loose, 's1', new Set(['s1']), 3, -2, 8);
    expect(spot.partners).toHaveLength(2);
    expect(Math.hypot(spot.x - a.x, spot.y - a.y)).toBeCloseTo(100, 6);
    expect(Math.hypot(spot.x - b.x, spot.y - b.y)).toBeCloseTo(100, 6);
  });
});

describe('checks', () => {
  it('explains a gear that was pulled slightly out of mesh', () => {
    const texts = errors(moveShafts(starter, new Set(['s2']), 1, 0)).map((i) => i.text);
    expect(texts).toContain('Pinion and Wheel almost mesh. Drag one closer until it snaps.');
    expect(texts).toContain('The motor does not reach the brake yet.');
  });

  it('refuses planet counts that cannot be assembled', () => {
    const id = planetaryHead.planetaries[0]?.id as string;
    expect(errors(updatePlanetary(planetaryHead, id, { planetTeeth: 26 }))).toHaveLength(1);
    expect(errors(updatePlanetary(planetaryHead, id, { planets: 5 })).length).toBeGreaterThan(0);
  });
});

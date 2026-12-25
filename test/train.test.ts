import { describe, expect, it } from 'vitest';
import {
  addArbor,
  addBrake,
  addMotor,
  gearSettings,
  gearSpot,
  placeGear,
  updatePart,
} from '../src/engine/compose';
import {
  arborOf,
  type Design,
  emptyDesign,
  type GearPart,
  type GearType,
  isGear,
  type Kind,
} from '../src/engine/design';
import { gearOutline, ringOutline, type Vec2 } from '../src/engine/gear';
import { Train } from '../src/engine/train';

/** Signed distance from a point to a closed polygon: positive inside. */
function depthInside([px, py]: Vec2, polygon: Vec2[]): number {
  let inside = false;
  let nearest = Number.POSITIVE_INFINITY;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[j] as Vec2;
    const [bx, by] = polygon[i] as Vec2;
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
    const t = Math.max(
      0,
      Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)),
    );
    nearest = Math.min(nearest, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)));
  }
  return inside ? nearest : -nearest;
}

const place = (points: Vec2[], angle: number, x: number, y: number): Vec2[] =>
  points.map(([px, py]) => [
    x + px * Math.cos(angle) - py * Math.sin(angle),
    y + px * Math.sin(angle) + py * Math.cos(angle),
  ]);

/** One gear in the middle, and a second one that is put down near its edge. */
function pair(kind: Kind, first: [GearType, number], second: [GearType, number], degrees: number): Design {
  let design = emptyDesign(kind);
  const module = kind === 'watch' ? 0.12 : 2;
  const put = (type: GearType, teeth: number, at: { x: number; y: number }) => {
    const settings = { ...gearSettings(design, type), teeth, module };
    design = placeGear(design, gearSpot(design, settings, at, { reach: module * 1.5, grid: 0 })).design;
  };
  put(...first, { x: 0, y: 0 });
  const inner = first[0] === 'internal';
  // A worm is ten modules thick, whatever its number of threads.
  const size = second[0] === 'worm' ? 10 : second[1];
  const r = (module * (inner ? first[1] - size : first[1] + size)) / 2 + module * 0.4;
  const a = (degrees * Math.PI) / 180;
  put(...second, { x: r * Math.cos(a), y: r * Math.sin(a) });
  return design;
}
const gears = (design: Design) => design.parts.filter(isGear) as [GearPart, GearPart];

describe.each([
  ['involute', pair('machine', ['spur', 18], ['spur', 41], 25)],
  ['watch', pair('watch', ['spur', 80], ['spur', 10], 137)],
  ['ring', pair('machine', ['internal', 70], ['spur', 22], 200)],
] as const)('%s teeth in mesh', (_, design) => {
  const train = new Train(design);
  const [a, b] = gears(design);
  const outline = (g: GearPart, turned: number) => {
    const node = train.node(g.arborId);
    const points = g.type === 'internal' ? ringOutline(g) : gearOutline(g);
    return place(points, node.phase + turned * node.ratio, node.arbor.x, node.arbor.y);
  };

  it('is found from the positions alone', () => {
    expect(train.contacts).toHaveLength(1);
    expect(train.contacts[0]?.fault).toBeNull();
    const way = a.type === 'internal' ? 1 : -1;
    expect(train.ratio(b.arborId)).toBeCloseTo((way * a.teeth) / b.teeth, 9);
  });

  it('never runs into itself while it turns', { timeout: 30_000 }, () => {
    for (let step = 0; step < 24; step++) {
      const turned = (step / 24) * ((4 * Math.PI) / a.teeth);
      const [one, other] = [outline(a, turned), outline(b, turned)];
      const sign = a.type === 'internal' ? -1 : 1;
      const depth = Math.max(...other.map((p) => sign * depthInside(p, one)));
      expect(depth / a.module).toBeLessThan(a.profile === 'watch' ? 0.06 : 0.004);
      // The teeth reach into each other, they do not just pass by.
      const near = Math.min(
        ...other.map((p) => Math.abs(depthInside(p, one))),
        ...one.map((p) => Math.abs(depthInside(p, other))),
      );
      expect(near / a.module).toBeLessThan(a.profile === 'watch' ? 0.3 : 0.06);
    }
  });
});

describe('gears of other types', () => {
  it('slants the mate of a helical gear the other way', () => {
    const [a, b] = gears(pair('machine', ['helical', 20], ['helical', 40], 0));
    expect(b.helix).toBe(-(a.helix as number));
  });

  it('lays a worm down beside its gear, which cannot drive a shallow thread back', () => {
    const design = pair('machine', ['spur', 40], ['worm', 1], 270);
    const [wheel, worm] = gears(design);
    expect(arborOf(design, worm.arborId).lying).toBeDefined();
    const driven = new Train(addMotor(design, worm.arborId).design);
    expect(Math.abs(driven.ratio(wheel.arborId))).toBeCloseTo(1 / 40, 9);
    const shallow = updatePart(design, worm.id, { worm: 20 });
    expect(new Train(addMotor(shallow, wheel.arborId).design).conflicts).toHaveLength(1);
  });

  it('turns a corner with bevel gears', () => {
    const design = pair('machine', ['bevel', 24], ['bevel', 36], 0);
    const [a, b] = gears(design);
    expect(arborOf(design, b.arborId).lying).toBeDefined();
    expect([a.mateTeeth, b.mateTeeth]).toEqual([36, 24]);
    const train = new Train(design);
    expect(train.contacts[0]?.fault).toBeNull();
    expect(Math.abs(train.ratio(b.arborId))).toBeCloseTo(24 / 36, 9);
  });
});

describe('loads', () => {
  const [first, second] = gears(pair('machine', ['spur', 20], ['spur', 60], 0));
  const loaded = addBrake(
    addMotor(pair('machine', ['spur', 20], ['spur', 60], 0), first.arborId).design,
    second.arborId,
  ).design;

  it('makes the output three times stronger and slower, minus what friction takes', () => {
    const train = new Train(loaded);
    const torques = train.torques([{ arborId: second.arborId, torque: 3 }]);
    expect(torques.get(first.arborId)).toBeGreaterThan(1);
    expect(torques.get(first.arborId)).toBeLessThan(1.05);
  });

  it('settles at the speed where motor and load balance', () => {
    const train = new Train(loaded);
    const motor = loaded.parts.find((p) => p.kind === 'motor');
    if (motor?.kind !== 'motor') throw new Error('no motor');
    for (let t = 0; t < 20; t += 1 / 240) for (const m of train.mechanisms) train.step(m, 1 / 240);
    expect(train.readings.get(first.arborId)?.rpm).toBeCloseTo(train.steady(motor), 1);
  });

  it('locks when two paths ask for different speeds', () => {
    let design = pair('machine', ['spur', 20], ['spur', 60], 0);
    const [a, b] = gears(design);
    const add = (arborId: string, teeth: number, module: number) => {
      const { x, y } = arborOf(design, arborId);
      const spot = gearSpot(
        design,
        { ...gearSettings(design), teeth, module, match: false },
        { x, y },
        { reach: 1, grid: 0 },
      );
      const made = placeGear(design, spot);
      design = updatePart(made.design, made.id, { at: 200 });
    };
    // The same distance of 80 mm, bridged a second time with another ratio.
    add(a.arborId, 40, 2);
    add(b.arborId, 40, 2);
    expect(new Train(design).conflicts.length).toBeGreaterThan(0);
  });

  it('leaves an arbor without gears alone', () => {
    const { design, id } = addArbor(loaded, { x: 300, y: 0 });
    expect(new Train(design).ratio(id)).toBe(0);
  });
});

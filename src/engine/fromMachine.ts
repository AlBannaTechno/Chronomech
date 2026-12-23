import { gearSettings, shapeGear } from './compose';
import {
  type Design,
  emptyDesign,
  type GearPart,
  KITS,
  type Kind,
  type MaterialId,
  type Part,
} from './design';

/** What designs looked like before they had real heights, plates and gear types. Only read, never written. */
export interface Machine {
  id?: string;
  name: string;
  shafts: { id: string; x: number; y: number }[];
  gears: {
    id: string;
    label: string;
    shaftId: string;
    layer: number;
    teeth: number;
    module: number;
    width: number;
    finish: string;
    motion?: boolean;
  }[];
  planetaries: {
    id: string;
    label: string;
    sunShaftId: string;
    carrierShaftId: string;
    layer: number;
    module: number;
    sunTeeth: number;
    planetTeeth: number;
    planets: number;
    width: number;
  }[];
  motor: { shaftId: string; stallTorque: number; noLoadRpm: number };
  brake: { shaftId: string };
  clock?: {
    style: string;
    scale: number;
    pitch: number;
    source: { type: string; turns: number; torque: number; fade?: number };
    escapement: { type: 'lever' | 'deadbeat'; teeth: number; radius: number; axis: number; layer: number };
    oscillator: { type: string; hz?: number; radius?: number; length?: number; layer?: number };
    hands: Partial<Record<'hour' | 'minute' | 'second', string>>;
    dial: { outer: number };
  };
}

const METAL: Record<string, MaterialId> = {
  steel: 'steel',
  titanium: 'titanium',
  bronze: 'brass',
  umber: 'bronze',
};
const round = (v: number) => Number(v.toFixed(4));

/** Carries an older design over, at its real size, with the plate it always stood on. */
export function fromMachine(m: Machine): Design {
  const { clock } = m;
  const kind: Kind = !clock ? 'machine' : clock.style === 'wall' ? 'clock' : 'watch';
  const kit = KITS[kind];
  const scale = clock?.scale ?? 1;
  const step = (clock?.pitch ?? 26) * scale;
  const base = kit.plate.thickness + step * 0.8;
  const height = (layer: number) => round(base + layer * step);
  const design = emptyDesign(kind, m.name);
  if (m.id) design.id = m.id;
  design.pose = clock?.style === 'wall' || !clock ? 'upright' : 'flat';
  design.arbors = m.shafts.map((s, i) => {
    const at = { x: round(s.x * scale), y: round(s.y * scale) };
    const host = m.shafts.find((o) => o !== s && o.x === s.x && o.y === s.y);
    const pipe = clock?.hands.hour === s.id && host;
    return {
      ...{ id: s.id, name: `Arbor ${i + 1}`, ...at, diameter: kit.arbor, hold: 'pivots' as const },
      ...(pipe ? { hold: 'sleeve' as const, on: host.id, diameter: kit.arbor * 1.8 } : {}),
    };
  });
  const parts: Part[] = m.gears.map((g): GearPart => {
    const shape = shapeGear(design, {
      ...gearSettings(design),
      ...{ teeth: g.teeth, module: round(g.module * scale), width: round(g.width * scale) },
      material: METAL[g.finish] ?? 'brass',
    });
    return { ...shape, id: g.id, name: g.label, arborId: g.shaftId, at: height(g.layer) };
  });
  for (const p of m.planetaries)
    parts.push({
      ...{ kind: 'planetary', id: p.id, name: p.label, arborId: p.sunShaftId, outId: p.carrierShaftId },
      ...{ at: height(p.layer), sun: p.sunTeeth, planet: p.planetTeeth, planets: p.planets },
      ...{ module: p.module, width: p.width },
    });
  const last = Math.max(0, ...parts.map((p) => p.at));
  if (!clock) {
    const { shaftId, stallTorque, noLoadRpm } = m.motor;
    const at = round(last + 60);
    parts.push({
      id: 'source',
      name: 'Motor',
      kind: 'motor',
      arborId: shaftId,
      at,
      torque: stallTorque,
      rpm: noLoadRpm,
    });
    if (m.brake.shaftId !== shaftId)
      parts.push({
        id: 'load',
        name: 'Load',
        kind: 'brake',
        arborId: m.brake.shaftId,
        at: round(last + 35),
        torque: 2,
      });
  } else {
    const { source, escapement: e, oscillator: o } = clock;
    const wheel = parts.find((p): p is GearPart => p.kind === 'gear' && p.arborId === m.motor.shaftId);
    const at = wheel ? wheel.at + wheel.width / 2 : base;
    const store = { id: 'source', arborId: m.motor.shaftId };
    if (source.type === 'spring')
      parts.push({
        ...{ ...store, name: 'Mainspring', kind: 'spring', height: 1.4, at: round(at + 0.7) },
        ...{ torque: 0.006, turns: source.turns, fade: source.fade ?? 0.6, radius: 6 },
      });
    else
      parts.push({
        ...{ ...store, name: 'Weight', kind: 'weight', height: 16, at: round(at + 9) },
        ...{ mass: 1.4, drum: 18, drop: 400 },
      });
    const axis = round((e.axis * 180) / Math.PI);
    parts.push({
      ...{ id: 'escapement', name: 'Escapement', kind: 'escapement', arborId: m.brake.shaftId },
      ...{ at: height(e.layer), type: e.type, teeth: e.teeth, radius: round(e.radius * scale) },
      ...{ width: kind === 'watch' ? 0.25 : 2.5, direction: axis, balanceDirection: axis, hz: o.hz ?? 2.5 },
      ...{ balanceRadius: round((o.radius ?? 200) * scale * 0.8), balanceAt: height(o.layer ?? e.layer + 1) },
      ...{ pendulum: round(o.length ?? 248.2), bob: 26 },
    });
    for (const shows of ['hour', 'minute', 'second'] as const) {
      const arborId = clock.hands[shows];
      if (!arborId) continue;
      const long = { hour: 0.6, minute: 0.9, second: 0.9 }[shows] * clock.dial.outer * scale;
      parts.push({
        ...{ id: `hand-${shows}`, name: `${shows[0]?.toUpperCase()}${shows.slice(1)} hand`, kind: 'hand' },
        ...{ arborId, shows, faces: 'up', length: round(long), at: round(last + step * 1.4) },
      });
    }
  }
  design.parts = parts;
  const edge = Math.max(
    ...m.shafts.map((s) => Math.hypot(s.x, s.y) * scale),
    clock ? clock.dial.outer * scale * 0.95 : 60,
  );
  design.plates = [
    {
      ...{ id: 'p1', name: 'Main plate', role: 'plate', x: 0, y: 0, z: 0, thickness: kit.plate.thickness },
      shape: { type: 'round', radius: round(clock ? edge : edge + 70) },
      material: kind === 'machine' ? 'steel' : 'brass',
    },
  ];
  return design;
}

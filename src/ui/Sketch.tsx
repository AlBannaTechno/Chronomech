import type { Machine } from '../engine/machine';

/** A design of one's own has no photograph, so its gears are drawn from the plan instead. */
export function Sketch({ machine }: { machine: Machine }) {
  const wheels = [
    ...machine.gears.map((g) => ({ id: g.id, shaft: g.shaftId, r: (g.teeth * g.module) / 2 })),
    ...machine.planetaries.map((p) => ({
      id: p.id,
      shaft: p.sunShaftId,
      r: ((p.sunTeeth + 2 * p.planetTeeth) * p.module) / 2,
    })),
  ].flatMap((w) => {
    const shaft = machine.shafts.find((s) => s.id === w.shaft);
    return shaft ? [{ ...w, x: shaft.x, y: -shaft.y }] : [];
  });
  const left = Math.min(0, ...wheels.map((w) => w.x - w.r));
  const right = Math.max(1, ...wheels.map((w) => w.x + w.r));
  const top = Math.min(0, ...wheels.map((w) => w.y - w.r));
  const bottom = Math.max(1, ...wheels.map((w) => w.y + w.r));
  const size = Math.hypot(right - left, bottom - top) * 1.02;
  const box = [(left + right - size) / 2, (top + bottom - size) / 2, size, size].join(' ');
  return (
    <svg className="sketch" viewBox={box} aria-hidden="true">
      {wheels.map((w) => (
        <circle key={w.id} cx={w.x} cy={w.y} r={w.r} />
      ))}
    </svg>
  );
}

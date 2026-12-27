import type { ReactNode } from 'react';
import { type Design, type Part, spanOn } from '../../engine/design';
import { specOf } from '../../engine/parts';
import { date, moon, reserve } from './calendar';
import { clutch, differential, flywheel, freewheel, shifter } from './coupling';
import type { CutProps, Drawing } from './drawing';
import { escapement } from './escapement';
import { gear } from './gear';
import { hand } from './hand';
import { millstone, sails, steam, turbine, waterwheel } from './large';
import { brake } from './load';
import { cycloidal, governor, harmonic, lever, planet } from './machines';
import { cam, geneva, rack, slider } from './motions';
import { planetary } from './planetary';
import { crank, motor, spring, weight } from './power';
import { boiler, railwheel, rod, wagons } from './rails';
import { crown, rotor } from './winding';
import { alarm, chronograph, type Layer, perpetual, repeater, strike } from './works';
import { belt, chain } from './wrapped';

/** How each kind of part looks on the drawings. */
export const DRAWINGS: { [K in Part['kind']]: Drawing<Extract<Part, { kind: K }>> } = {
  ...{ gear, planetary, differential, shifter, clutch, freewheel, flywheel },
  ...{ motor, crank, spring, weight, brake, escapement, hand },
  ...{ belt, chain, rack, slider, cam, geneva },
  ...{ waterwheel, sails, turbine, steam, millstone },
  ...{ crown, rotor, date, moon, reserve },
  ...{ chronograph, alarm, strike, repeater, perpetual },
  ...{ planet, harmonic, cycloidal, lever, governor },
  ...{ railwheel, rod, wagons, boiler },
};
export const drawingOf = (part: Part) => DRAWINGS[part.kind] as unknown as Drawing<Part>;

/** A part from above, with the axis of its arbor at zero. */
export function PlanOf({ part, design, layer }: { part: Part; design: Design; layer?: Layer }) {
  const Plan = drawingOf(part).plan;
  return <Plan part={part} design={design} {...(layer ? { layer } : {})} />;
}

/** A part on an arbor that lies along x in the plane of the drawing. */
export function SideOf({ part, design }: { part: Part; design: Design }): ReactNode {
  const { side: Side, bars } = drawingOf(part);
  if (Side) return <Side part={part} design={design} />;
  return bars(part, design).flatMap((b, i) => {
    const [x, width] = [part.at + b.low, b.high - b.low];
    if (b.from === undefined)
      return [<rect key={i} x={x} y={-b.r} width={width} height={2 * b.r} fill={b.fill} />];
    const height = b.r - b.from;
    return [-b.r, b.from].map((y) => (
      <rect key={`${i} ${y}`} x={x} y={y} width={width} height={height} fill={b.fill} />
    ));
  });
}

/** Where the middle of a part is along one of its arbors. */
export function middleOn(part: Part, arborId: string): number {
  if (!specOf(part).beside || arborId === part.arborId) return part.at;
  const { low, high } = spanOn(part, arborId);
  return (low + high) / 2;
}

/** A part in the section, cut through its middle. */
export function CutOf(props: CutProps<Part>): ReactNode {
  const { part, design, x, pane } = props;
  const { cut: Cut, bars } = drawingOf(part);
  if (Cut) return <Cut {...props} />;
  const { k } = pane.eye;
  return bars(part, design, props.staff.id).flatMap((b, i) => {
    const high = middleOn(part, props.staff.id) + b.high;
    const height = Math.max(b.high === b.low ? 0.8 : 1.5, (b.high - b.low) * k);
    const [low, wide] = [b.from ?? -b.r, b.from === undefined ? 2 * b.r : b.r - b.from];
    return (b.from === undefined ? [low] : [low, -b.r]).map((from) => {
      const a = pane.project({ x: x + from, y: high });
      return <rect key={`${i} ${from}`} x={a.x} y={a.y} width={wide * k} height={height} fill={b.fill} />;
    });
  });
}

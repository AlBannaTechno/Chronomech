import type { Drivetrain } from '../engine/drivetrain';
import { BRAKE, ESCAPE, HANDS, MOTOR, PALLETS } from '../engine/machine';
import { energyColor, energyLevel } from '../scene/energyColor';

/** Colour of the dot on a part: from red for slow and strong to blue-green for fast and light. */
export function partColor(train: Drivetrain, id: string): string {
  const { machine } = train;
  const shaft =
    machine.gears.find((g) => g.id === id)?.shaftId ??
    machine.planetaries.find((p) => p.id === id)?.carrierShaftId ??
    (id === MOTOR ? machine.motor.shaftId : undefined) ??
    ([BRAKE, ESCAPE, PALLETS].includes(id) ? machine.brake.shaftId : undefined) ??
    (id === HANDS ? machine.clock?.hands.minute : undefined);
  return `#${energyColor(shaft ? energyLevel(train, shaft) : 0).getHexString()}`;
}

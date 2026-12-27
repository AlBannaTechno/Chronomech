import type { Design } from '../engine/design';

/** What the two sides of a plan are called: the one that is seen first, and the other. */
export function sidesOf(design: Design): [string, string] {
  if (design.kind === 'watch')
    return design.face === 'over' ? ['Dial side', 'Back'] : ['Bridge side', 'Dial side'];
  return design.kind === 'clock' ? ['Front', 'Back'] : ['From above', 'From below'];
}

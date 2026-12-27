import { describe, expect, it } from 'vitest';
import type { Design, EscapementPart } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { discsOf, mainPlate, staffsOf } from '../src/engine/frame';
import { anchorEnds, bobDepth } from '../src/engine/pendulum';

const swinging = EXAMPLES.flatMap(({ id, design }) =>
  design.parts
    .filter((p): p is EscapementPart => p.kind === 'escapement' && p.type === 'deadbeat')
    .map((part) => ({ id, design, part })),
);

describe.each(swinging)('the pendulum of $id', ({ design, part }) => {
  const { back, front } = anchorEnds(design, part);

  it('swings behind the back plate, where nothing is in its way', () => {
    const front = (back as number) + bobDepth(part);
    expect(front).toBeLessThan(mainPlate(design)?.z as number);
    for (const d of discsOf(design)) expect(d.low).toBeGreaterThan(front);
    for (const s of staffsOf(design)) expect(s.from).toBeGreaterThan(front);
  });

  it('hangs on an arbor that turns in both plates', () => {
    const plate = design.plates.find((p) => p.name.startsWith('Front'));
    expect(front).toBeGreaterThan(plate?.z as number);
    expect(front).toBeLessThan((plate?.z as number) + (plate?.thickness as number));
  });
});

it('stays between the plates of a clock that lies on the table', () => {
  const { design, part } = swinging[0] as { design: Design; part: EscapementPart };
  expect(anchorEnds({ ...design, pose: 'flat' }, part)).toEqual({ back: null, front: null });
});

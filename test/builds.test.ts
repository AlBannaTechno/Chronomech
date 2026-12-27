import { describe, expect, it } from 'vitest';
import type { Design } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { mainPlate } from '../src/engine/frame';
import { issues, plain } from './hand';

const names = ({ arbors, parts, plates }: Design) =>
  [arbors, parts, plates].map((list) => list.map((p) => p.name).sort());

describe.each(EXAMPLES.map((e) => [e.id, e] as const))('the build of %s', (_, example) => {
  it('begins with an empty sheet and ends as the example', () => {
    const { design, steps } = example;
    const last = steps.at(-1)?.design as Design;
    const [first] = steps;
    expect([first?.design.arbors, first?.design.parts, first?.design.plates]).toEqual([[], [], []]);
    expect(last.name).toBe(design.name);
    expect(last.pose).toBe(design.pose);
    expect(plain(last)).toEqual(plain(design));
    expect(names(last)).toEqual(names(design));
    expect(issues(last)).toEqual([]);
  });

  it('is one thing after another, each with what was done', () => {
    const { steps } = example;
    for (const [i, step] of steps.slice(1).entries()) {
      expect(step.acts.length, `step ${i + 1}`).toBeGreaterThan(0);
      expect(step.design).not.toBe(steps[i]?.design);
      // Something always stands under it, from the first part on.
      if (step.design.parts.length > 0) expect(mainPlate(step.design)).toBeDefined();
    }
    expect(steps[1]?.chapter).toBeDefined();
  });
});

import { describe, expect, it } from 'vitest';
import { find, type HandPart } from '../src/engine/design';
import { EXAMPLES } from '../src/engine/examples';
import { specOf } from '../src/engine/parts';
import { gainOf, Regulator, storesOf } from '../src/engine/regulator';
import { Train } from '../src/engine/train';
import { FIVE } from '../src/first/engine/five';
import { example } from './hand';

it('are the same machines as in the 3D view', () => {
  for (const { id, machine } of FIVE) {
    expect(example(`first-${id}`).name).toBe(machine.name);
    expect(EXAMPLES.find((e) => e.first?.id === id)?.first?.name).toBe(machine.name);
  }
  expect(FIVE).toHaveLength(5);
});

describe.each(['pocket', 'wrist', 'wall'])('the %s clock', (id) => {
  it('keeps time and runs for more than a day', () => {
    const design = example(`first-${id}`);
    const train = new Train(design);
    const escapement = find(design, 'escapement');
    if (!escapement) throw new Error('No escapement');
    for (const h of design.parts.filter((p): p is HandPart => p.kind === 'hand'))
      expect(Math.abs(gainOf(design, train, h) as number)).toBeLessThan(15);
    const regulator = new Regulator(train, escapement, storesOf(train, escapement.arborId));
    for (let t = 0; t < 30; t += 1 / 60) regulator.step(1 / 60);
    expect(regulator.read().running).toBe(true);
    expect(regulator.read().remaining).toBeGreaterThan(24 * 3600);
  });
});

it('have room for every wheel, those that wind the wristwatch included', () => {
  for (const { id } of FIVE) {
    const design = example(`first-${id}`);
    for (const p of design.parts)
      expect((specOf(p).fields?.(p, design) ?? []).filter((f) => 'bad' in f && f.bad)).toEqual([]);
  }
});

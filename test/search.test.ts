import { describe, expect, it } from 'vitest';
import { search } from '../src/ui/searching';
import { keyOf, toolsFor } from '../src/ui/tools';

const found = (query: string) => search(toolsFor('machine'), query).map((t) => t.label);

describe('finding a part by plain words', () => {
  it('knows the words people use', () => {
    expect(found('axle')[0]).toBe('Arbor');
    expect(found('shaft')[0]).toBe('Arbor');
    expect(found('cogs')[0]).toBe('Spur');
    expect(found('sprocket')).toContain('Spur');
    expect(found('electric')).toEqual(['Motor']);
  });

  it('puts the one with exactly that name first', () => {
    for (const kind of ['watch', 'clock', 'machine', 'large'] as const)
      for (const { label } of toolsFor(kind)) expect(search(toolsFor(kind), label)[0]?.label).toBe(label);
  });

  it('needs every word to fit, and finds words by their start', () => {
    expect(found('sla teeth')).toEqual(['Helical']);
    expect(found('banana')).toEqual([]);
  });
});

describe('the parts of each kind', () => {
  it('gives every entry a key of its own, and shows about ten in the toolbar', () => {
    for (const kind of ['watch', 'clock', 'machine', 'large'] as const) {
      const tools = toolsFor(kind);
      expect(new Set(tools.map(keyOf)).size).toBe(tools.length);
      const usual = tools.filter((t) => t.usual?.includes(kind));
      expect(usual.length).toBeGreaterThan(6);
      expect(usual.length).toBeLessThan(14);
    }
  });
});

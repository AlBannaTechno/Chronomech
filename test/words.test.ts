import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/engine/examples';
import { demoOf } from '../src/engine/examples/demos';
import { specOf } from '../src/engine/parts';
import { Train } from '../src/engine/train';
import { keyOf, TOOLS } from '../src/ui/tools';
import { MEANINGS } from '../src/ui/words/parts';
import { findTerms, TERMS, termFor } from '../src/ui/words/terms';

const keys = TOOLS.map(keyOf);

describe('explanations of the parts', () => {
  it('has one for every tool and for nothing else', () => {
    expect(Object.keys(MEANINGS).sort()).toEqual([...keys].sort());
  });

  it('shows every tool that makes something at work', () => {
    for (const key of keys.filter((k) => k !== 'select' && k !== 'measure')) {
      const demo = demoOf(key);
      expect(demo?.design.arbors.length, key).toBeGreaterThan(0);
      const names = demo?.design.parts.map((p) => p.name) ?? [];
      for (const name of demo?.show ?? []) expect(names, key).toContain(name);
      if (demo) expect(new Train(demo.design).conflicts, key).toEqual([]);
    }
  });
});

/** Names of lines that say all there is to say. A new line has to be explained or added here. */
const PLAIN =
  `Accuracy|Age of the moon|Belt length|Belt width|Belt runs on step|Cloth|Comes in|Crossed, to turn
the other way|Cylinder|Day|Diameter|Disc radius|Distance from the centre|Drives|Drives when it turns|Drum radius|
Fastest moment|Grain|Inside of the cylinder|Kind|Length|Length of the rod|Lifts up to|Lifts when it turns|Mass|
Material|Moves the rod|Now|Planets|Radius|Ring radius|Sails|Short months|Shows the wind of|
Smallest radius|Stands still for|Steam pressure|Steepest push|Steps in one turn|Steps, to change speed|
The watch is|Thickness|Turned at|Turns in a cage (tourbillon)|Turns in a day|Turns the other way|Water|
Way of the piston|While it runs|Width|Wind|Wheels to the hand|Window at|Winds the spring|Works|Across the sails|Across the blades|Goes round in|Drawn as wide as|Its arbor turns|
Counter goes to|Way to the counter|Distance to the counter|Length of the long hand|Shaft of the long hand|Set to day|
Set to month|Set to year|Leap years|Room behind the dial|It strikes|Quarters|Way to the bells|Driven by|The alarm is|
Goes off at, hour|Goes off at, minute|How often|Rings for|Way to the hammer|Low gong|Both gongs|High gong|Turned by|
Planet|Radius of the ball|Length of the arm|Stands at the start|Thickness of the arm|The Moon goes along|Comes out|Pins in the ring|Lobes of a disc|
Radius of a pin|Weight at the end|Pulls with up to|At the start, from straight up|Mass of the arm|Speed it holds|Mass of a ball|Length of an arm|
Weight on the sleeve|Height above its axle|Weight that rests on it|With a cab|Middle beside its axle|Chimney at|Weight of the train|Uphill|Holds back with|Hook at|
Rolls in one turn|Turns of the balls for one of the arbor|Turns to and fro|Turns each way`
    .replace(/\n/g, ' ')
    .split('|')
    .map((s) => s.trim());

describe('explanations of the words', () => {
  it('explains the technical lines in the panel of every part', () => {
    const designs = [...EXAMPLES, ...keys.flatMap((k) => demoOf(k) ?? [])].map((e) => e.design);
    const lines = designs.flatMap((d) =>
      d.parts.flatMap((p) => (specOf(p).fields?.(p, d) ?? []).map((f) => f.label)),
    );
    const open = new Set(
      lines.filter((l) => !termFor(l) && !PLAIN.includes(l) && !/^(Teeth|Pulley) o[nf] /.test(l)),
    );
    expect([...open]).toEqual([]);
  });

  it('knows a line by its name, also when a name of a part is in it', () => {
    expect(termFor('Module')?.label).toBe('Module');
    expect(termFor('Ratio to Load')?.label).toBe('Ratio');
    expect(termFor('Motor speed under load')?.label).toBe('Rpm');
    expect(termFor('Hands gain')?.label).toBe('Gain');
    expect(termFor('Spokes')?.label).toBe('Spokes');
    expect(termFor('Thickness')).toBeUndefined();
  });

  it('stands in the order of the alphabet, each word once', () => {
    const words = TERMS.map((t) => t.label);
    expect(words).toEqual([...new Set(words)].sort((a, b) => a.localeCompare(b, 'en')));
  });

  it('is found by the words people know', () => {
    expect(findTerms('tick')[0]?.label).toBe('Beats per hour');
    expect(findTerms('tooth size')[0]?.label).toBe('Module');
    expect(findTerms('friction').map((t) => t.label)).toContain('Efficiency');
  });
});

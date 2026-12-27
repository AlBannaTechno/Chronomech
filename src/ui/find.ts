import type { GearType } from '../engine/design';
import type { Tool } from '../engine/hand';
import type { Motion } from '../state/beats';
import { places } from './places';
import { keyOf } from './tools';

/** Finds the things on the screen that the hand of the player goes to. */

const seen = (e: Element | null | undefined): e is Element => (e?.getBoundingClientRect().width ?? 0) > 0;
const said = (e: Element | null | undefined) => e?.textContent?.trim();

/** The button of a tool, or the one that opens all tools where it has none of its own. */
export function toolButton(tool: Tool, type?: GearType): Element | null {
  const own = document.querySelector(`.ribbon [data-tour="${keyOf({ tool, ...(type && { type }) })}"]`);
  return seen(own) ? own : document.querySelector('.ribbon [data-tour="library"]');
}

/** A line in the panel on the right, by its name. One that is folded away is opened. */
export function lineOf(label: string): Element | null {
  const panel = document.querySelector('.properties');
  if (!panel) return null;
  if (label === 'Name') return panel.querySelector('input[aria-label="Name"]');
  const line = [...panel.querySelectorAll('.field, .check, .switch')].find((f) =>
    [f.querySelector('label'), f.querySelector('legend'), f].some((e) => said(e) === label),
  );
  const folded = line?.closest('details');
  if (folded) folded.open = true;
  line?.scrollIntoView({ block: 'nearest' });
  return line ?? null;
}

/** The row of something in the list of parts. */
export function rowOf(id: string): Element | null {
  const row = document.querySelector(`.tree [data-id="${id}"] .name`);
  row?.scrollIntoView({ block: 'nearest' });
  return row;
}

/** A button by what it says. One in the panel goes before one with the same words elsewhere. */
export const buttonOf = (label: string): Element | null =>
  [...document.querySelectorAll('.properties button'), ...document.querySelectorAll('main button')].find(
    (b) => seen(b) && said(b) === label,
  ) ?? null;

/** Where the hand goes: a thing on the screen, or just a point. Null when there is nothing to see of it. */
export function targetOf(
  motion: Motion,
  pressed: boolean,
): { box: DOMRect | null; x: number; y: number } | null {
  const on = (e: Element | null) => {
    if (!seen(e)) return null;
    const box = e.getBoundingClientRect();
    // On the right half of a line stands what is typed.
    const across = motion.to === 'field' ? 0.8 : motion.to === 'row' ? 0.3 : 0.5;
    return { box, x: box.left + box.width * across, y: box.top + box.height * 0.55 };
  };
  const spot = (p: { x: number; y: number } | null) => {
    const at = p && (places.plan?.(p) ?? places.model?.(p));
    return at ? { box: null, ...at } : null;
  };
  switch (motion.to) {
    case 'tool':
      return on(toolButton(motion.tool, motion.type));
    case 'spot':
      return spot(motion.at);
    case 'drag':
      return spot(pressed ? motion.at : motion.from);
    case 'field':
      return on(lineOf(motion.label));
    case 'row':
      return on(rowOf(motion.id)) ?? spot(motion.at);
    default:
      return on(buttonOf(motion.label));
  }
}

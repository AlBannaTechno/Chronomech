import type { Design, HandPart } from '../../engine/design';
import { offCentre } from '../../engine/parts/hand';
import { SubDial } from './calendar';
import type { Drawing } from './drawing';
import { BLUED } from './paint';

export const hand: Drawing<HandPart> = {
  plan: ({ part, design }: { part: HandPart; design: Design }) => {
    const l = part.length;
    const w = l * { hour: 0.045, minute: 0.026, second: 0.009, day: 0.02 }[part.shows];
    return (
      <>
        {offCentre(design, part) && <SubDial part={part} />}
        <g data-hand={`${part.shows} ${part.arborId} ${part.faces}`}>
          <path
            d={`M${w * 0.7} ${-l * 0.16}L${w} ${l * 0.72}L0 ${l}L${-w} ${l * 0.72}L${-w * 0.7} ${-l * 0.16}Z`}
            fill={part.shows === 'second' ? '#b0472a' : BLUED}
          />
        </g>
      </>
    );
  },
  // Thinner than any line, so it shows as one.
  bars: (p) => [{ low: 0, high: 0, r: p.length, fill: BLUED }],
};

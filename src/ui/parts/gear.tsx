import { memo } from 'react';
import { bodyOf, coneAngle, type GearPart, outerRadius, wormRadius } from '../../engine/design';
import { boreOf } from '../../engine/face';
import { PINION, pitchRadius } from '../../engine/gear';
import type { CutProps, Drawing } from './drawing';
import { FILL, facePath } from './paint';

/** A gear seen along its arbor. */
export const GearInk = memo(function GearInk({ gear, bore }: { gear: GearPart; bore: number }) {
  return (
    <>
      <g data-spin={bodyOf(gear)}>
        <path d={facePath(gear, bore)} fill={FILL[gear.material]} fillRule="evenodd" />
        {gear.type === 'bevel' && (
          <circle r={pitchRadius(gear) - Math.sin(coneAngle(gear)) * gear.width - gear.module} fill="none" />
        )}
        {gear.loose && <circle r={bore * 1.3} fill={FILL.bronze} />}
      </g>
      <circle className="pitch" r={pitchRadius(gear)} />
    </>
  );
});

/** Outline of a lying bevel gear: the wide end, the narrow end, and their radii. */
function cone(part: GearPart) {
  const angle = coneAngle(part);
  const r = outerRadius(part);
  return {
    r,
    far: part.at + (part.facing ?? 1) * part.width * Math.cos(angle),
    small: r - part.width * Math.sin(angle),
  };
}

/** The teeth on the near side of a gear that lies flat along x, once it has turned by an angle. */
export function sideTeeth(part: GearPart, angle: number): string {
  const [low, high] = [part.at - part.width / 2, part.at + part.width / 2];
  const lines: string[] = [];
  if (part.type === 'worm') {
    const pitch = Math.PI * part.module;
    // Half a turn is in sight. The thread of a right-handed worm falls to the right.
    const half = (((part.helix ?? 1) >= 0 ? 1 : -1) * (pitch * part.teeth)) / 2;
    const r = outerRadius(part);
    const moved = (((-half * angle) / Math.PI) % pitch) - Math.abs(half);
    for (
      let x = low - pitch + (((moved % pitch) + pitch) % pitch) - Math.abs(half);
      x < high + Math.abs(half);
      x += pitch
    ) {
      const [from, to] = [Math.max(low, Math.min(high, x)), Math.max(low, Math.min(high, x + half))];
      if (from === to) continue;
      const y = (at: number) => r - (2 * r * (at - x)) / half;
      lines.push(`M${from} ${y(from)}L${to} ${y(to)}`);
    }
    return lines.join('');
  }
  const { r, far, small } =
    part.type === 'bevel' ? cone(part) : { r: outerRadius(part), far: high, small: outerRadius(part) };
  const near = part.type === 'bevel' ? part.at : low;
  const twist = (part.width * Math.tan(((part.helix ?? 0) * Math.PI) / 180)) / pitchRadius(part);
  for (let i = 0; i < part.teeth; i++) {
    const a = angle + (i / part.teeth) * 2 * Math.PI;
    if (Math.sin(a) < 0.12) continue;
    lines.push(
      `M${near} ${(r * Math.cos(a - twist / 2)).toFixed(3)}L${far} ${(small * Math.cos(a + twist / 2)).toFixed(3)}`,
    );
  }
  return lines.join('');
}

const Teeth = ({ part }: { part: GearPart }) => (
  <path className="fine" data-teeth={part.id} d={sideTeeth(part, 0)} />
);

function Side({ part }: { part: GearPart }) {
  const r = outerRadius(part);
  const [low, high] = [part.at - part.width / 2, part.at + part.width / 2];
  if (part.type === 'bevel') {
    const { far, small } = cone(part);
    const back = part.at - (part.facing ?? 1) * part.width * 0.35;
    return (
      <>
        <path
          d={`M${part.at} ${-r}L${far} ${-small}V${small}L${part.at} ${r}L${back} ${r * 0.62}V${-r * 0.62}Z`}
          fill={FILL[part.material]}
        />
        <Teeth part={part} />
      </>
    );
  }
  const pitch = part.type === 'worm' ? wormRadius(part) : pitchRadius(part);
  return (
    <>
      <rect x={low} y={-r} width={part.width} height={2 * r} fill={FILL[part.material]} />
      {part.type !== 'internal' && <Teeth part={part} />}
      <path className="pitch" d={`M${low} ${pitch}H${high}M${low} ${-pitch}H${high}`} />
    </>
  );
}

function Cut({ part: gear, x, pane }: CutProps<GearPart>) {
  const { k } = pane.eye;
  const r = gear.type === 'worm' ? wormRadius(gear) : outerRadius(gear);
  const a = pane.project({ x: x - r, y: gear.at + gear.width / 2 });
  const pitch = pitchRadius(gear);
  const height = gear.width * k;
  const teeth =
    (gear.type === 'internal' ? 4 : gear.profile === 'watch' && gear.teeth <= PINION ? 2.4 : 2.2) *
    gear.module *
    k;
  return (
    <>
      <rect x={a.x} y={a.y} width={2 * r * k} height={height} fill={FILL[gear.material]} />
      {/* The toothed rims at both ends, as they are cut in a section. */}
      <rect className="teeth" x={a.x} y={a.y} width={teeth} height={height} />
      <rect className="teeth" x={a.x + 2 * r * k - teeth} y={a.y} width={teeth} height={height} />
      {[-1, 1].map((side) => {
        const at = pane.project({ x: x + side * pitch, y: 0 }).x;
        return <path key={side} className="pitch" d={`M${at} ${a.y - 5}V${a.y + height + 5}`} />;
      })}
    </>
  );
}

export const gear: Drawing<GearPart> = {
  plan: ({ part, design }) => <GearInk gear={part} bore={boreOf(design, part.arborId)} />,
  bars: (p) => [{ low: -p.width / 2, high: p.width / 2, r: outerRadius(p), fill: FILL[p.material] }],
  ...{ side: Side, cut: Cut },
};

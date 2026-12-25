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

function Side({ part }: { part: GearPart }) {
  const r = outerRadius(part);
  const [low, high] = [part.at - part.width / 2, part.at + part.width / 2];
  if (part.type === 'worm') {
    const pitch = Math.PI * part.module;
    const slant = (part.helix ?? 1) >= 0 ? pitch / 2 : -pitch / 2;
    const count = Math.floor(part.width / pitch);
    const lines = Array.from({ length: count }, (_, i) => {
      const x = part.at + (i - (count - 1) / 2) * pitch;
      return `M${x - slant / 2} ${-r}L${x + slant / 2} ${r}`;
    });
    return (
      <>
        <rect x={low} y={-r} width={part.width} height={2 * r} fill={FILL[part.material]} />
        <path d={lines.join('')} />
        <path
          className="pitch"
          d={`M${low} ${wormRadius(part)}H${high}M${low} ${-wormRadius(part)}H${high}`}
        />
      </>
    );
  }
  if (part.type === 'bevel') {
    const facing = part.facing ?? 1;
    const cone = coneAngle(part);
    const far = part.at + facing * part.width * Math.cos(cone);
    const small = r - part.width * Math.sin(cone);
    const back = part.at - facing * part.width * 0.35;
    return (
      <path
        d={`M${part.at} ${-r}L${far} ${-small}V${small}L${part.at} ${r}L${back} ${r * 0.62}V${-r * 0.62}Z`}
        fill={FILL[part.material]}
      />
    );
  }
  return (
    <>
      <rect x={low} y={-r} width={part.width} height={2 * r} fill={FILL[part.material]} />
      <path
        className="pitch"
        d={`M${low} ${pitchRadius(part)}H${high}M${low} ${-pitchRadius(part)}H${high}`}
      />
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

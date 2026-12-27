import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Design } from '../engine/design';
import { wallsOf } from '../engine/housing';
import { Icon, type IconName } from '../first/ui/Icon';
import { targetOf } from '../first/ui/Own';
import { Slider } from '../first/ui/Slider';
import { wakeSound } from '../scene/sound';
import { useShow } from '../state/show';
import { type Angle, useStore } from '../state/store';
import { fixed } from '../ui/format';
import { timed } from './story';

/** Whether bridges, a second plate, walls or a case stand in front of the wheels. */
const covered = (design: Design) =>
  design.plates.length > 1 || design.case !== undefined || wallsOf(design) !== null;

/** Everything about how the model is shown, in one slim column beside it. */
export function Rail() {
  const { design, cut, explode, cover, sound, set } = useStore();
  const { turntable, xray, dots, wide } = useShow();
  const put = useShow.setState;
  const [open, setOpen] = useState<'section' | 'layers' | null>(null);
  const rail = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      // Turning the model while a slider is open is exactly what the slider is for.
      const at = targetOf(e);
      if (at && !rail.current?.contains(at) && !at.closest('.stage')) setOpen(null);
    };
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  }, [open]);

  const flip = (which: 'section' | 'layers') => setOpen(open === which ? null : which);
  return (
    <section className="rail card" aria-label="View tools" ref={rail}>
      <Tool icon="turn" name="Rotate" on={turntable} onClick={() => put({ turntable: !turntable })} />
      <Tool icon="xray" name="X-ray" on={xray} onClick={() => put({ xray: !xray })} />
      {covered(design) && (
        <Tool
          icon="covers"
          name="Covers"
          title="Show or hide the plates and bridges in front of the wheels"
          on={cover === 'solid'}
          onClick={() => set({ cover: cover === 'solid' ? 'hidden' : 'solid' })}
        />
      )}
      <Tool
        icon="section"
        name="Section"
        on={cut !== null}
        expanded={open === 'section'}
        onClick={() => flip('section')}
      >
        <Slider
          id="slice"
          label="Cut away the front"
          value={cut ?? 0}
          max={0.95}
          step={0.01}
          readout={fixed((cut ?? 0) * 100, 0)}
          unit="%"
          onChange={(v) => set({ cut: v > 0 ? v : null })}
        />
      </Tool>
      <Tool
        icon="layers"
        name="Layers"
        on={explode > 0}
        expanded={open === 'layers'}
        onClick={() => flip('layers')}
      >
        <Slider
          id="explode"
          label="Pull the layers apart"
          value={explode}
          max={1}
          step={0.01}
          readout={fixed(explode * 100, 0)}
          unit="%"
          onChange={(v) => set({ explode: v })}
        />
      </Tool>
      <Tool icon="labels" name="Dots" on={dots} onClick={() => put({ dots: !dots })} />
      {timed(design) && (
        <Tool
          icon="sound"
          name="Sound"
          on={sound}
          onClick={() => {
            // A browser only allows sound that begins with a click.
            if (!sound) wakeSound();
            set({ sound: !sound });
          }}
        />
      )}
      <Tool icon="wide" name="Full view" on={wide} onClick={() => put({ wide: !wide })} />
      <Tool
        icon="reset"
        name="Reset"
        onClick={() => {
          setOpen(null);
          put({ xray: false, tour: null, wide: false, dots: true });
          set({ cut: null, explode: 0, cover: 'solid', selection: [], angle: { to: 'free' } });
        }}
      />
    </section>
  );
}

interface ToolProps {
  icon: IconName;
  name: string;
  title?: string;
  on?: boolean;
  /** Whether what belongs to it is open beside it. */
  expanded?: boolean;
  onClick: () => void;
  children?: ReactNode;
}

function Tool({ icon, name, title = name, on, expanded, onClick, children }: ToolProps) {
  return (
    <div className="tool">
      <button type="button" aria-pressed={on} aria-expanded={expanded} title={title} onClick={onClick}>
        <Icon name={icon} />
        {name}
      </button>
      {expanded && <div className="flyout card">{children}</div>}
    </div>
  );
}

/** Something that stands has a front and a back. Something that lies is seen from above and is turned over. */
export function ViewBar() {
  const { design, flipped, set } = useStore();
  const upright = design.pose === 'upright';
  const angles: { to: Angle; label: string }[] = [
    { to: 'free', label: 'Overview' },
    upright ? { to: 'front', label: 'Front' } : { to: 'top', label: 'Above' },
    { to: 'side', label: 'Side' },
    ...(upright ? [{ to: 'back' as const, label: 'Rear' }] : []),
  ];
  const look = (to: Angle, turned = flipped) =>
    set({ angle: { to }, selection: [], ...(turned === flipped ? {} : { flipped: turned }) });
  return (
    <section className="viewbar card" aria-label="Look from">
      {angles.map((a) => (
        <button type="button" key={a.to} onClick={() => look(a.to)}>
          {a.label}
        </button>
      ))}
      {!upright && (
        <button type="button" onClick={() => look('free', !flipped)}>
          Turn over
        </button>
      )}
    </section>
  );
}

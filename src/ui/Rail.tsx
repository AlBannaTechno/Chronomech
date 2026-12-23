import { useEffect, useRef, useState } from 'react';
import { wakeSound } from '../scene/sound';
import { useStore } from '../state/store';
import { fixed } from './format';
import { Icon, type IconName } from './Icon';
import { Slider } from './Slider';

/** Everything about how the model is shown, in one slim column beside it. */
export function Rail() {
  const { look, annotations, turntable, sound, slice, explode, wide, mode, machine, set } = useStore();
  const [open, setOpen] = useState<'section' | 'layers' | null>(null);
  const rail = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      // Turning the model while a slider is open is exactly what the slider is for.
      if (e.target instanceof Element && !rail.current?.contains(e.target) && !e.target.closest('.stage'))
        setOpen(null);
    };
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  }, [open]);

  const flip = (which: 'section' | 'layers') => setOpen(open === which ? null : which);
  return (
    <section className="rail card" aria-label="View tools" ref={rail}>
      {mode === 'run' && (
        <Tool icon="turn" name="Rotate" on={turntable} onClick={() => set({ turntable: !turntable })} />
      )}
      <Tool
        icon="xray"
        name="X-ray"
        on={look === 'xray'}
        onClick={() => set({ look: look === 'xray' ? 'solid' : 'xray' })}
      />
      <div className="tool">
        <Tool
          icon="section"
          name="Section"
          on={slice > 0}
          expanded={open === 'section'}
          onClick={() => flip('section')}
        />
        {open === 'section' && (
          <div className="flyout card">
            <Slider
              id="slice"
              label="Cut away the front"
              value={slice}
              max={0.95}
              step={0.01}
              readout={fixed(slice * 100, 0)}
              unit="%"
              onChange={(v) => set({ slice: v })}
            />
          </div>
        )}
      </div>
      <div className="tool">
        <Tool
          icon="layers"
          name="Layers"
          on={explode > 0}
          expanded={open === 'layers'}
          onClick={() => flip('layers')}
        />
        {open === 'layers' && (
          <div className="flyout card">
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
          </div>
        )}
      </div>
      <Tool icon="labels" name="Dots" on={annotations} onClick={() => set({ annotations: !annotations })} />
      {machine.clock && mode === 'run' && (
        <Tool
          icon="sound"
          name="Sound"
          on={sound}
          onClick={() => {
            wakeSound();
            set({ sound: !sound });
          }}
        />
      )}
      <Tool icon="wide" name="Full view" on={wide} onClick={() => set({ wide: !wide })} />
      <Tool
        icon="reset"
        name="Reset"
        onClick={() => {
          setOpen(null);
          set({
            look: 'solid',
            slice: 0,
            explode: 0,
            selected: null,
            tour: null,
            wide: false,
            annotations: true,
            camera: { preset: 'overview' },
          });
        }}
      />
    </section>
  );
}

interface ToolProps {
  icon: IconName;
  name: string;
  on?: boolean;
  expanded?: boolean;
  onClick: () => void;
}

function Tool({ icon, name, on, expanded, onClick }: ToolProps) {
  return (
    <button type="button" aria-pressed={on} aria-expanded={expanded} title={name} onClick={onClick}>
      <Icon name={icon} />
      {name}
    </button>
  );
}

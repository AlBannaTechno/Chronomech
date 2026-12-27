import { useEffect, useRef, useState } from 'react';
import type { Advice as Said } from '../engine/join';
import { analyse } from '../state/analysis';
import { usePanels } from '../state/panels';
import { usePlayer } from '../state/player';
import { type Tool, useStore } from '../state/store';
import { Icon } from './Icon';
import { put } from './place';

/** Tools that draw something of their own, where advice about gears would be in the way. */
const BUSY: Tool[] = ['plate', 'rect', 'frame', 'bridge', 'measure'];

/** The button that puts it right. */
export function Fix({ fix }: { fix: NonNullable<Said['fix']> }) {
  return (
    <button
      type="button"
      className="act"
      onClick={() => {
        const { design, set } = useStore.getState();
        const made = fix.make();
        if (made) put(design, made);
        else
          set({ notice: 'There is no free place for it. Move the parts apart, or drag it there yourself.' });
      }}
    >
      {fix.label}
    </button>
  );
}

/** Says at the drawing why something does not turn, or what makes it turn, until everything does. */
export function Advice() {
  const { design, draft, tool, running, playing, set } = useStore();
  // While a design is played, it is only there for the steps that press its button.
  const pressed = usePlayer((s) => s.going && s.beats[s.at]?.motions.some((m) => m.to === 'button'));
  const { tour } = usePanels();
  const [hushed, setHushed] = useState<string | null>(null);
  const advice = analyse(design).advice();
  /** The design that needed advice a moment ago, to say when it needs none any more. */
  const needy = useRef<string | undefined>(undefined);
  const [joined, setJoined] = useState(false);
  useEffect(() => {
    if (advice) needy.current = design.id;
    setJoined(!advice && !running && needy.current !== undefined && needy.current === design.id);
    if (!advice && running) needy.current = undefined;
  }, [advice, design.id, running]);

  if (draft || tour !== null || BUSY.includes(tool) || (playing && !pressed)) return null;
  if (!advice)
    return joined && design.parts.length > 0 ? (
      <section className="advice" role="status">
        <Icon name="check" />
        <div>
          <b>Everything is joined</b>
          <p>Press Run to see it turn.</p>
        </div>
        <button type="button" className="main" onClick={() => set({ running: true })}>
          <Icon name="play" /> Run
        </button>
      </section>
    ) : null;
  // While it runs, what stands still is worth saying again.
  if (hushed === advice.title && !(running && advice.stuck)) return null;
  return (
    <section className="advice" role="status" data-stuck={advice.stuck}>
      <Icon name={advice.stuck ? 'alert' : 'motor'} />
      <div>
        <b>{advice.title}</b>
        <p>{advice.text}</p>
      </div>
      {advice.fix && <Fix fix={advice.fix} />}
      {!(running && advice.stuck) && (
        <button
          type="button"
          className="round"
          title="Hide this"
          aria-label="Hide this"
          onClick={() => setHushed(advice.title)}
        >
          <Icon name="close" />
        </button>
      )}
    </section>
  );
}

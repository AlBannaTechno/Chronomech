import { useSyncExternalStore } from 'react';
import { KITS } from '../engine/design';
import { analyse } from '../state/analysis';
import { play } from '../state/player';
import { copyLink, framed, linkTo, useShared } from '../state/share';
import { useStore } from '../state/store';
import { Icon } from './Icon';
import { Model } from './Model';
import { goHome } from './navigate';

/** Below this the drawings have no room beside each other. */
const SMALL = '(max-width: 700px)';
const watchSize = (listener: () => void) => {
  const query = window.matchMedia(SMALL);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};

/** Whether the design is only shown, because the screen is that of a phone and there is something to see. */
export function useViewer(): boolean {
  const small = useSyncExternalStore(watchSize, () => window.matchMedia(SMALL).matches);
  const tools = useShared((s) => s.tools);
  const empty = useStore((s) => s.design.arbors.length + s.design.plates.length === 0);
  // The hand has no room for the tools there either, so what is built is shown in 3D.
  const playing = useStore((s) => s.playing);
  return small && (playing || (!tools && !empty));
}

/** A design on a phone: the 3D model to look at from all sides and to run. */
export function Viewer({ covered }: { covered: boolean }) {
  const { design, running, cover, set } = useStore();
  const steps = useStore((s) => s.past.length + s.future.length);
  const { train } = analyse(design);
  const locked = train.conflicts.length > 0;
  const pass = async () => {
    const { kind, text } = await linkTo(design);
    // Where the phone can hand a link on by itself, it knows more ways than the clipboard.
    if (kind === 'link' && !framed() && typeof navigator.share === 'function')
      await navigator.share({ title: design.name, url: text }).catch(() => undefined);
    else await copyLink(design);
  };
  return (
    <main className="viewer" inert={covered}>
      <header>
        <button type="button" className="round" aria-label="Home" title="Home" onClick={goHome}>
          <Icon name="back" />
        </button>
        <h1>{design.name}</h1>
        <small>{KITS[design.kind].label}</small>
      </header>
      <Model />
      <footer>
        <div>
          <button
            type="button"
            className="main"
            disabled={!train.root || locked}
            onClick={() => set({ running: !running })}
          >
            <Icon name={running ? 'pause' : 'play'} /> {running ? 'Stop' : 'Run'}
          </button>
          <button
            type="button"
            className="act"
            aria-pressed={cover !== 'solid'}
            onClick={() => set({ cover: cover === 'solid' ? 'clear' : 'solid' })}
          >
            <Icon name="cut" /> See inside
          </button>
          {steps > 0 && (
            <button type="button" className="act" onClick={() => play()}>
              <Icon name="play" /> See it built
            </button>
          )}
          <button type="button" className="act" onClick={() => void pass()}>
            <Icon name="copy" /> Share
          </button>
        </div>
        <p>
          {!train.root
            ? 'Nothing drives it yet, so it stands still.'
            : locked
              ? 'Its gears lock each other, so it cannot run.'
              : 'Drag to look at it from all sides.'}
        </p>
        <p>
          <b>Open on a computer to change it.</b> The drawings need more room than there is here.{' '}
          <button type="button" className="link" onClick={() => useShared.setState({ tools: true })}>
            Show them anyway
          </button>
        </p>
      </footer>
    </main>
  );
}

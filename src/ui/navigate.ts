import { useEffect } from 'react';
import { hasDesign } from '../engine/files/link';
import { show, useFiles } from '../state/files';
import { useFirst } from '../state/first';
import { addressed, arriving, bare, openAddress } from '../state/share';
import { closeShow, useShow } from '../state/show';
import { useStore } from '../state/store';

/** One step out: of the tool, then of the selection, then of a single view. False when there is nothing left. */
export function stepOut(): boolean {
  const { tool, selection, view, set } = useStore.getState();
  if (tool !== 'select') set({ tool: 'select', notice: null });
  else if (selection.length > 0) set({ selection: [] });
  else if (view !== 'all') set({ view: 'all' });
  else return false;
  return true;
}

export const goHome = () =>
  useStore.getState().set({ start: true, tool: 'select', running: false, draft: null, notice: null });

/** How many steps back it is to the start screen. */
function depth(): number {
  const { start, view } = useStore.getState();
  const inside = useFiles.getState().window ? 1 : 0;
  if (useFirst.getState().shown) return 1;
  const shown = useShow.getState().on ? 1 : 0;
  return (start ? 0 : view === 'all' ? 1 : 2) + inside + shown;
}

/**
 * Makes the Back button of the browser do the same as the ones on screen. The history gets an entry for
 * each step in. Steps back on screen leave their entries behind, to be used again or passed over.
 *
 * A design that came with a link keeps it in the address for as long as nobody changes it, so that reloading
 * shows it again. The entry below it is the start screen.
 */
export function useBrowserBack() {
  useEffect(() => {
    let level: number = history.state?.level ?? 0;
    // Where no link was ever opened, as in a frame, the address is left alone.
    const address = (hash = addressed()): [url?: string] =>
      hash || hasDesign(window.location.hash) ? [bare() + hash] : [];
    const settle = () => {
      const [url] = address();
      if (url && window.location.hash !== addressed()) history.replaceState({ level }, '', url);
    };
    const follow = () => {
      while (level < depth()) {
        level++;
        history.pushState({ level }, '', ...address());
      }
      settle();
    };
    /** Another link was put into the address of this page. */
    const onHash = () => {
      if (history.state !== null || !arriving()) return;
      level = Math.max(level, 1);
      history.replaceState({ level }, '');
      void openAddress().finally(follow);
    };
    const onPop = (e: PopStateEvent) => {
      if (e.state === null && arriving()) return;
      const to: number = e.state?.level ?? 0;
      const forward = to > level;
      level = to;
      if (forward) return settle();
      if (level >= depth()) history.back();
      else {
        const { view, set } = useStore.getState();
        if (useFirst.getState().shown) useFirst.setState({ shown: null });
        else if (useShow.getState().on) closeShow();
        else if (useFiles.getState().window) show(null);
        else if (view === 'all') goHome();
        else set({ view: 'all' });
        follow();
      }
    };
    if (history.state === null) history.replaceState({ level }, '', ...address(''));
    follow();
    const stops = [useStore, useFiles, useFirst, useShow].map((store) => store.subscribe(follow));
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onHash);
    return () => {
      for (const stop of stops) stop();
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);
}

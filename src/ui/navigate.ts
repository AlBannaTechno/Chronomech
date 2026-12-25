import { useEffect } from 'react';
import { show, useFiles } from '../state/files';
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
  return (start ? 0 : view === 'all' ? 1 : 2) + inside;
}

/**
 * Makes the Back button of the browser do the same as the ones on screen. The history gets an entry for
 * each step in. Steps back on screen leave their entries behind, to be used again or passed over.
 */
export function useBrowserBack() {
  useEffect(() => {
    let level: number = history.state?.level ?? 0;
    const follow = () => {
      while (level < depth()) {
        level++;
        history.pushState({ level }, '');
      }
    };
    const onPop = (e: PopStateEvent) => {
      const to: number = e.state?.level ?? 0;
      const forward = to > level;
      level = to;
      if (forward) return;
      if (level >= depth()) history.back();
      else {
        const { view, set } = useStore.getState();
        if (useFiles.getState().window) show(null);
        else if (view === 'all') goHome();
        else set({ view: 'all' });
        follow();
      }
    };
    follow();
    const stops = [useStore.subscribe(follow), useFiles.subscribe(follow)];
    window.addEventListener('popstate', onPop);
    return () => {
      for (const stop of stops) stop();
      window.removeEventListener('popstate', onPop);
    };
  }, []);
}

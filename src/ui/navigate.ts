import { useEffect } from 'react';
import { useStore } from '../state/store';
import { endTour } from './Tour';

/** One step out: of what is open on top, then from running to building, then to the start screen. */
export function goBack() {
  const { start, mode, set } = useStore.getState();
  if (start || closeTop()) return;
  if (mode === 'run') set({ mode: 'design', slice: 0 });
  else goHome();
}

/** Closes whatever lies on top of the workspace. False when there is nothing. */
export function closeTop(): boolean {
  const { carry, tour, wide, selected, set } = useStore.getState();
  if (carry) set({ carry: null });
  else if (tour !== null) endTour();
  else if (wide) set({ wide: false });
  else if (selected) set({ selected: null });
  else return false;
  return true;
}

export function goHome() {
  if (useStore.getState().tour !== null) endTour();
  useStore.getState().set({ start: true, wide: false, selected: null, carry: null, notice: null });
}

/** How many steps back it is to the start screen. */
function depth(): number {
  const { start, mode, tour, wide, selected } = useStore.getState();
  if (start) return 0;
  return 1 + (mode === 'run' ? 1 : 0) + (tour !== null || wide || selected ? 1 : 0);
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
        goBack();
        follow();
      }
    };
    follow();
    const stop = useStore.subscribe(follow);
    window.addEventListener('popstate', onPop);
    return () => {
      stop();
      window.removeEventListener('popstate', onPop);
    };
  }, []);
}

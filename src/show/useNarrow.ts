import { useSyncExternalStore } from 'react';

/** Below this the panels lie closer together, see `first.css`. */
const NARROW = '(max-width: 1099px)';
const watch = (listener: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};
export const useNarrow = () => useSyncExternalStore(watch, () => window.matchMedia(NARROW).matches);

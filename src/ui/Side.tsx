import { type ReactNode, useSyncExternalStore } from 'react';
import { analyse } from '../state/analysis';
import { type Side as Name, usePanels } from '../state/panels';
import { useStore } from '../state/store';
import { Icon } from './Icon';

/** Held upright, a tablet has no room for both panels and the drawings. */
const NARROW = '(max-width: 1000px)';
const watchWidth = (listener: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};

/** Which of the two side panels are put away. */
export function useFolded(): Record<Name, boolean> {
  const narrow = useSyncExternalStore(watchWidth, () => window.matchMedia(NARROW).matches);
  const { tree = narrow, properties = false } = usePanels((s) => s.folded);
  return { tree, properties };
}

/** A panel beside the drawings, or the narrow strip that brings it back. */
export function Side({ name, away, children }: { name: Name; away: boolean; children: ReactNode }) {
  const fold = usePanels((s) => s.fold);
  const label = name === 'tree' ? 'Parts' : 'Properties';
  if (away)
    return (
      <button
        type="button"
        className={`strip ${name}`}
        title={`Bring back the ${label.toLowerCase()}`}
        aria-expanded={false}
        onClick={() => fold(name, false)}
      >
        <Icon name={name === 'tree' ? 'unfold' : 'fold'} />
        <span>{label}</span>
        {name === 'properties' && <Trouble />}
      </button>
    );
  return (
    <>
      {children}
      <button
        type="button"
        className={`put-away of-${name}`}
        title={`Put the ${label.toLowerCase()} away, for more room`}
        aria-label={`Put the ${label.toLowerCase()} away`}
        aria-expanded={true}
        onClick={() => fold(name, true)}
      >
        <Icon name={name === 'tree' ? 'fold' : 'unfold'} />
      </button>
    </>
  );
}

/** The check of the design stands among the properties, so a fault must not go unseen with them. */
function Trouble() {
  const count = useStore((s) => analyse(s.design).issues.filter((i) => i.level === 'error').length);
  if (count === 0) return null;
  return (
    <b className="trouble">
      <Icon name="alert" /> {count}
      <span className="sr"> to correct</span>
    </b>
  );
}

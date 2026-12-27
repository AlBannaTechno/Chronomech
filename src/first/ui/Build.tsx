import { firstExample } from '../../engine/examples';
import { useFirst } from '../../state/first';
import { openExample, playExample } from '../../state/player';
import { FIVE } from '../engine/five';
import { useStore } from '../store';
import { Icon } from './Icon';

/** The ways from looking to building: the same machine, drawn in millimetres, to change or to see it made. */
export function Build() {
  const machine = useStore((s) => s.machine);
  const example = firstExample(FIVE.find((f) => f.machine === machine)?.id ?? '');
  if (!example) return null;
  const go = (how: () => void) => {
    how();
    useFirst.setState({ shown: null });
  };
  return (
    <>
      <button
        type="button"
        className="main"
        title="Opens the same machine as a drawing that you can change"
        onClick={() => go(() => openExample(example))}
      >
        Change it in the workshop
      </button>
      <button type="button" className="second" onClick={() => go(() => playExample(example))}>
        <Icon name="play" /> See it built, step by step
      </button>
    </>
  );
}

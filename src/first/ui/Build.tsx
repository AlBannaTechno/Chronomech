import { firstDesign } from '../../engine/examples';
import { useFirst } from '../../state/first';
import { useStore as useWorkshop } from '../../state/store';
import { FIVE } from '../engine/five';
import { useStore } from '../store';

/** The way from looking to building: the same machine, drawn in millimetres, to take apart and to change. */
export function Build() {
  const machine = useStore((s) => s.machine);
  const design = firstDesign(FIVE.find((f) => f.machine === machine)?.id ?? '');
  if (!design) return null;
  return (
    <button
      type="button"
      className="main"
      title="Opens the same machine as a drawing that you can change"
      onClick={() => {
        useFirst.setState({ shown: null });
        useWorkshop.getState().open(design);
      }}
    >
      Change it in the workshop
    </button>
  );
}

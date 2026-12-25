import { remove } from '../../engine/compose';
import type { Design, Part } from '../../engine/design';
import { PARTS, specOf } from '../../engine/parts';
import { betterSeat, inTheWay, reseat } from '../../engine/parts/seat';
import { wakeSound } from '../../scene/sound';
import { analyse } from '../../state/analysis';
import { simulation } from '../../state/simulation';
import { useStore } from '../../state/store';
import { Fix } from '../Advice';
import { Fact } from '../Fields';

/** Presses a button of a part. A design that stands still starts to run, or nothing would happen. */
function press(id: string, key: string) {
  const { running, sound, set } = useStore.getState();
  if (!running) set({ running: true });
  if (sound) wakeSound();
  simulation.push(id, key);
}

/** The buttons of a part, as things are right now. */
export function ActButtons({ part }: { part: Part }) {
  useStore((s) => s.readings);
  const { buttons } = simulation.actsOf(part.id);
  if (buttons.length === 0) return null;
  return (
    <div className="quick">
      {buttons.map((b) => (
        <button type="button" key={b.key} disabled={b.off} onClick={() => press(part.id, b.key)}>
          {b.label}
        </button>
      ))}
    </div>
  );
}

/** What a part does while the design runs: what it shows now, and its buttons. */
export function Acts({ design, part }: { design: Design; part: Part }) {
  // The readings come several times a second while it runs.
  useStore((s) => s.readings);
  const spec = specOf(part);
  if (!spec.act) return null;
  const { reads } = simulation.actsOf(part.id);
  return (
    <>
      <Reseat {...{ design, part }} />
      {reads.map((r) => (
        <Fact key={r.label} label={r.label} {...(r.bad ? { bad: true } : {})}>
          {r.text}
        </Fact>
      ))}
      <ActButtons part={part} />
    </>
  );
}

/** Offers to take away a hand that is in the way, or to go to the arbor that turns at the right speed. */
function Reseat({ design, part }: { design: Design; part: Part }) {
  const { every, numbers, choices } = specOf(part);
  if (!every) return null;
  const hand = part.kind === 'chronograph' ? undefined : inTheWay(design, part);
  if (hand)
    return (
      <Fix
        fix={{
          label: `Take away ${hand.name}`,
          make: () => ({ design: remove(design, [hand.id]), id: part.id }),
        }}
      />
    );
  const better = betterSeat(design, analyse(design).train, part, every);
  if (!better) return null;
  const add = PARTS[part.kind].add;
  if (!add) return null;
  // Settings stay, and what follows from the place is worked out again.
  const keep = ['name', ...Object.keys(numbers ?? {}), ...Object.keys(choices?.() ?? {})].filter(
    (key) => !PLACED.includes(key),
  );
  return (
    <Fix
      fix={{
        label: `Move it to ${better.name}`,
        make: () => reseat(design, part, better.id, (d, arborId) => add(d, arborId) as never, keep),
      }}
    />
  );
}
const PLACED = ['per', 'faces', 'width', 'size', 'edge', 'length', 'distance', 'direction', 'radius'];

/** The name of a part, and what it shows right now. */
export function ActName({ part }: { part: Part }) {
  useStore((s) => s.readings);
  return [part.name, ...simulation.actsOf(part.id).reads.map((r) => r.text)].join(': ');
}

/** The parts with buttons but without a switch, with the name of each. */
export function ActControls({ parts }: { parts: Part[] }) {
  useStore((s) => s.readings);
  return parts
    .filter((p) => simulation.actsOf(p.id).buttons.length > 0)
    .map((part) => (
      <fieldset key={part.id} className="switch">
        <legend>
          <ActName part={part} />
        </legend>
        <ActButtons part={part} />
      </fieldset>
    ));
}

import { type KeyboardEvent, type PointerEvent, useRef } from 'react';
import { type Sizes, usePanels } from '../state/panels';

const LIMITS: Record<keyof Sizes, [least: number, most: number, usual: number]> = {
  plan: [0.25, 0.8, 0.55],
  section: [0.12, 0.7, 0.3],
  graphs: [0.12, 0.5, 0.2],
};

/** The edge between two drawings. It can be dragged, moved with the arrow keys, and double-clicked to go back. */
export function Splitter({ edge, label }: { edge: keyof Sizes; label: string }) {
  const { sizes, resize } = usePanels();
  const own = useRef<HTMLHRElement>(null);
  const [least, most, usual] = LIMITS[edge];
  const share = sizes[edge] ?? usual;
  const set = (to: number) => resize(edge, Math.min(most, Math.max(least, to)));
  const upright = edge === 'plan';

  const move = (e: PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = own.current?.parentElement?.getBoundingClientRect();
    if (!box) return;
    set(upright ? (e.clientX - box.left) / box.width : (box.bottom - e.clientY) / box.height);
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    set(share + step * 0.02);
  };
  return (
    <hr
      ref={own}
      className={`splitter of-${edge}`}
      tabIndex={0}
      title="Drag to share the space. Double-click to go back."
      aria-label={label}
      aria-orientation={upright ? 'vertical' : 'horizontal'}
      {...{
        'aria-valuenow': Math.round(share * 100),
        'aria-valuemin': least * 100,
        'aria-valuemax': most * 100,
      }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={move}
      onDoubleClick={() => resize(edge, null)}
      onKeyDown={key}
    />
  );
}

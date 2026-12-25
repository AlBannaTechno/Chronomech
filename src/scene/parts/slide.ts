/** Where sliding sleeves and discs were last seen, so that they move on from there after a change. */
const seen = new Map<string, number>();

/** Moves toward a place in a few frames, starting from where the part was before the design changed. */
export function slide(id: string, to: number, move: (now: number) => void): () => void {
  let now = seen.get(id) ?? to;
  move(now);
  return () => {
    if (now === to) return;
    now = Math.abs(to - now) < 0.004 * Math.max(1, Math.abs(to)) ? to : now + (to - now) * 0.18;
    seen.set(id, now);
    move(now);
  };
}

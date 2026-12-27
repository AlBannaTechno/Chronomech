/** Something that can be found by words. */
export interface Findable {
  label: string;
  text?: string;
  words?: string;
}

const split = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** How well one word of the search fits an entry. Zero when it does not. */
function fit(query: string, entry: Findable): number {
  const best = (text: string, whole: number, start: number) =>
    Math.max(0, ...split(text).map((w) => (w === query ? whole : w.startsWith(query) ? start : 0)));
  return Math.max(best(entry.label, 10, 8), best(entry.words ?? '', 7, 5), best(entry.text ?? '', 3, 2));
}

/** Entries that have every word of the search, the best first. An empty search keeps them all. */
export function search<T extends Findable>(entries: T[], query: string): T[] {
  // "gears" should find what "gear" finds.
  const words = split(query).map((w) => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));
  if (words.length === 0) return entries;
  const whole = split(query).join(' ');
  return entries
    .map((entry) => {
      const fits = words.map((w) => fit(w, entry));
      // Who types the name of something means that one.
      const named = split(entry.label).join(' ') === whole ? 5 : 0;
      return { entry, score: fits.includes(0) ? 0 : fits.reduce((a, b) => a + b, named) };
    })
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((e) => e.entry);
}

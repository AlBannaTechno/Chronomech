import { KNOWN, PLAIN, SAME } from './words';

/** A number in a sentence, once words like "eight" are written as digits. */
export const N = '(\\d+(?:\\.\\d+)?)';

const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
/** Words after which "one" is a number and not a thing. */
const COUNTED =
  /^(day|days|hour|hours|week|weeks|month|months|year|minute|minutes|second|seconds|turn|turns|rpm|m|kg|kw|hp|ton|nm|pair|stone|to|and|hundred|thousand|beat|tick|time)$/;

const countOf = (word: string): number | null => {
  const one = ONES.indexOf(word);
  if (one >= 0) return one;
  const ten = TENS.indexOf(word);
  return ten >= 0 ? (ten + 2) * 10 : null;
};

/** "three thousand five hundred" to 3500. Words that are not numbers stay as they are. */
function countIn(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    const word = words[i] as string;
    const next = words[i + 1] ?? '';
    const large = next === 'hundred' || next === 'thousand';
    if (word === 'couple' || word === 'dozen') {
      if (/^an?$/.test(out.at(-1) ?? '')) out.pop();
      out.push(word === 'dozen' ? '12' : '2');
      i += next === 'of' ? 2 : 1;
      continue;
    }
    const starts = countOf(word) !== null || ((word === 'a' || word === 'an' || /^\d/.test(word)) && large);
    if (!starts || (word === 'one' && !COUNTED.test(next))) {
      out.push(word);
      i++;
      continue;
    }
    let [total, part] = [0, 0];
    for (let first = true; i < words.length; i++, first = false) {
      const w = words[i] as string;
      const value = countOf(w) ?? (/^\d+(\.\d+)?$/.test(w) && first ? Number(w) : null);
      if (value !== null) {
        // "fifty one" is one number, "eight one" is two.
        if (!first && part > 0 && !(part % 100 === 0 || (part % 10 === 0 && part % 100 > 10 && value < 10)))
          break;
        part += value;
      } else if (first && /^an?$/.test(w)) part = 1;
      else if (w === 'hundred') part = (part || 1) * 100;
      else if (w === 'thousand') [total, part] = [total + (part || 1) * 1000, 0];
      else if (w === 'and' && part % 100 === 0 && countOf(words[i + 1] ?? '') !== null && total + part >= 100)
        continue;
      else break;
    }
    out.push(String(total + part));
  }
  return out;
}

/** How many letters are wrong, where two that changed places count as one. More than `most` is not counted. */
export function lettersOff(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const [above, before] = [rows[i - 1] as number[], rows[i - 2]];
      const same = a[i - 1] === b[j - 1];
      let least = Math.min(
        (above[j] as number) + 1,
        (row[j - 1] as number) + 1,
        (above[j - 1] as number) + (same ? 0 : 1),
      );
      if (before && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        least = Math.min(least, (before[j - 2] as number) + 1);
      row.push(least);
    }
    rows.push(row);
  }
  return (rows[a.length] as number[])[b.length] as number;
}

const VOWELS = /[aeiou]/g;
/** The word that somebody meant to type, or null when nothing is near enough. */
export function meant(word: string): string | null {
  if (word.length < 3 || /\d/.test(word) || KNOWN.has(word) || PLAIN.has(word) || SAME[word]) return null;
  let found: string | null = null;
  let least = Infinity;
  for (const known of KNOWN) {
    if (known.length < 4) continue;
    const most = known.length >= 8 ? 2 : 1;
    // The first letter is seldom wrong, but it can change places with the second one.
    const start = known[0] === word[0] || (known[0] === word[1] && known[1] === word[0]);
    if (!start) continue;
    const off = lettersOff(word, known, most);
    if (off > most) continue;
    // Short words are near to many others, so only a missing letter, a double one or a wrong vowel counts.
    if (known.length === 4 && word.length === 4 && word.replace(VOWELS, '') !== known.replace(VOWELS, '')) {
      if ([...word].sort().join('') !== [...known].sort().join('')) continue;
    }
    // Of two that are as near, the one of the same length was more likely meant.
    const score = off + Math.abs(known.length - word.length) / 10;
    if (score < least) [found, least] = [known, score];
  }
  return found;
}

/** A sentence with its numbers in digits and one spelling for each unit, that gives away what was read. */
export class Sentence {
  /** What nobody has read yet. A dot stands where something was taken out. */
  rest: string;
  /** Typing errors that were put right. */
  fixed: [wrong: string, right: string][] = [];

  constructor(text: string) {
    let t = text.slice(0, 400).toLowerCase().normalize('NFKC');
    t = t
      .replace(/([a-z])[’']s\b/g, '$1')
      .replace(/[’‘`']/g, '')
      .replace(/[“”"]/g, ' inch_ ')
      .replace(/(\d) ?inch_ /g, '$1 inch ')
      .replace(/inch_/g, ' ');
    t = t
      .replace(/[×✕]/g, ' times ')
      .replace(/(\d) ?⁄ ?(\d)/g, '$1/$2')
      .replace(/(\d)\s*°/g, '$1 degrees')
      .replace(/%/g, ' percent ');
    t = t
      .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
      .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
      .replace(/(\d),(\d)/g, '$1.$2');
    // "3.000 rpm" is three thousand in much of the world.
    t = t.replace(/\b(\d{1,3})\.000(?= ?(rpm|turns|rev|vph|bph))/g, '$1000').replace(/(\d) 000\b/g, '$1000');
    t = t
      .replace(/(\d) ?k\b(?! ?[gw])/g, '$1000')
      .replace(/\br ?\/ ?min\b|\brev\w* ?\/ ?min\w*|\bu ?\/ ?min\b|\b1 ?\/ ?min\b/g, ' rpm ');
    t = t
      .replace(/\bn[ .·*]?m\b/g, ' nm ')
      .replace(/\bkm ?\/ ?h\b/g, ' ')
      .replace(/\bv ?\/ ?h\b|\ba ?\/ ?h\b/g, ' vph ');
    t = t.replace(/(\d+) (\d)\/(\d+)/g, (_, a, b, c) => String(Number(a) + Number(b) / Number(c)));
    t = t
      .replace(/\b1\/([2-9]\d*)\b/g, (_, a) => String(Number((1 / Number(a)).toPrecision(6))))
      .replace(/(\d)\s*\/\s*(\d)/g, '$1 to $2');
    t = t.replace(/(\d)\s*(?:-+>?|–|—|→|=>)\s*(\d)/g, '$1 to $2').replace(/→|->|=>/g, ' to ');
    t = t
      .replace(/(\d)\s*:\s*(\d)/g, '$1:$2')
      .replace(/(\d)([a-z])/g, '$1 $2')
      .replace(/([a-z])(\d)/g, '$1 $2');
    t = t
      .replace(/(\d)\.(?!\d)/g, '$1 ,')
      .replace(/(^|[^\d]):|:(?!\d)/g, '$1 ')
      .replace(/([^\d]|^)\./g, '$1,');
    t = t.replace(/[,;!?()[\]]/g, ' , ').replace(/[^a-z0-9.:,]+/g, ' ');
    const words = t
      .split(' ')
      .filter(Boolean)
      .flatMap((word) => {
        const right = meant(word);
        if (right) this.fixed.push([word, right]);
        const now = right ?? word;
        return (SAME[now] ?? now).split(' ');
      });
    this.rest = ` ${countIn(words).join(' ')} `;
  }

  has = (pattern: RegExp) => pattern.test(this.rest);

  /** Reads the first place that fits, and takes it out. */
  take(pattern: RegExp, stand = '·'): RegExpExecArray | null {
    const found = pattern.exec(this.rest);
    if (!found) return null;
    const [before, after] = [this.rest.slice(0, found.index), this.rest.slice(found.index + found[0].length)];
    this.rest = `${before} ${stand} ${after}`.replace(/ +/g, ' ');
    return found;
  }

  /** Writes something in another way, everywhere. */
  swap(pattern: RegExp, by: string | ((...parts: string[]) => string)) {
    this.rest = this.rest.replace(pattern, by as string);
  }
}

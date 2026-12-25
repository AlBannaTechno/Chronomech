import type { Design } from '../design';
import { fromFile, type Opened, toFile } from './file';

/**
 * A whole design as a line of letters, for the part of an address after `#`, which browsers never send to a
 * server. It is the same text as a design file, compressed, so it goes through the same checks.
 */

/** Stands before the letters in a link, and in a code that is passed on by itself. */
const IN_LINK = '#design=';
const IN_CODE = 'chronomech:';
/** How the letters are packed. It is the first of them, and changes when an older app could not unpack them. */
const PACKING = '1';

/** Far more than any design needs. Messages and addresses stop working long before. */
const LONGEST = 200_000;
/** A short code can be made to unpack into an endless text, so unpacking stops here. Bytes. */
const LARGEST = 2_000_000;

const DAMAGED =
  'This link or code is damaged, or a piece of it is missing. Copy all of it again, or ask for the design as a file.';
const NEWER = 'This link comes from a newer Chronomech. Reload the page, then open it again.';

async function through(bytes: Uint8Array<ArrayBuffer>, way: GenericTransformStream, most = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(way).getReader();
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(pieces).arrayBuffer());
    size += value.length;
    if (size > most) {
      await reader.cancel();
      throw new Error('Too large');
    }
    pieces.push(value);
  }
}

function toLetters(bytes: Uint8Array): string {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
const fromLetters = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** What to put after the address of the app. This way of packing also has a checksum. */
export async function toHash(design: Design): Promise<string> {
  const text = new TextEncoder().encode(toFile(design, 0));
  return `${IN_LINK}${PACKING}${toLetters(await through(text, new CompressionStream('deflate')))}`;
}

/** The same for places where a link cannot work. */
export const toCode = (hash: string) => hash.replace(IN_LINK, IN_CODE);

/** The letters of a design in a link, a code, or a message around one of them. */
function lettersIn(text: string): string[] {
  const found = /(?:#design=|chronomech:)\s*([\w-]+(?:\s+[\w-]+)*)/i.exec(text.slice(0, LONGEST * 2))?.[1];
  if (!found) return [];
  // A mail program may have broken it into lines. Or the words of a message go on after it.
  return [...new Set([found.split(/\s/, 1)[0] as string, found.replace(/\s/g, '')])];
}
export const hasDesign = (text: string) => lettersIn(text).length > 0;

/** Reads the design in a link, a code or the text of a file, and says in one sentence what is wrong with it. */
export async function fromText(text: string): Promise<Opened> {
  if (text.trimStart().startsWith('{')) return fromFile(text);
  const all = lettersIn(text);
  if (all.length === 0)
    return { problem: 'There is no Chronomech design in this text. A code starts with "chronomech:".' };
  let problem = DAMAGED;
  for (const letters of all) {
    if (letters.length > LONGEST) continue;
    if (/^\d/.test(letters) && letters[0] !== PACKING) {
      problem = NEWER;
      continue;
    }
    try {
      const bytes = await through(fromLetters(letters.slice(1)), new DecompressionStream('deflate'), LARGEST);
      return fromFile(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      // Damaged, cut short, or not only the code.
    }
  }
  return { problem };
}

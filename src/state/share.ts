import { create } from 'zustand';
import type { Design } from '../engine/design';
import { fromText, hasDesign, toCode, toHash } from '../engine/files/link';
import { isDesign } from './designs';
import { show, tell, useFiles } from './files';
import { useStore } from './store';

/**
 * Where the app has its own address on the web, or nothing. It is set when the app is built, with
 * VITE_HOME=https://example.org/ (see `vite.home.ts`). Links from a page in a frame lead there.
 */
export const HOME: string = import.meta.env?.VITE_HOME ?? '';
/** Set when that address asks for a password (see `middleware.ts`). */
export const LOCKED = !!import.meta.env?.VITE_LOCKED;

/** Inside another page, where nobody sees the address of this one. */
export const framed = () => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};

/** Address of the page without what comes after `#`. */
export const bare = () => window.location.pathname + window.location.search;

/** What a link to a design starts with, or null when there is no address that would open here again. */
export function base(): string | null {
  const { protocol, origin } = window.location;
  if (framed()) return HOME || null;
  return /^https?:$/.test(protocol) ? origin + bare() : HOME || window.location.href.replace(/#.*$/, '');
}

interface Shared {
  /** A design that came with a link, for as long as nobody has changed it, and that link. */
  design: Design | null;
  hash: string;
  /** Set when somebody wants the drawing tools on a small screen all the same. */
  tools: boolean;
}
export const useShared = create<Shared>()(() => ({ design: null, hash: '', tools: false }));

/** Keeps the app for use without a network, but only at its own address. A frame or a test build has no use for it. */
export function keepOffline() {
  if (!import.meta.env.PROD || !HOME || framed() || !window.location.href.startsWith(HOME)) return;
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => undefined));
}

/** What belongs in the address bar now: the link of a design that came with one, or nothing. */
export function addressed(): string {
  const { design, hash } = useShared.getState();
  const s = useStore.getState();
  return design !== null && !s.start && s.design === design ? hash : '';
}

/** Whether the address of the page has a design in it that is not on screen yet. */
export const arriving = () => hasDesign(window.location.hash) && window.location.hash !== addressed();

/**
 * Shows the design in the address. It has no id, so nothing is saved, and the first change makes a copy of
 * one's own, as with the examples.
 */
export async function openAddress() {
  const { hash } = window.location;
  const opened = await fromText(hash);
  if ('problem' in opened) return tell(opened.problem, true);
  const { id: _, ...design } = opened.design;
  if (!isDesign(design)) return tell('This design is damaged and cannot be opened.', true);
  useShared.setState({ design, hash });
  show(null);
  useStore.getState().open(design);
}

/** The link to a design, or a code for it where no link would work. */
export async function linkTo(design: Design): Promise<{ kind: 'link' | 'code'; text: string; code: string }> {
  const hash = await toHash(design);
  const [at, code] = [base(), toCode(hash)];
  return at === null ? { kind: 'code', text: code, code } : { kind: 'link', text: at + hash, code };
}

/** The older way to copy, which some frames allow when they do not allow the newer one. */
function copySelected(text: string): boolean {
  const field = document.createElement('textarea');
  const before = document.activeElement;
  field.value = text;
  field.style.position = 'fixed';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  }
}

/** Puts a text on the clipboard, or shows it to be copied by hand where that is not allowed. */
export async function copyText(text: string, what: 'link' | 'code') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    if (!copySelected(text)) {
      useFiles.setState({ shown: { name: `Copy the ${what}`, text, what }, notice: null });
      return false;
    }
  }
  tell(
    what === 'link'
      ? 'The link is copied. Whoever opens it sees this design and can run it.'
      : 'The code is copied. It goes under "Open a file or a code" on the start page.',
  );
  return true;
}

export async function copyLink(design: Design) {
  const { kind, text } = await linkTo(design);
  return copyText(text, kind);
}

import { create } from 'zustand';
import { EXTENSION, fromFile, isSound, type Opened } from '../engine/files/file';
import { zipped } from '../engine/files/zip';
import { freeName, isDesign, newId } from './designs';
import { likewise, noSteps, unpack } from './steps';
import { useStore } from './store';

/** Everything that goes in and out of the app as a file. */
export type FileWindow = 'files' | 'sheet' | 'parts' | 'video' | 'open';

interface Files {
  window: FileWindow | null;
  /** One line about what happened to a file, or why it did not. */
  notice: { text: string; bad: boolean } | null;
  /** What the browser did not let us save or copy, to be copied by hand. It is a file, unless it says what it is. */
  shown: { name: string; text: string; what?: string } | null;
}
export const useFiles = create<Files>()(() => ({ window: null, notice: null, shown: null }));

export const show = (window: FileWindow | null) =>
  useFiles.setState({ window, shown: null, ...(window ? { notice: null } : {}) });

let timer = 0;
export function tell(text: string, bad = false) {
  window.clearTimeout(timer);
  useFiles.setState({ notice: { text, bad } });
  if (!bad) timer = window.setTimeout(() => useFiles.setState({ notice: null }), 6000);
}

/** The 3D view puts its ways to take a picture and to be filmed here. */
export const camera: {
  take: (() => Promise<Blob | null>) | null;
  film: ((film: Film) => Promise<void>) | null;
} = { take: null, film: null };

/** What the 3D view has to know to be filmed. It asks for one picture after the other. */
export interface Film {
  width: number;
  height: number;
  /** Goes around the machine, to and fro, or stays where it is. */
  turn: 'around' | 'sway' | 'still';
  /** Seconds, which the camera needs to be back in time. */
  length: number;
  /** Moves the machine on, and says at which second the next picture is. No picture yet, or none any more. */
  next: () => number | 'wait' | 'end';
  /** Gets each picture while it is still on the canvas. */
  take: (canvas: HTMLCanvasElement) => void;
}

/** Far more than any design needs, with its whole history. */
const LARGEST = 5e7;

/** Opens a design from a file, as a new one beside those that are already there. */
export async function openFile(file: File) {
  if (file.size > LARGEST) return tell('This file is too large to be a design.', true);
  let text: string;
  try {
    text = await file.text();
  } catch {
    return tell('The browser could not read this file.', true);
  }
  openText(fromFile(text));
}

/** Opens what was read from a file, or from a code that was pasted. */
export function openText(opened: Opened) {
  if ('problem' in opened) return tell(opened.problem, true);
  const { design } = opened;
  if (!isDesign(design)) return tell('This design is damaged and cannot be opened.', true);
  show(null);
  useFiles.setState({ notice: null });
  // How it was made comes along, unless something in it is damaged.
  const { past, future } = unpack(opened.steps ?? null, design);
  const steps = [...past, ...future].every(isSound) ? { past, future } : noSteps;
  const own = { ...design, id: newId(), name: freeName(design.name) };
  useStore.getState().open(likewise(own, design), steps);
}

/** Asks for a file. The answer comes later, or never. */
export function chooseFile() {
  const input = document.createElement('input');
  input.type = 'file';
  // Some phones know only the last part of the ending.
  input.accept = `${EXTENSION},.json,application/json`;
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) void openFile(file);
  };
  input.click();
}

// ---------------------------------------------------------------- saving

/** The way to save files where the page is published as an artifact on claude.ai. */
interface Downloads {
  save: (file: { filename: string; data: string | Blob }) => Promise<unknown>;
}
interface Host {
  use: (name: 'downloads') => Promise<Downloads | null>;
}
/** Such a page may be slow to answer, but nobody waits longer than this for a click to do something. */
const PATIENCE = 4000;

const host = () => {
  const found = (window as { claude?: Host }).claude;
  return typeof found?.use === 'function' ? found : null;
};
let asked: Promise<Downloads | null> | null = null;
/** Asked for as soon as the app starts, so that the answer is there when it is needed. */
export function prepareDownloads() {
  asked ??=
    host()
      ?.use('downloads')
      .catch(() => null) ?? null;
}

const REASONS: Record<string, string> = {
  too_large: 'This file is too large to be saved from here.',
  rate_limited: 'Those were many files at once. Wait a minute, then try again.',
};

/** Hands a file to the person: through the page's host, as an ordinary download, or as text to copy. */
export async function deliver(name: string, data: string | Uint8Array<ArrayBuffer> | Blob, type: string) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  if (host()) {
    prepareDownloads();
    const late = new Promise<null>((resolve) => window.setTimeout(resolve, PATIENCE, null));
    const downloads = await Promise.race([asked, late]);
    if (downloads) {
      // Published pages may not save drawings as DXF, but they may in a ZIP. Videos are tried as they are first.
      for (const packed of name.endsWith('.dxf')
        ? [true]
        : type.startsWith('video/')
          ? [false, true]
          : [false]) {
        const file = packed ? zipped(name, new Uint8Array(await blob.arrayBuffer())) : blob;
        const filename = packed ? name.replace(/\w+$/, 'zip') : name;
        try {
          await downloads.save({
            filename,
            data: file instanceof Blob ? file : new Blob([file], { type: 'application/zip' }),
          });
          return tell(`Saved as ${filename}.`);
        } catch (error) {
          const code = String((error as { code?: unknown } | null)?.code);
          if (code === 'declined') return;
          const reason = REASONS[code];
          if (reason) return tell(reason, true);
        }
      }
    }
  } else if (window.origin !== 'null') {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return tell(`Saved as ${name}.`);
  }
  if (typeof data === 'string') useFiles.setState({ shown: { name, text: data }, notice: null });
  else
    tell(
      'This page may not save files on your computer. Open Chronomech in a window of its own to do so.',
      true,
    );
}

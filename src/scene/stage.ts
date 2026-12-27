import type { Design } from '../engine/design';
import { EXAMPLES } from '../engine/examples';
import type { Exhibit, Viewport } from './Viewport';

/**
 * The one 3D view of the app. It takes a while to load and to get its materials ready, so this is done ahead of
 * time, while the start screen is open. Afterwards it is kept, and only moves to where it is shown.
 */
let loading: Promise<typeof import('./Viewport')> | null = null;
let kept: { viewport: Viewport; started: Promise<void> } | null = null;
/** WebGPU is still young. If the graphics driver drops it, carry on with WebGL. */
let forceWebGL = false;
/** Told when the graphics are gone: whether there is another way to try. */
const listeners = new Set<(again: boolean) => void>();

const load = () => {
  loading ??= import('./Viewport').catch((error) => {
    // Without a network it may work the next time.
    loading = null;
    throw error;
  });
  return loading;
};

function drop() {
  const gone = kept;
  kept = null;
  gone?.viewport.dispose();
}

/** The 3D view, once its first picture is drawn. That is of the open design, unless there is a sample. */
async function get(sample?: Design): Promise<Viewport> {
  const { Viewport } = await load();
  if (!kept) {
    const viewport = new Viewport({
      forceWebGL,
      onDeviceLost: () => {
        if (kept?.viewport !== viewport) return;
        const again = !forceWebGL;
        drop();
        forceWebGL = true;
        for (const tell of listeners) tell(again);
      },
    });
    kept = { viewport, started: viewport.start(sample) };
  }
  const { viewport, started } = kept;
  try {
    await started;
  } catch (error) {
    if (kept?.viewport === viewport) drop();
    throw error;
  }
  return viewport;
}

/**
 * Gets everything ready that does not depend on the design. A watch has something of every material: metals, a
 * printed dial and springs that bend. A failure shows when the view is needed.
 */
export const prepare = () => void get(EXAMPLES[0]?.design).catch(() => undefined);

/** Resolves once the browser has shown what is on the page now. */
export const shown = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/** Puts the 3D view into a place on the page. Gives back what takes it away again. */
export function enter(
  host: HTMLElement,
  tell: { ready: (viewport: Viewport) => void; lost: (again: boolean) => void; failed: (e: unknown) => void },
  exhibit?: Exhibit,
): () => void {
  let here: Viewport | null = null;
  let left = false;
  const open = async () => {
    // The page comes first, and says that the 3D view is on its way.
    await shown();
    const viewport = await get();
    if (left) return;
    here = viewport;
    await viewport.attach(host, exhibit);
    if (!left) tell.ready(viewport);
  };
  open().catch((error) => !left && tell.failed(error));
  listeners.add(tell.lost);
  return () => {
    left = true;
    listeners.delete(tell.lost);
    here?.detach(host);
  };
}

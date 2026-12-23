import type { Design } from '../engine/design';

/**
 * Keeps designs beside the page itself, privately for each person, where the page is published as an artifact
 * on claude.ai. Such pages run in a frame without storage of their own.
 */
interface Snapshot {
  data: () => { json?: unknown } | undefined;
}
interface Doc {
  set: (value: { json: string; saved: number }) => Promise<unknown>;
  delete: () => Promise<unknown>;
}
interface Database {
  doc: (path: string) => Doc;
  collection: (path: string) => { get: () => Promise<{ docs: Snapshot[] }> };
}
interface Host {
  use: ((name: 'db') => Promise<Database | null>) &
    ((name: 'user') => Promise<{ id: () => Promise<string> } | null>);
}

/** A drag or a typed number should become one write, not ten. */
const PAUSE = 800;

export class Remote {
  private readonly waiting = new Map<string, Design | null>();
  private timer = 0;
  private busy = false;

  private constructor(
    private readonly db: Database,
    private readonly home: string,
    private readonly onResult: (saved: boolean) => void,
  ) {
    document.addEventListener('visibilitychange', () => void this.flush());
  }

  /** Null where the page is not published, or the visitor cannot keep anything. */
  static async connect(onResult: (saved: boolean) => void) {
    const host = (window as { claude?: Host }).claude;
    if (typeof host?.use !== 'function') return null;
    try {
      const [db, user] = await Promise.all([host.use('db'), host.use('user')]);
      const id = await user?.id();
      if (!db || !id) return null;
      const home = `data/users/${id}`;
      const { docs } = await db.collection(home).get();
      const designs = docs.flatMap((d) => {
        try {
          return [JSON.parse(String(d.data()?.json)) as unknown];
        } catch {
          return [];
        }
      });
      return { remote: new Remote(db, home, onResult), designs };
    } catch {
      return null;
    }
  }

  put(id: string, design: Design | null) {
    this.waiting.set(id, design);
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), PAUSE);
  }

  /** One write at a time, so that an older version never lands on top of a newer one. */
  private async flush() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const [id, design] of this.waiting) {
        this.waiting.delete(id);
        const doc = this.db.doc(`${this.home}/${id}`);
        try {
          await (design ? doc.set({ json: JSON.stringify(design), saved: Date.now() }) : doc.delete());
          this.onResult(true);
        } catch {
          this.onResult(false);
        }
      }
    } finally {
      this.busy = false;
    }
  }
}

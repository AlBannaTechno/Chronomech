/**
 * Keeps designs beside the page itself, privately for each person, where the page is published as an artifact
 * on claude.ai. Such pages run in a frame without storage of their own.
 */
interface Snapshot {
  data: () => { id?: unknown; json?: unknown } | undefined;
}
interface Doc {
  set: (value: { id: string; json: string; saved: number }) => Promise<unknown>;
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
const STEPS = 'lists/steps';

export class Remote {
  private readonly waiting = new Map<string, string | null>();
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
      const [{ docs }, kept] = await Promise.all([
        db.collection(home).get(),
        // Without its history a design is still worth opening.
        db
          .collection(`${home}/${STEPS}`)
          .get()
          .catch(() => ({ docs: [] })),
      ]);
      const designs = docs.flatMap((d) => {
        try {
          return [JSON.parse(String(d.data()?.json)) as unknown];
        } catch {
          return [];
        }
      });
      const steps = kept.docs.flatMap((d) => {
        const { id: own, json } = d.data() ?? {};
        return own && json ? [[String(own), String(json)] as const] : [];
      });
      return { remote: new Remote(db, home, onResult), designs, steps };
    } catch {
      return null;
    }
  }

  put(id: string, design: object | null) {
    this.queue(id, design && JSON.stringify(design));
  }
  /** The history of a design, in a list of its own. */
  putSteps(id: string, steps: string | null) {
    this.queue(`${STEPS}/${id}`, steps);
  }

  private queue(path: string, json: string | null) {
    this.waiting.set(path, json);
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), PAUSE);
  }

  /** One write at a time, so that an older version never lands on top of a newer one. */
  private async flush() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const [path, json] of this.waiting) {
        this.waiting.delete(path);
        const doc = this.db.doc(`${this.home}/${path}`);
        const id = path.split('/').at(-1) as string;
        const design = path === id;
        try {
          await (json === null ? doc.delete() : doc.set({ id, json, saved: Date.now() }));
          if (design) this.onResult(true);
        } catch {
          // The design itself is safe when only its history does not fit.
          if (design) this.onResult(false);
        }
      }
    } finally {
      this.busy = false;
    }
  }
}

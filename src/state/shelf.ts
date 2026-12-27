/** Room for histories in the browser. It is far larger than that for the designs, but answers a moment later. */
const NAME = 'chronomech';
const STORE = 'steps';

let opened: Promise<IDBDatabase | null> | null = null;
/** Null where the browser does not allow it, as in some frames and private windows. */
function open(): Promise<IDBDatabase | null> {
  opened ??= new Promise((resolve) => {
    try {
      const asked = indexedDB.open(NAME, 1);
      asked.onupgradeneeded = () => asked.result.createObjectStore(STORE);
      asked.onsuccess = () => resolve(asked.result);
      asked.onerror = () => resolve(null);
      asked.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opened;
}

async function use<T>(mode: IDBTransactionMode, what: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  if (!db) throw new Error('No room for histories');
  return new Promise<T>((resolve, reject) => {
    const work = db.transaction(STORE, mode);
    const asked = what(work.objectStore(STORE));
    work.oncomplete = () => resolve(asked.result);
    work.onabort = () => reject(work.error);
    work.onerror = () => reject(work.error);
  });
}

export const shelf = {
  /** What was put there, or null. */
  get: (id: string) =>
    use('readonly', (s) => s.get(id) as IDBRequest<string | undefined>).then(
      (text) => text ?? null,
      () => null,
    ),
  /** Whether it has arrived there. */
  put: (id: string, text: string) =>
    use('readwrite', (s) => s.put(text, id)).then(
      () => true,
      () => false,
    ),
  remove: (id: string) => use('readwrite', (s) => s.delete(id)).catch(() => undefined),
};

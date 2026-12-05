/**
 * A tiny key-value store on the phone (IndexedDB, one "kv" store per database).
 *
 * `get`: a read that fails comes back undefined, for things that can be fetched again (caches).
 * `read`: for things kept only here (trail cams, gadgets, encryption keys): undefined only when
 * nothing's saved, and it throws when the phone can't be read, so a hiccup is never mistaken for
 * "nothing saved" and written back over what's really there.
 *
 * Android can close the database while the app's in the background; the next call opens it again
 * (and tries once more) instead of failing from then on.
 */
export class StorageUnreadable extends Error {
  constructor(name: string) {
    super(`Couldn't read ${name} on this phone. Close the app and open it again.`);
  }
}

export function kvStore(name: string) {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const open = () => {
    dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("kv")) req.result.createObjectStore("kv");
      };
      req.onsuccess = () => {
        const db = req.result;
        // Closed under us (the system, or another tab upgrading): open afresh next time.
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
      req.onblocked = () => {
        dbPromise = null;
        reject(new Error("blocked"));
      };
    });
    return dbPromise;
  };
  /** Runs one request, opening the database again and retrying once if the connection had gone. */
  async function run<T>(mode: IDBTransactionMode, work: (kv: IDBObjectStore) => IDBRequest | null): Promise<T> {
    let last: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const db = await open();
        return await new Promise<T>((resolve, reject) => {
          const tx = db.transaction("kv", mode);
          const req = work(tx.objectStore("kv"));
          tx.oncomplete = () => resolve((req ? req.result : undefined) as T);
          tx.onerror = () => reject(tx.error ?? req?.error);
          tx.onabort = () => reject(tx.error ?? new Error("aborted"));
        });
      } catch (err) {
        last = err;
        dbPromise = null;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
      }
    }
    throw last;
  }
  return {
    async get<T>(key: string): Promise<T | undefined> {
      if (typeof indexedDB === "undefined") return undefined;
      try {
        return await run<T | undefined>("readonly", (kv) => kv.get(key));
      } catch {
        return undefined;
      }
    },
    /** Undefined: nothing saved. Throws StorageUnreadable when the phone couldn't be read. */
    async read<T>(key: string): Promise<T | undefined> {
      if (typeof indexedDB === "undefined") return undefined;
      try {
        return await run<T | undefined>("readonly", (kv) => kv.get(key));
      } catch {
        throw new StorageUnreadable(name);
      }
    },
    async put(key: string, value: unknown): Promise<void> {
      if (typeof indexedDB === "undefined") return;
      try {
        await run("readwrite", (kv) => kv.put(value, key));
      } catch {
        /* not kept, then */
      }
    },
    async drop(keys: string[]): Promise<void> {
      if (typeof indexedDB === "undefined" || !keys.length) return;
      try {
        await run("readwrite", (kv) => {
          for (const key of keys) kv.delete(key);
          return null;
        });
      } catch {
        /* fine */
      }
    },
  };
}

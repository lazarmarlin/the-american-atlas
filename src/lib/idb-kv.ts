/**
 * A tiny key-value store on the phone (IndexedDB, one "kv" store per database). Reads that fail
 * come back undefined and writes that fail are dropped: everything kept this way can be fetched again.
 */
export function kvStore(name: string) {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const open = () => {
    dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("kv")) req.result.createObjectStore("kv");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
    return dbPromise;
  };
  return {
    async get<T>(key: string): Promise<T | undefined> {
      if (typeof indexedDB === "undefined") return undefined;
      try {
        const db = await open();
        return await new Promise<T | undefined>((resolve, reject) => {
          const req = db.transaction("kv").objectStore("kv").get(key);
          req.onsuccess = () => resolve(req.result as T | undefined);
          req.onerror = () => reject(req.error);
        });
      } catch {
        return undefined;
      }
    },
    async put(key: string, value: unknown): Promise<void> {
      if (typeof indexedDB === "undefined") return;
      try {
        const db = await open();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction("kv", "readwrite");
          tx.objectStore("kv").put(value, key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        /* not kept, then */
      }
    },
    async drop(keys: string[]): Promise<void> {
      if (typeof indexedDB === "undefined" || !keys.length) return;
      try {
        const db = await open();
        const tx = db.transaction("kv", "readwrite");
        for (const key of keys) tx.objectStore("kv").delete(key);
      } catch {
        /* fine */
      }
    },
  };
}

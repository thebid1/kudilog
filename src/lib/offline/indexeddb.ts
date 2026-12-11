import type {
  CachedCloseoutRecord,
  OfflineStoreBackend,
  SyncQueueItem,
  SyncStatusMeta,
} from "./types";

const DB_NAME = "kudilog_live_offline_v1";
const DB_VERSION = 1;
const STORE_CLOSEOUTS = "closeouts_cache";
const STORE_SYNC_QUEUE = "sync_queue";
const STORE_META = "kv_meta";
const META_KEY = "sync_meta";

const DEFAULT_META: SyncStatusMeta = {
  lastSyncedAt: null,
  appliedMutationIds: [],
  nextSequence: 1,
};

function sortQueueItems(items: SyncQueueItem[]): SyncQueueItem[] {
  return [...items].sort((a, b) => {
    if (a.sequence !== b.sequence) {
      return a.sequence - b.sequence;
    }
    return a.createdAt.localeCompare(b.createdAt);
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () =>
      reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

export function openKudilogDatabase(
  idbFactory?: IDBFactory,
): Promise<IDBDatabase> {
  const factory =
    idbFactory ?? (typeof window !== "undefined" ? window.indexedDB : undefined);

  if (!factory) {
    return Promise.reject(new Error("IndexedDB is unavailable in this environment."));
  }

  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_CLOSEOUTS)) {
        db.createObjectStore(STORE_CLOSEOUTS, { keyPath: "closeoutDate" });
      }

      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        const queueStore = db.createObjectStore(STORE_SYNC_QUEUE, {
          keyPath: "clientMutationId",
        });
        queueStore.createIndex("by_sequence", "sequence", { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

export class IndexedDbOfflineStoreBackend implements OfflineStoreBackend {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private readonly factory?: IDBFactory;

  constructor(factory?: IDBFactory) {
    this.factory = factory;
  }

  private getDb(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = openKudilogDatabase(this.factory).catch((err) => {
        this.dbPromise = null;
        throw err;
      });
    }
    return this.dbPromise;
  }

  async getAllCachedCloseouts(): Promise<CachedCloseoutRecord[]> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_CLOSEOUTS, "readonly");
    const store = tx.objectStore(STORE_CLOSEOUTS);
    const items = (await requestToPromise(store.getAll())) as CachedCloseoutRecord[];
    await transactionDone(tx);
    return items.sort((a, b) => a.closeoutDate.localeCompare(b.closeoutDate));
  }

  async putCachedCloseout(record: CachedCloseoutRecord): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_CLOSEOUTS, "readwrite");
    tx.objectStore(STORE_CLOSEOUTS).put(record);
    await transactionDone(tx);
  }

  async deleteCachedCloseout(closeoutDate: string): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_CLOSEOUTS, "readwrite");
    tx.objectStore(STORE_CLOSEOUTS).delete(closeoutDate);
    await transactionDone(tx);
  }

  async replaceAllCachedCloseouts(records: CachedCloseoutRecord[]): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_CLOSEOUTS, "readwrite");
    const store = tx.objectStore(STORE_CLOSEOUTS);
    store.clear();
    for (const record of records) {
      store.put(record);
    }
    await transactionDone(tx);
  }

  async getSyncQueue(): Promise<SyncQueueItem[]> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_SYNC_QUEUE, "readonly");
    const store = tx.objectStore(STORE_SYNC_QUEUE);
    const items = (await requestToPromise(store.getAll())) as SyncQueueItem[];
    await transactionDone(tx);
    return sortQueueItems(items);
  }

  async putSyncQueueItem(item: SyncQueueItem): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_SYNC_QUEUE, "readwrite");
    tx.objectStore(STORE_SYNC_QUEUE).put(item);
    await transactionDone(tx);
  }

  async deleteSyncQueueItem(clientMutationId: string): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_SYNC_QUEUE, "readwrite");
    tx.objectStore(STORE_SYNC_QUEUE).delete(clientMutationId);
    await transactionDone(tx);
  }

  async getMeta(): Promise<SyncStatusMeta> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_META, "readonly");
    const raw = (await requestToPromise(
      tx.objectStore(STORE_META).get(META_KEY),
    )) as ({ key: string } & Partial<SyncStatusMeta>) | undefined;
    await transactionDone(tx);

    if (!raw) {
      return { ...DEFAULT_META, appliedMutationIds: [] };
    }

    return {
      lastSyncedAt: raw.lastSyncedAt ?? null,
      appliedMutationIds: Array.isArray(raw.appliedMutationIds)
        ? [...raw.appliedMutationIds]
        : [],
      nextSequence:
        typeof raw.nextSequence === "number" && raw.nextSequence >= 1
          ? raw.nextSequence
          : 1,
    };
  }

  async putMeta(meta: SyncStatusMeta): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_META, "readwrite");
    tx.objectStore(STORE_META).put({
      key: META_KEY,
      lastSyncedAt: meta.lastSyncedAt,
      appliedMutationIds: meta.appliedMutationIds,
      nextSequence: meta.nextSequence,
    });
    await transactionDone(tx);
  }

  async clearAll(): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(
      [STORE_CLOSEOUTS, STORE_SYNC_QUEUE, STORE_META],
      "readwrite",
    );
    tx.objectStore(STORE_CLOSEOUTS).clear();
    tx.objectStore(STORE_SYNC_QUEUE).clear();
    tx.objectStore(STORE_META).clear();
    await transactionDone(tx);
  }
}

export class MemoryOfflineStoreBackend implements OfflineStoreBackend {
  private closeouts = new Map<string, CachedCloseoutRecord>();
  private queue = new Map<string, SyncQueueItem>();
  private meta: SyncStatusMeta = {
    lastSyncedAt: null,
    appliedMutationIds: [],
    nextSequence: 1,
  };

  async getAllCachedCloseouts(): Promise<CachedCloseoutRecord[]> {
    return Array.from(this.closeouts.values())
      .map((item) => structuredClone(item))
      .sort((a, b) => a.closeoutDate.localeCompare(b.closeoutDate));
  }

  async putCachedCloseout(record: CachedCloseoutRecord): Promise<void> {
    this.closeouts.set(record.closeoutDate, structuredClone(record));
  }

  async deleteCachedCloseout(closeoutDate: string): Promise<void> {
    this.closeouts.delete(closeoutDate);
  }

  async replaceAllCachedCloseouts(records: CachedCloseoutRecord[]): Promise<void> {
    this.closeouts.clear();
    for (const record of records) {
      this.closeouts.set(record.closeoutDate, structuredClone(record));
    }
  }

  async getSyncQueue(): Promise<SyncQueueItem[]> {
    return sortQueueItems(
      Array.from(this.queue.values()).map((item) => structuredClone(item)),
    );
  }

  async putSyncQueueItem(item: SyncQueueItem): Promise<void> {
    this.queue.set(item.clientMutationId, structuredClone(item));
  }

  async deleteSyncQueueItem(clientMutationId: string): Promise<void> {
    this.queue.delete(clientMutationId);
  }

  async getMeta(): Promise<SyncStatusMeta> {
    return {
      lastSyncedAt: this.meta.lastSyncedAt,
      appliedMutationIds: [...this.meta.appliedMutationIds],
      nextSequence: this.meta.nextSequence,
    };
  }

  async putMeta(meta: SyncStatusMeta): Promise<void> {
    this.meta = {
      lastSyncedAt: meta.lastSyncedAt,
      appliedMutationIds: [...meta.appliedMutationIds],
      nextSequence: meta.nextSequence,
    };
  }

  async clearAll(): Promise<void> {
    this.closeouts.clear();
    this.queue.clear();
    this.meta = {
      lastSyncedAt: null,
      appliedMutationIds: [],
      nextSequence: 1,
    };
  }
}

export function createOfflineStoreBackend(): OfflineStoreBackend {
  if (typeof window !== "undefined" && typeof window.indexedDB !== "undefined") {
    return new IndexedDbOfflineStoreBackend();
  }
  return new MemoryOfflineStoreBackend();
}

import type { DailyCloseoutInput } from "@/lib/accounting";

export type SyncMutationOperation = "upsert" | "delete";

export type SyncQueueItemStatus = "pending" | "in_flight" | "failed";

export interface CachedCloseoutRecord {
  closeoutDate: string;
  data: DailyCloseoutInput;
  updatedAt: string;
  syncState: "synced" | "pending";
  lastMutationId: string;
}

export interface SyncQueueItem {
  clientMutationId: string;
  entityType: "daily_closeout";
  operation: SyncMutationOperation;
  closeoutDate: string;
  payload: DailyCloseoutInput | null;
  createdAt: string;
  sequence: number;
  attempts: number;
  status: SyncQueueItemStatus;
  lastError: string | null;
}

export interface SyncStatusMeta {
  lastSyncedAt: string | null;
  appliedMutationIds: string[];
  nextSequence: number;
}

export interface OfflineStoreBackend {
  getAllCachedCloseouts(): Promise<CachedCloseoutRecord[]>;
  putCachedCloseout(record: CachedCloseoutRecord): Promise<void>;
  deleteCachedCloseout(closeoutDate: string): Promise<void>;
  replaceAllCachedCloseouts(records: CachedCloseoutRecord[]): Promise<void>;
  getSyncQueue(): Promise<SyncQueueItem[]>;
  putSyncQueueItem(item: SyncQueueItem): Promise<void>;
  deleteSyncQueueItem(clientMutationId: string): Promise<void>;
  getMeta(): Promise<SyncStatusMeta>;
  putMeta(meta: SyncStatusMeta): Promise<void>;
  clearAll(): Promise<void>;
}

export interface SyncTransportResult {
  status: "applied" | "deduplicated";
  closeoutDate: string;
  clientMutationId: string;
}

export interface SyncTransport {
  sendMutation(item: SyncQueueItem): Promise<SyncTransportResult>;
}

export type EngineSyncState = "idle" | "syncing" | "offline" | "error";

export interface SyncSnapshot {
  isOnline: boolean;
  syncStatus: EngineSyncState;
  pendingCount: number;
  pendingItems: SyncQueueItem[];
  lastSyncedAt: string | null;
  lastError: string | null;
  hydrated: boolean;
  swReady: boolean;
}

export interface FlushResult {
  syncedCount: number;
  deduplicatedCount: number;
  remainingCount: number;
  skippedOffline: boolean;
  error: string | null;
}

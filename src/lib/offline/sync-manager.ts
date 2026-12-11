import { z } from "zod";
import {
  CalendarDateSchema,
  DailyCloseoutInputSchema,
  type DailyCloseoutInput,
} from "@/lib/accounting";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createOfflineStoreBackend } from "./indexeddb";
import type {
  CachedCloseoutRecord,
  FlushResult,
  OfflineStoreBackend,
  SyncQueueItem,
  SyncSnapshot,
  SyncStatusMeta,
  SyncTransport,
  SyncTransportResult,
} from "./types";

const MAX_APPLIED_MUTATION_HISTORY = 250;

export const ClientMutationIdSchema = z.string().uuid();

export const SyncMutationRequestSchema = z
  .object({
    clientMutationId: ClientMutationIdSchema,
    entityType: z.literal("daily_closeout"),
    operation: z.enum(["upsert", "delete"]),
    closeoutDate: CalendarDateSchema,
    payload: DailyCloseoutInputSchema.nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.operation === "upsert") {
      if (!val.payload) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Closeout payload is required for upsert mutations.",
          path: ["payload"],
        });
      } else if (val.payload.closeoutDate !== val.closeoutDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Payload closeoutDate must match mutation closeoutDate.",
          path: ["payload", "closeoutDate"],
        });
      }
    } else if (val.payload !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Delete mutations must pass null payload.",
        path: ["payload"],
      });
    }
  });

export type SyncMutationRequest = z.infer<typeof SyncMutationRequestSchema>;

export function generateClientMutationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function stableCloseoutSignature(entry: DailyCloseoutInput): string {
  const normalized = DailyCloseoutInputSchema.parse(entry);
  return JSON.stringify(normalized);
}

export interface CloseoutDiffResult {
  upserts: DailyCloseoutInput[];
  deletes: string[];
}

export function diffCloseoutsByDate(
  previous: DailyCloseoutInput[],
  next: DailyCloseoutInput[],
): CloseoutDiffResult {
  const prevByDate = new Map<string, string>();
  for (const item of previous) {
    prevByDate.set(item.closeoutDate, stableCloseoutSignature(item));
  }

  const nextDates = new Set<string>();
  const upserts: DailyCloseoutInput[] = [];

  for (const item of next) {
    nextDates.add(item.closeoutDate);
    const sig = stableCloseoutSignature(item);
    if (prevByDate.get(item.closeoutDate) !== sig) {
      upserts.push(DailyCloseoutInputSchema.parse(item));
    }
  }

  const deletes: string[] = [];
  for (const prevDate of prevByDate.keys()) {
    if (!nextDates.has(prevDate)) {
      deletes.push(prevDate);
    }
  }

  upserts.sort((a, b) => a.closeoutDate.localeCompare(b.closeoutDate));
  deletes.sort((a, b) => a.localeCompare(b));

  return { upserts, deletes };
}

export function materializeCloseoutsFromStore(
  cached: CachedCloseoutRecord[],
  pendingQueue: SyncQueueItem[],
): DailyCloseoutInput[] {
  const byDate = new Map<string, DailyCloseoutInput>();
  for (const record of cached) {
    const parsed = DailyCloseoutInputSchema.safeParse(record.data);
    if (parsed.success) {
      byDate.set(parsed.data.closeoutDate, parsed.data);
    }
  }

  const sortedQueue = [...pendingQueue].sort((a, b) => {
    if (a.sequence !== b.sequence) return a.sequence - b.sequence;
    return a.createdAt.localeCompare(b.createdAt);
  });

  for (const item of sortedQueue) {
    if (item.operation === "delete") {
      byDate.delete(item.closeoutDate);
    } else if (item.payload) {
      const parsed = DailyCloseoutInputSchema.safeParse(item.payload);
      if (parsed.success) {
        byDate.set(parsed.data.closeoutDate, parsed.data);
      }
    }
  }

  return Array.from(byDate.values()).sort((a, b) =>
    a.closeoutDate.localeCompare(b.closeoutDate),
  );
}

function appendAppliedMutationId(
  meta: SyncStatusMeta,
  mutationId: string,
): SyncStatusMeta {
  if (meta.appliedMutationIds.includes(mutationId)) {
    return meta;
  }
  const nextIds = [...meta.appliedMutationIds, mutationId];
  const trimmed =
    nextIds.length > MAX_APPLIED_MUTATION_HISTORY
      ? nextIds.slice(nextIds.length - MAX_APPLIED_MUTATION_HISTORY)
      : nextIds;

  return {
    ...meta,
    appliedMutationIds: trimmed,
  };
}

export function createSupabaseSyncTransport(
  store: OfflineStoreBackend,
  options: {
    fetchImpl?: typeof fetch;
  } = {},
): SyncTransport {
  const fetchFn = options.fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);

  return {
    async sendMutation(item: SyncQueueItem): Promise<SyncTransportResult> {
      if (!isSupabaseConfigured()) {
        throw new Error("Supabase is required to sync ledger changes.");
      }

      if (!fetchFn) {
        throw new Error("Fetch is unavailable; ledger changes were not synced.");
      }

      const requestBody: SyncMutationRequest = {
        clientMutationId: item.clientMutationId,
        entityType: item.entityType,
        operation: item.operation,
        closeoutDate: item.closeoutDate,
        payload: item.payload,
      };

      const response = await fetchFn("/api/sync/closeouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        let errMsg = `Sync failed (HTTP ${response.status})`;
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) errMsg = errJson.error;
        } catch {
          // Keep the HTTP status message when the server doesn't return JSON.
        }
        throw new Error(errMsg);
      }

      const body = (await response.json()) as {
        status?: "applied" | "deduplicated";
        closeoutDate?: string;
        clientMutationId?: string;
      };
      const meta = await store.getMeta();
      await store.putMeta(appendAppliedMutationId(meta, item.clientMutationId));
      return {
        status: body.status ?? "applied",
        closeoutDate: body.closeoutDate ?? item.closeoutDate,
        clientMutationId: body.clientMutationId ?? item.clientMutationId,
      };
    },
  };
}

export interface OfflineSyncEngineOptions {
  store?: OfflineStoreBackend;
  transport?: SyncTransport;
  getOnlineStatus?: () => boolean;
}

export class OfflineSyncEngine {
  readonly store: OfflineStoreBackend;
  private readonly transport: SyncTransport;
  private readonly getOnlineStatus: () => boolean;
  private readonly listeners = new Set<() => void>();
  private opChain: Promise<unknown> = Promise.resolve();
  private inFlightFlush: Promise<FlushResult> | null = null;
  private snapshot: SyncSnapshot;

  constructor(options: OfflineSyncEngineOptions = {}) {
    this.store = options.store ?? createOfflineStoreBackend();
    this.transport =
      options.transport ?? createSupabaseSyncTransport(this.store);
    this.getOnlineStatus =
      options.getOnlineStatus ??
      (() =>
        typeof navigator === "undefined" ? true : navigator.onLine !== false);

    const initialOnline = this.getOnlineStatus();
    this.snapshot = {
      isOnline: initialOnline,
      syncStatus: initialOnline ? "idle" : "offline",
      pendingCount: 0,
      pendingItems: [],
      lastSyncedAt: null,
      lastError: null,
      hydrated: false,
      swReady: false,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): SyncSnapshot => {
    return this.snapshot;
  };

  private emit(partial: Partial<SyncSnapshot>): void {
    this.snapshot = {
      ...this.snapshot,
      ...partial,
    };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private runExclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = this.opChain.then(task, task);
    this.opChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  setOnlineStatus(online: boolean): void {
    this.emit({
      isOnline: online,
      syncStatus: !online
        ? "offline"
        : this.snapshot.syncStatus === "offline"
          ? "idle"
          : this.snapshot.syncStatus,
      lastError: online ? null : this.snapshot.lastError,
    });
  }

  setServiceWorkerReady(ready: boolean): void {
    if (this.snapshot.swReady !== ready) {
      this.emit({ swReady: ready });
    }
  }

  async refreshFromStore(): Promise<DailyCloseoutInput[]> {
    return this.runExclusive(async () => {
      const [cached, queue, meta] = await Promise.all([
        this.store.getAllCachedCloseouts(),
        this.store.getSyncQueue(),
        this.store.getMeta(),
      ]);

      const materialized = materializeCloseoutsFromStore(cached, queue);
      const online = this.getOnlineStatus();

      this.emit({
        isOnline: online,
        syncStatus: !online
          ? "offline"
          : queue.some((item) => item.status === "failed")
            ? "error"
            : "idle",
        pendingCount: queue.length,
        pendingItems: queue,
        lastSyncedAt: meta.lastSyncedAt,
        hydrated: true,
      });

      return materialized;
    });
  }

  async applyRemoteCloseouts(
    remoteCloseouts: DailyCloseoutInput[],
  ): Promise<DailyCloseoutInput[]> {
    return this.runExclusive(async () => {
      const [existingCached, queue] = await Promise.all([
        this.store.getAllCachedCloseouts(),
        this.store.getSyncQueue(),
      ]);

      const pendingDates = new Set(queue.map((item) => item.closeoutDate));
      const nextByDate = new Map<string, CachedCloseoutRecord>();
      const now = new Date().toISOString();

      for (const remoteEntry of remoteCloseouts) {
        const parsed = DailyCloseoutInputSchema.safeParse(remoteEntry);
        if (!parsed.success) continue;
        nextByDate.set(parsed.data.closeoutDate, {
          closeoutDate: parsed.data.closeoutDate,
          data: parsed.data,
          updatedAt: now,
          syncState: "synced",
          lastMutationId: generateClientMutationId(),
        });
      }

      // Preserve any locally modified dates that still have unsent mutations in sync_queue
      for (const cached of existingCached) {
        if (pendingDates.has(cached.closeoutDate)) {
          nextByDate.set(cached.closeoutDate, cached);
        }
      }

      const nextRecords = Array.from(nextByDate.values()).sort((a, b) =>
        a.closeoutDate.localeCompare(b.closeoutDate),
      );

      await this.store.replaceAllCachedCloseouts(nextRecords);
      return materializeCloseoutsFromStore(nextRecords, queue);
    });
  }

  async enqueueCloseoutUpsert(
    closeout: DailyCloseoutInput,
  ): Promise<SyncQueueItem> {
    const parsed = DailyCloseoutInputSchema.parse(closeout);

    return this.runExclusive(async () => {
      const meta = await this.store.getMeta();
      const clientMutationId = generateClientMutationId();
      const now = new Date().toISOString();
      const sequence = meta.nextSequence;

      await this.store.putMeta({
        ...meta,
        nextSequence: sequence + 1,
      });

      const queueItem: SyncQueueItem = {
        clientMutationId,
        entityType: "daily_closeout",
        operation: "upsert",
        closeoutDate: parsed.closeoutDate,
        payload: parsed,
        createdAt: now,
        sequence,
        attempts: 0,
        status: "pending",
        lastError: null,
      };

      const cacheRecord: CachedCloseoutRecord = {
        closeoutDate: parsed.closeoutDate,
        data: parsed,
        updatedAt: now,
        syncState: "pending",
        lastMutationId: clientMutationId,
      };

      await Promise.all([
        this.store.putCachedCloseout(cacheRecord),
        this.store.putSyncQueueItem(queueItem),
      ]);

      const queue = await this.store.getSyncQueue();
      const online = this.getOnlineStatus();
      this.emit({
        isOnline: online,
        syncStatus: online ? "idle" : "offline",
        pendingCount: queue.length,
        pendingItems: queue,
        lastError: null,
      });

      return queueItem;
    });
  }

  async enqueueCloseoutDelete(closeoutDate: string): Promise<SyncQueueItem> {
    const validDate = CalendarDateSchema.parse(closeoutDate);

    return this.runExclusive(async () => {
      const meta = await this.store.getMeta();
      const clientMutationId = generateClientMutationId();
      const now = new Date().toISOString();
      const sequence = meta.nextSequence;

      await this.store.putMeta({
        ...meta,
        nextSequence: sequence + 1,
      });

      const queueItem: SyncQueueItem = {
        clientMutationId,
        entityType: "daily_closeout",
        operation: "delete",
        closeoutDate: validDate,
        payload: null,
        createdAt: now,
        sequence,
        attempts: 0,
        status: "pending",
        lastError: null,
      };

      await Promise.all([
        this.store.deleteCachedCloseout(validDate),
        this.store.putSyncQueueItem(queueItem),
      ]);

      const queue = await this.store.getSyncQueue();
      const online = this.getOnlineStatus();
      this.emit({
        isOnline: online,
        syncStatus: online ? "idle" : "offline",
        pendingCount: queue.length,
        pendingItems: queue,
        lastError: null,
      });

      return queueItem;
    });
  }

  async enqueueDiffs(
    previous: DailyCloseoutInput[],
    next: DailyCloseoutInput[],
  ): Promise<SyncQueueItem[]> {
    const { upserts, deletes } = diffCloseoutsByDate(previous, next);
    const created: SyncQueueItem[] = [];

    for (const date of deletes) {
      created.push(await this.enqueueCloseoutDelete(date));
    }
    for (const entry of upserts) {
      created.push(await this.enqueueCloseoutUpsert(entry));
    }

    return created;
  }

  async flushQueue(
    options: { manual?: boolean } = {},
  ): Promise<FlushResult> {
    if (this.inFlightFlush) {
      return this.inFlightFlush;
    }

    this.inFlightFlush = this.performFlush(options).finally(() => {
      this.inFlightFlush = null;
    });

    return this.inFlightFlush;
  }

  private async performFlush(options: {
    manual?: boolean;
  }): Promise<FlushResult> {
    const online = this.getOnlineStatus();
    const initialQueue = await this.runExclusive(() => this.store.getSyncQueue());

    if (!online) {
      const offlineMsg = options.manual
        ? "You are offline. Changes stay queued safely on this device until connection returns."
        : null;
      this.emit({
        isOnline: false,
        syncStatus: "offline",
        pendingCount: initialQueue.length,
        pendingItems: initialQueue,
        lastError: offlineMsg,
      });
      return {
        syncedCount: 0,
        deduplicatedCount: 0,
        remainingCount: initialQueue.length,
        skippedOffline: true,
        error: offlineMsg,
      };
    }

    if (initialQueue.length === 0) {
      const meta = await this.runExclusive(() => this.store.getMeta());
      this.emit({
        isOnline: true,
        syncStatus: "idle",
        pendingCount: 0,
        pendingItems: [],
        lastSyncedAt: meta.lastSyncedAt,
        lastError: null,
      });
      return {
        syncedCount: 0,
        deduplicatedCount: 0,
        remainingCount: 0,
        skippedOffline: false,
        error: null,
      };
    }

    this.emit({
      isOnline: true,
      syncStatus: "syncing",
      lastError: null,
    });

    let syncedCount = 0;
    let deduplicatedCount = 0;

    while (true) {
      if (!this.getOnlineStatus()) {
        const remaining = await this.runExclusive(() =>
          this.store.getSyncQueue(),
        );
        const msg = "Connection dropped during sync. Remaining changes stay queued.";
        this.emit({
          isOnline: false,
          syncStatus: "offline",
          pendingCount: remaining.length,
          pendingItems: remaining,
          lastError: msg,
        });
        return {
          syncedCount,
          deduplicatedCount,
          remainingCount: remaining.length,
          skippedOffline: true,
          error: msg,
        };
      }

      const nextItem = await this.runExclusive(async () => {
        const q = await this.store.getSyncQueue();
        const head = q[0] ?? null;
        if (!head) return null;
        await this.store.putSyncQueueItem({
          ...head,
          status: "in_flight",
          lastError: null,
        });
        return head;
      });

      if (!nextItem) {
        break;
      }

      try {
        const result = await this.transport.sendMutation(nextItem);
        if (result.status === "deduplicated") {
          deduplicatedCount += 1;
        } else {
          syncedCount += 1;
        }

        const syncedAt = new Date().toISOString();

        const updatedState = await this.runExclusive(async () => {
          await this.store.deleteSyncQueueItem(nextItem.clientMutationId);

          if (nextItem.operation === "upsert") {
            const allCached = await this.store.getAllCachedCloseouts();
            const cached = allCached.find(
              (c) => c.closeoutDate === nextItem.closeoutDate,
            );
            if (cached && cached.lastMutationId === nextItem.clientMutationId) {
              await this.store.putCachedCloseout({
                ...cached,
                syncState: "synced",
              });
            }
          }

          const currentMeta = await this.store.getMeta();
          const nextMeta: SyncStatusMeta = {
            ...appendAppliedMutationId(currentMeta, nextItem.clientMutationId),
            lastSyncedAt: syncedAt,
          };
          await this.store.putMeta(nextMeta);

          const remainingQueue = await this.store.getSyncQueue();
          return { remainingQueue, syncedAt };
        });

        this.emit({
          isOnline: true,
          syncStatus:
            updatedState.remainingQueue.length > 0 ? "syncing" : "idle",
          pendingCount: updatedState.remainingQueue.length,
          pendingItems: updatedState.remainingQueue,
          lastSyncedAt: updatedState.syncedAt,
          lastError: null,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Sync failed. Please retry.";

        const remainingQueue = await this.runExclusive(async () => {
          await this.store.putSyncQueueItem({
            ...nextItem,
            attempts: nextItem.attempts + 1,
            status: "failed",
            lastError: message,
          });
          return this.store.getSyncQueue();
        });

        this.emit({
          isOnline: this.getOnlineStatus(),
          syncStatus: "error",
          pendingCount: remainingQueue.length,
          pendingItems: remainingQueue,
          lastError: message,
        });

        return {
          syncedCount,
          deduplicatedCount,
          remainingCount: remainingQueue.length,
          skippedOffline: false,
          error: message,
        };
      }
    }

    const finalQueue = await this.runExclusive(() => this.store.getSyncQueue());
    const finalMeta = await this.runExclusive(() => this.store.getMeta());
    this.emit({
      isOnline: true,
      syncStatus: "idle",
      pendingCount: finalQueue.length,
      pendingItems: finalQueue,
      lastSyncedAt: finalMeta.lastSyncedAt,
      lastError: null,
    });

    return {
      syncedCount,
      deduplicatedCount,
      remainingCount: finalQueue.length,
      skippedOffline: false,
      error: null,
    };
  }

  async clearAll(): Promise<void> {
    await this.runExclusive(async () => {
      await this.store.clearAll();
      const online = this.getOnlineStatus();
      this.emit({
        isOnline: online,
        syncStatus: online ? "idle" : "offline",
        pendingCount: 0,
        pendingItems: [],
        lastSyncedAt: null,
        lastError: null,
      });
    });
  }
}

let singletonEngine: OfflineSyncEngine | null = null;

export function getOfflineSyncEngine(): OfflineSyncEngine {
  if (!singletonEngine) {
    singletonEngine = new OfflineSyncEngine();
  }
  return singletonEngine;
}

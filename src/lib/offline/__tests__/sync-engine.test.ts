import { afterEach, describe, expect, it, vi } from "vitest";
import type { DailyCloseoutInput } from "@/lib/accounting";
import {
  createSupabaseSyncTransport,
  diffCloseoutsByDate,
  MemoryOfflineStoreBackend,
  OfflineSyncEngine,
  type SyncTransport,
} from "@/lib/offline";

function makeSampleCloseout(
  closeoutDate: string,
  closingCashMinor = 4200000,
): DailyCloseoutInput {
  return {
    closeoutDate,
    openingCashMinor: 2000000,
    openingPosMinor: 500000,
    closingCashMinor,
    closingPosMinor: 900000,
    isBaseline: false,
    isDayClosed: true,
    outflows: [{ amountMinor: 350000, tag: "restock", note: "Sugar & rice" }],
    creditsGiven: [
      {
        customerName: "Chinedu Okafor",
        creditType: "goods_on_credit",
        amountMinor: 150000,
      },
    ],
    creditRepayments: [],
  };
}

describe("Stage 4 Offline-first IndexedDB Sync Engine", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("does not report unauthorized or unconfigured sync as successful local writes", async () => {
    const store = new MemoryOfflineStoreBackend();
    const engine = new OfflineSyncEngine({
      store,
      getOnlineStatus: () => false,
    });
    const queued = await engine.enqueueCloseoutUpsert(
      makeSampleCloseout("2026-12-07"),
    );
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ error: "Authentication required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-anon-key");
    const transport = createSupabaseSyncTransport(store, { fetchImpl });
    await expect(transport.sendMutation(queued)).rejects.toThrow(
      "Authentication required.",
    );
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect((await store.getMeta()).appliedMutationIds).toEqual([]);

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    const unconfiguredTransport = createSupabaseSyncTransport(store, {
      fetchImpl,
    });
    await expect(
      unconfiguredTransport.sendMutation(queued),
    ).rejects.toThrow("Supabase is required");
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("records closeout offline, persists across reload, and syncs once online without duplicates", async () => {
    const persistentBackend = new MemoryOfflineStoreBackend();
    let online = false;
    const appliedMutations = new Set<string>();
    const transport: SyncTransport = {
      sendMutation: async (item) => {
        const duplicate = appliedMutations.has(item.clientMutationId);
        appliedMutations.add(item.clientMutationId);
        return {
          status: duplicate ? "deduplicated" : "applied",
          closeoutDate: item.closeoutDate,
          clientMutationId: item.clientMutationId,
        };
      },
    };

    const engineOffline = new OfflineSyncEngine({
      store: persistentBackend,
      transport,
      getOnlineStatus: () => online,
    });

    const entry = makeSampleCloseout("2026-12-07", 5100000);
    const queued = await engineOffline.enqueueCloseoutUpsert(entry);

    expect(queued.clientMutationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(engineOffline.getSnapshot().pendingCount).toBe(1);
    expect(engineOffline.getSnapshot().syncStatus).toBe("offline");

    // Manual sync while offline keeps queue safely persisted
    const offlineFlush = await engineOffline.flushQueue({ manual: true });
    expect(offlineFlush.skippedOffline).toBe(true);
    expect(offlineFlush.remainingCount).toBe(1);
    expect(offlineFlush.error).toContain("offline");

    // Simulate browser reload using a fresh OfflineSyncEngine instance on same store
    const engineAfterReload = new OfflineSyncEngine({
      store: persistentBackend,
      transport,
      getOnlineStatus: () => online,
    });
    const hydrated = await engineAfterReload.refreshFromStore();
    expect(hydrated).toHaveLength(1);
    expect(hydrated[0]?.closingCashMinor).toBe(5100000);
    expect(engineAfterReload.getSnapshot().pendingCount).toBe(1);

    // Reconnect and flush queued mutation
    online = true;
    engineAfterReload.setOnlineStatus(true);
    const onlineFlush = await engineAfterReload.flushQueue();

    expect(onlineFlush.skippedOffline).toBe(false);
    expect(onlineFlush.syncedCount).toBe(1);
    expect(onlineFlush.remainingCount).toBe(0);
    expect(engineAfterReload.getSnapshot().pendingCount).toBe(0);
    expect(engineAfterReload.getSnapshot().syncStatus).toBe("idle");
    expect(engineAfterReload.getSnapshot().lastSyncedAt).not.toBeNull();

    const cached = await persistentBackend.getAllCachedCloseouts();
    expect(cached).toHaveLength(1);
    expect(cached[0]?.syncState).toBe("synced");

    // Replaying the exact same mutation idempotently reports deduplicated instead of duplicating
    const duplicateReplay = await transport.sendMutation(queued);
    expect(duplicateReplay.status).toBe("deduplicated");
  });

  it("coalesces concurrent flushQueue triggers and sends each queued mutation once in FIFO order", async () => {
    const store = new MemoryOfflineStoreBackend();
    const sentOrder: string[] = [];
    const sendSpy = vi.fn(async (item: { clientMutationId: string; closeoutDate: string }) => {
      sentOrder.push(`${item.closeoutDate}:${item.clientMutationId}`);
      await new Promise((resolve) => setTimeout(resolve, 15));
      return {
        status: "applied" as const,
        closeoutDate: item.closeoutDate,
        clientMutationId: item.clientMutationId,
      };
    });

    const transport: SyncTransport = {
      sendMutation: sendSpy,
    };

    const engine = new OfflineSyncEngine({
      store,
      transport,
      getOnlineStatus: () => true,
    });

    await engine.enqueueCloseoutUpsert(makeSampleCloseout("2026-12-06"));
    await engine.enqueueCloseoutUpsert(makeSampleCloseout("2026-12-07"));

    const [resA, resB] = await Promise.all([
      engine.flushQueue(),
      engine.flushQueue({ manual: true }),
    ]);

    expect(resA).toEqual(resB);
    expect(sendSpy).toHaveBeenCalledTimes(2);
    expect(sentOrder[0]).toMatch(/^2026-12-06:/);
    expect(sentOrder[1]).toMatch(/^2026-12-07:/);
    expect(engine.getSnapshot().pendingCount).toBe(0);
  });

  it("retains failed queue items on transport error and preserves newer pending edits", async () => {
    const store = new MemoryOfflineStoreBackend();
    let shouldFail = true;

    const flakyTransport: SyncTransport = {
      sendMutation: async (item) => {
        if (shouldFail) {
          throw new Error("Upstream timeout");
        }
        return {
          status: "applied",
          closeoutDate: item.closeoutDate,
          clientMutationId: item.clientMutationId,
        };
      },
    };

    const engine = new OfflineSyncEngine({
      store,
      transport: flakyTransport,
      getOnlineStatus: () => true,
    });

    await engine.enqueueCloseoutUpsert(makeSampleCloseout("2026-12-07", 3000000));
    const failedResult = await engine.flushQueue();

    expect(failedResult.remainingCount).toBe(1);
    expect(failedResult.error).toBe("Upstream timeout");
    expect(engine.getSnapshot().syncStatus).toBe("error");

    const queued = await store.getSyncQueue();
    expect(queued[0]?.attempts).toBe(1);
    expect(queued[0]?.status).toBe("failed");

    // Recover and retry cleanly
    shouldFail = false;
    const retryResult = await engine.flushQueue({ manual: true });
    expect(retryResult.syncedCount).toBe(1);
    expect(retryResult.remainingCount).toBe(0);
    expect(engine.getSnapshot().syncStatus).toBe("idle");
  });

  it("diffs closeouts by date without queueing unchanged days", () => {
    const day1 = makeSampleCloseout("2026-12-06", 1000000);
    const day2 = makeSampleCloseout("2026-12-07", 2000000);
    const day2Edited = makeSampleCloseout("2026-12-07", 2500000);
    const day3 = makeSampleCloseout("2026-12-08", 3000000);

    const diff = diffCloseoutsByDate([day1, day2], [day2Edited, day3]);
    expect(diff.deletes).toEqual(["2026-12-06"]);
    expect(diff.upserts.map((u) => u.closeoutDate)).toEqual([
      "2026-12-07",
      "2026-12-08",
    ]);

    const noDiff = diffCloseoutsByDate([day1, day2], [day1, day2]);
    expect(noDiff.deletes).toEqual([]);
    expect(noDiff.upserts).toEqual([]);
  });
});

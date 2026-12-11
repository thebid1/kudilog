"use client";

import { useState } from "react";
import { useOfflineSync } from "./OfflineSyncProvider";

function formatSyncTimestamp(iso: string | null): string {
  if (!iso) return "Not synced yet";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Recently";
  return parsed.toLocaleTimeString("en-NG", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function SyncStatusBadge() {
  const { snapshot, triggerManualSync, canInstallPwa, promptInstall } =
    useOfflineSync();
  const [sheetOpen, setSheetOpen] = useState(false);

  const isOffline = !snapshot.isOnline;
  const isSyncing = snapshot.syncStatus === "syncing";
  const hasError = snapshot.syncStatus === "error";
  const pendingCount = snapshot.pendingCount;

  const dotClass = isOffline
    ? "bg-amber-500"
    : isSyncing
      ? "bg-emerald-500 animate-pulse"
      : hasError
        ? "bg-red-500"
        : pendingCount > 0
          ? "bg-amber-500"
          : "bg-emerald-500";

  const label = isOffline
    ? pendingCount > 0
      ? `Offline · ${pendingCount}`
      : "Offline"
    : isSyncing
      ? "Syncing"
      : hasError
        ? `Retry (${pendingCount})`
        : pendingCount > 0
          ? `${pendingCount} pending`
          : "Synced";

  return (
    <>
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        aria-label={`Sync status: ${label}`}
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-2.5 text-[11px] font-bold text-[var(--text-secondary)] transition active:scale-95"
      >
        <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
        <span className="tabular-nums">{label}</span>
      </button>

      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 mx-auto flex max-w-[430px] items-end bg-black/30 p-3 backdrop-blur-md sm:my-4 sm:rounded-[36px]"
          onClick={() => setSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Offline and Sync Status"
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up w-full rounded-[30px] bg-[var(--bg-surface)] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} />
                  <span className="text-[12px] font-bold tracking-wide text-[var(--text-secondary)] uppercase">
                    {isOffline ? "Offline Mode" : "Connection Ready"}
                  </span>
                </div>
                <h2 className="mt-1 text-[20px] font-bold tracking-tight text-[var(--text-primary)]">
                  Device Sync Status
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="Close sync dialog"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-bold text-[var(--text-secondary)] transition active:scale-90"
              >
                ✕
              </button>
            </div>

            <div className="mt-5 divide-y divide-[var(--border-dashed)] border-y border-[var(--border-dashed)]">
              <div className="flex items-center justify-between py-3">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Network
                </span>
                <span className="text-[13px] font-bold text-[var(--text-primary)]">
                  {isOffline ? "Offline (device storage active)" : "Online"}
                </span>
              </div>

              <div className="flex items-center justify-between py-3">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Queued changes
                </span>
                <span className="tabular-nums text-[13px] font-bold text-[var(--text-primary)]">
                  {pendingCount} pending
                </span>
              </div>

              <div className="flex items-center justify-between py-3">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Last synced
                </span>
                <span className="tabular-nums text-[13px] font-semibold text-[var(--text-primary)]">
                  {formatSyncTimestamp(snapshot.lastSyncedAt)}
                </span>
              </div>

              <div className="flex items-center justify-between py-3">
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Offline cache
                </span>
                <span className="text-[13px] font-semibold text-[var(--green-primary)]">
                  {snapshot.swReady ? "App cached (PWA)" : "IndexedDB active"}
                </span>
              </div>
            </div>

            {snapshot.pendingItems.length > 0 && (
              <div className="mt-4">
                <p className="text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                  Sync Queue ({snapshot.pendingItems.length})
                </p>
                <div className="mt-2 max-h-32 space-y-1.5 overflow-y-auto">
                  {snapshot.pendingItems.map((item) => (
                    <div
                      key={item.clientMutationId}
                      className="flex items-center justify-between rounded-2xl bg-[var(--bg-subtle)] px-3.5 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {item.operation === "delete"
                            ? `Delete ${item.closeoutDate}`
                            : `Save ${item.closeoutDate}`}
                        </p>
                        <p className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                          id:{item.clientMutationId.slice(0, 8)}
                        </p>
                      </div>
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                        {item.status === "failed" ? "Retry" : "Queued"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {snapshot.lastError && (
              <p className="mt-4 rounded-2xl bg-amber-500/10 px-3.5 py-2.5 text-[12px] font-medium text-amber-700 dark:text-amber-300">
                {snapshot.lastError}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => void triggerManualSync()}
                className="h-12 w-full rounded-full bg-[var(--cta-bg)] text-[14px] font-bold text-[var(--cta-fg)] transition active:scale-[0.98] disabled:opacity-50"
              >
                {isSyncing
                  ? "Syncing changes..."
                  : pendingCount > 0
                    ? `Sync ${pendingCount} pending now`
                    : "Sync now"}
              </button>

              {canInstallPwa && (
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  className="h-11 w-full rounded-full bg-[var(--bg-subtle)] text-[13px] font-bold text-[var(--text-primary)] transition active:scale-[0.98]"
                >
                  Install Kudilog App
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
